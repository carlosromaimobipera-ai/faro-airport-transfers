// Camada de dados com a mesma "forma" que o SDK do Base44 (base44.entities / functions / users),
// mas sobre o Supabase. Os componentes chamam db.entities.Booking.filter(...) como antes.
import { supabase } from '@/api/supabaseClient';
import { SCHEMA } from '@/api/schema';
import { auth } from '@/lib/auth';

// Colunas geridas pela base de dados (não se escrevem a partir do site)
const SERVER_COLUMNS = ['created_date', 'updated_date', 'created_by_id', 'created_by'];

function dbError(error, context) {
  const err = new Error(error?.message || 'Database error');
  err.status = error?.status || (error?.code === '42501' ? 403 : undefined);
  err.code = error?.code;
  err.details = error?.details;
  console.error(`[db] ${context}:`, error);
  return err;
}

// Converte valores para o tipo da coluna (o Base44 aceitava "" em datas e números)
function coerce(type, value) {
  if (value === undefined) return undefined;
  if (value === '' && type !== 'text') return null;
  if (type === 'numeric' && typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value);
  return value;
}

// ---------- Tradução das consultas estilo Base44/Mongo para o PostgREST ----------

// Valor entre aspas para filtros or(): escapa \ e "
const quote = (v) => `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const listValue = (arr) => `(${arr.map(quote).join(',')})`;

// Condição de uma coluna como fragmento de texto PostgREST (para usar dentro de or()/and())
function conditionString(col, val) {
  if (val === null) return `${col}.is.null`;
  if (typeof val !== 'object' || Array.isArray(val) || val instanceof Date) {
    if (Array.isArray(val)) return `${col}.eq.${quote(`{${val.join(',')}}`)}`;
    return `${col}.eq.${quote(val instanceof Date ? val.toISOString() : val)}`;
  }
  const parts = [];
  for (const [op, v] of Object.entries(val)) {
    switch (op) {
      case '$eq': parts.push(v === null ? `${col}.is.null` : `${col}.eq.${quote(v)}`); break;
      case '$ne': parts.push(v === null ? `${col}.not.is.null` : `${col}.neq.${quote(v)}`); break;
      case '$gt': parts.push(`${col}.gt.${quote(v)}`); break;
      case '$gte': parts.push(`${col}.gte.${quote(v)}`); break;
      case '$lt': parts.push(`${col}.lt.${quote(v)}`); break;
      case '$lte': parts.push(`${col}.lte.${quote(v)}`); break;
      case '$in': parts.push(`${col}.in.${listValue(v)}`); break;
      case '$nin': parts.push(`${col}.not.in.${listValue(v)}`); break;
      case '$exists': parts.push(v ? `${col}.not.is.null` : `${col}.is.null`); break;
      case '$regex': {
        const insensitive = String(val.$options || '').includes('i');
        parts.push(`${col}.${insensitive ? 'imatch' : 'match'}.${quote(v instanceof RegExp ? v.source : v)}`);
        break;
      }
      case '$options': break;
      default: throw new Error(`Operador de filtro não suportado: ${op}`);
    }
  }
  return parts.length === 1 ? parts[0] : `and(${parts.join(',')})`;
}

// Objeto de consulta → fragmento (para $or aninhados)
function queryString(entity, query) {
  const parts = [];
  for (const [key, val] of Object.entries(query || {})) {
    if (key === '$or') parts.push(`or(${val.map((q) => queryString(entity, q)).join(',')})`);
    else if (key === '$and') parts.push(...val.map((q) => queryString(entity, q)));
    else if (isColumn(entity, key)) parts.push(conditionString(key, val));
    else console.warn(`[db] ${entity}: filtro por coluna desconhecida ignorado: ${key}`);
  }
  return parts.length === 1 ? parts[0] : `and(${parts.join(',')})`;
}

const isColumn = (entity, col) => Object.prototype.hasOwnProperty.call(SCHEMA[entity].columns, col);

function applyQuery(entity, request, query) {
  for (const [key, val] of Object.entries(query || {})) {
    if (val === undefined) continue;
    if (key === '$or') {
      request = request.or(val.map((q) => queryString(entity, q)).join(','));
    } else if (key === '$and') {
      for (const q of val) request = applyQuery(entity, request, q);
    } else if (!isColumn(entity, key)) {
      console.warn(`[db] ${entity}: filtro por coluna desconhecida ignorado: ${key}`);
    } else if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      request = request.or(conditionString(key, val));
    } else if (val === null) {
      request = request.is(key, null);
    } else if (Array.isArray(val)) {
      request = request.eq(key, `{${val.join(',')}}`);
    } else {
      request = request.eq(key, val);
    }
  }
  return request;
}

function applySort(entity, request, sort) {
  if (!sort) return request;
  for (const raw of String(sort).split(',')) {
    const desc = raw.trim().startsWith('-');
    const col = raw.trim().replace(/^[-+]/, '');
    if (!col) continue;
    if (!isColumn(entity, col)) { console.warn(`[db] ${entity}: ordenação por coluna desconhecida ignorada: ${col}`); continue; }
    request = request.order(col, { ascending: !desc, nullsFirst: false });
  }
  return request;
}

function applyRange(request, limit, skip) {
  const from = Number(skip) || 0;
  if (limit) return request.range(from, from + Number(limit) - 1);
  if (from) return request.range(from, from + 999);
  return request;
}

// ---------- Entidades ----------

function createEntity(entity) {
  const { table, columns } = SCHEMA[entity];

  // Só as colunas que existem, com os tipos certos
  const clean = (data, { allowId = false } = {}) => {
    const row = {};
    for (const [key, value] of Object.entries(data || {})) {
      if (!Object.prototype.hasOwnProperty.call(columns, key)) {
        console.warn(`[db] ${entity}: campo desconhecido ignorado: ${key}`);
        continue;
      }
      if (SERVER_COLUMNS.includes(key)) continue;
      if (key === 'id' && !allowId) continue;
      const v = coerce(columns[key], value);
      if (v !== undefined) row[key] = v;
    }
    return row;
  };

  const readArray = async (query, sort, limit, skip) => {
    let request = supabase.from(table).select('*');
    request = applyQuery(entity, request, query);
    request = applySort(entity, request, sort);
    request = applyRange(request, limit, skip);
    const { data, error } = await request;
    if (error) throw dbError(error, `${entity}.list/filter`);
    return data || [];
  };

  // filter(query, { sort, limit }) devolve uma "página" como no Base44
  const readPage = async (query, options = {}) => {
    const items = await readArray(query, options.sort, options.limit || 100, 0);
    return { items, next_cursor: null, has_more: false };
  };

  const isOptions = (v) => typeof v === 'object' && v !== null;

  const api = {
    async list(sort, limit, skip) {
      return isOptions(sort) ? readPage(null, sort) : readArray(null, sort, limit, skip);
    },

    async filter(query, sort, limit, skip) {
      return isOptions(sort) ? readPage(query, sort) : readArray(query, sort, limit, skip);
    },

    async get(id) {
      const { data, error } = await supabase.from(table).select('*').eq('id', id).maybeSingle();
      if (error) throw dbError(error, `${entity}.get`);
      if (!data) {
        const err = new Error(`${entity} ${id} não encontrado`);
        err.status = 404;
        throw err;
      }
      return data;
    },

    // O id é gerado aqui: quem cria nem sempre pode ler o registo depois
    // (ex.: reservas feitas por visitantes sem sessão)
    async create(data) {
      const row = clean(data, { allowId: true });
      if (!row.id && columns.id === 'text') row.id = crypto.randomUUID();
      const { error } = await supabase.from(table).insert(row);
      if (error) throw dbError(error, `${entity}.create`);
      const { data: saved } = await supabase.from(table).select('*').eq('id', row.id).maybeSingle();
      return saved || row;
    },

    async bulkCreate(list) {
      const rows = (list || []).map((d) => {
        const row = clean(d, { allowId: true });
        if (!row.id && columns.id === 'text') row.id = crypto.randomUUID();
        return row;
      });
      if (!rows.length) return [];
      const { error } = await supabase.from(table).insert(rows);
      if (error) throw dbError(error, `${entity}.bulkCreate`);
      const { data: saved } = await supabase.from(table).select('*').in('id', rows.map((r) => r.id));
      return saved?.length ? saved : rows;
    },

    async update(id, data) {
      const row = clean(data);
      const { data: saved, error } = await supabase.from(table).update(row).eq('id', id).select('*');
      if (error) throw dbError(error, `${entity}.update`);
      if (!saved?.length) {
        const err = new Error(`Sem permissão para alterar ${entity} ${id} (ou não existe)`);
        err.status = 403;
        throw dbError(err, `${entity}.update`);
      }
      return saved[0];
    },

    // bulkUpdate([{ id, ...campos }, ...])
    async bulkUpdate(list) {
      const results = [];
      for (const item of list || []) {
        const { id, ...rest } = item;
        results.push(await api.update(id, rest));
      }
      return results;
    },

    async delete(id) {
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) throw dbError(error, `${entity}.delete`);
      return { success: true };
    },

    async deleteMany(query) {
      let request = supabase.from(table).delete();
      request = applyQuery(entity, request, query);
      const { error } = await request;
      if (error) throw dbError(error, `${entity}.deleteMany`);
      return { success: true };
    },

    async count(query) {
      let request = supabase.from(table).select('id', { count: 'exact', head: true });
      request = applyQuery(entity, request, query);
      const { count, error } = await request;
      if (error) throw dbError(error, `${entity}.count`);
      return count || 0;
    },

    // Tempo real: callback({ type: 'create'|'update'|'delete', id, data })
    // Só chegam as alterações que o utilizador tem permissão para ver (RLS)
    subscribe(callback) {
      const types = { INSERT: 'create', UPDATE: 'update', DELETE: 'delete' };
      const channel = supabase
        .channel(`${table}-changes-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
          const data = payload.eventType === 'DELETE' ? payload.old : payload.new;
          try {
            callback({ type: types[payload.eventType], id: data?.id, data, timestamp: payload.commit_timestamp });
          } catch (e) {
            console.error('[db] erro no callback de subscribe:', e);
          }
        })
        .subscribe();
      return () => { supabase.removeChannel(channel); };
    },
  };
  return api;
}

const entities = new Proxy({}, {
  get(cache, name) {
    if (typeof name !== 'string' || name === 'then' || name.startsWith('_')) return undefined;
    if (!SCHEMA[name]) throw new Error(`Entidade desconhecida: ${name}`);
    if (!cache[name]) cache[name] = createEntity(name);
    return cache[name];
  },
});

// ---------- Funções de servidor (Supabase Edge Functions) ----------
// Devolve { data } como o SDK do Base44 (resposta do axios)
const functions = {
  async invoke(name, payload = {}) {
    const { data, error } = await supabase.functions.invoke(name, { body: payload });
    if (error) {
      let details = null;
      try { details = await error.context?.json?.(); } catch { /* sem corpo JSON */ }
      const err = new Error(details?.error || error.message || `Erro na função ${name}`);
      err.status = error.context?.status;
      err.response = { data: details, status: error.context?.status };
      throw err;
    }
    return { data };
  },
};

// ---------- Utilizadores ----------
const users = {
  // Convite feito no servidor (precisa da chave de administração)
  async inviteUser(email, role = 'user') {
    return functions.invoke('inviteUser', { email, role });
  },
};

export const db = { entities, functions, users, auth };
export default db;
