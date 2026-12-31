// Camada de dados com a mesma "forma" que o SDK do Base44 (base44.entities / functions / users),
// mas sobre o Supabase. Os componentes chamam db.entities.Booking.filter(...) como antes.
import { supabase } from '@/api/supabaseClient';
import { SCHEMA } from '@/api/schema';
import { auth } from '@/lib/auth';
import { createEntities } from '@/api/entitiesCore';

const entities = createEntities(supabase, SCHEMA);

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

  // Chamada "em bruto" que devolve a Response do fetch (para PDFs e outros ficheiros).
  // Envia a sessão do utilizador, se houver; senão a chave pública.
  async fetch(name, payload = {}) {
    const baseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    const { data: { session } } = await supabase.auth.getSession();
    return fetch(`${baseUrl}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${session?.access_token || anonKey}`,
      },
      body: JSON.stringify(payload),
    });
  },
};

// ---------- Utilizadores ----------
// Contas criadas/apagadas no servidor (função adminUsers, só para administradores)
const users = {
  async inviteUser(email, role = 'user') {
    return functions.invoke('adminUsers', { action: 'invite', email, role });
  },
  async createUser(email, password, role = 'user') {
    return functions.invoke('adminUsers', { action: 'create', email, password, role });
  },
  async deleteUser(id) {
    return functions.invoke('adminUsers', { action: 'delete', id });
  },
};

// Apagar um "User" apaga a conta de acesso (como no Base44), não só o perfil
entities.User.delete = (id) => users.deleteUser(id);

export const db = { entities, functions, users, auth };
export default db;
