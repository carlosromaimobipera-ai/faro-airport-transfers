-- Fase 8: apoio à importação dos dados do Base44.
-- Os registos do Base44 são guardados em bruto (JSON) em private.import_raw e depois
-- copiados para as tabelas públicas com os IDs e datas originais.
-- Já aplicada no projeto Supabase (nome: importacao_base44_apoio + legacy_users).

create table if not exists private.import_raw (
  entity text not null,
  id text not null,
  data jsonb not null,
  imported_at timestamptz default now(),
  primary key (entity, id)
);

-- O Base44 exporta "" em colunas de data/número; remove essas chaves para ficarem null.
create or replace function private.clean_for(p_table text, j jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
  from jsonb_each(j) as e(k, v)
  where not (v = '""'::jsonb and exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = p_table and c.column_name = k
      and c.data_type not in ('text', 'character varying')));
$$;

-- Copia os registos de uma entidade para a tabela correspondente (não repete os que já existem).
create or replace function private.apply_import(p_entity text, p_table text)
returns integer language plpgsql set search_path = '' as $$
declare n integer;
begin
  execute format(
    'insert into public.%1$I select r.* from private.import_raw i,
       lateral jsonb_populate_record(null::public.%1$I, private.clean_for(%2$L, i.data)) r
     where i.entity = %3$L on conflict (id) do nothing', p_table, p_table, p_entity);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Utilizadores do Base44 (as palavras-passe não são exportáveis).
-- As contas no Supabase Auth são criadas no lançamento (fase 11), com email de "definir palavra-passe".
create table if not exists private.legacy_users (
  base44_id text primary key,
  email text not null,
  full_name text,
  role text,
  created_date timestamptz,
  auth_created boolean not null default false
);
