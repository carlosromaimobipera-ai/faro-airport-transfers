// NOTA: a pasta base44/ foi retirada na fase 9. Para voltar a correr este script:
//   git checkout base44-original -- base44   (e no fim: git rm -r --cached base44 && rm -rf base44)
// Gera a migração SQL do Supabase a partir dos esquemas do Base44 (base44/entities/*.jsonc).
// Uso: node scripts/gen-schema.mjs > supabase/migrations/<data>_esquema_inicial.sql
//      node scripts/gen-schema.mjs --client > src/api/schema.js
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve("base44/entities");

// Campos que não passam para a nova base de dados
const SKIP = { Driver: ["app_password"] }; // palavra-passe em texto simples: passa para o Supabase Auth

const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

function sqlType(p) {
  if (p.type === "string") return p.format === "date" ? "date" : p.format === "date-time" ? "timestamptz" : "text";
  if (p.type === "number" || p.type === "integer") return "numeric";
  if (p.type === "boolean") return "boolean";
  if (p.type === "object") return "jsonb";
  if (p.type === "array") return p.items?.type === "number" ? "numeric[]" : p.items?.type === "object" ? "jsonb" : "text[]";
  return "text";
}

function sqlDefault(p, type) {
  if (p.default === undefined) return "";
  if (type === "jsonb") return ` default ${q(JSON.stringify(p.default))}::jsonb`;
  if (type.endsWith("[]")) return ` default '{}'`;
  if (typeof p.default === "string") return ` default ${q(p.default)}`;
  return ` default ${p.default}`;
}

// Traduz uma regra "rls" do Base44 numa expressão SQL
function rule(r) {
  if (r === true) return "true";
  if (r === false || r == null) return "false";
  if (r.$or) return r.$or.map((x) => `(${rule(x)})`).join(" or ");
  if (r.$and) return r.$and.map((x) => `(${rule(x)})`).join(" and ");
  const parts = Object.entries(r).map(([k, v]) => {
    if (k === "user_condition") {
      if (v.role === "admin") return "public.is_admin()";
      throw new Error("user_condition desconhecida: " + JSON.stringify(v));
    }
    const col = k.replace(/^data\./, "");
    if (v === "{{user.email}}") return `lower(${col}) = public.auth_email()`;
    if (v === "{{user.id}}") {
      // No Base44 o driver_id guarda o id do registo Driver, não o do utilizador
      if (col === "driver_id") return `public.is_my_driver(${col})`;
      return `${col} = auth.uid()::text`;
    }
    throw new Error("regra desconhecida: " + k + "=" + JSON.stringify(v));
  });
  return parts.join(" and ");
}

const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".jsonc")).sort();
const out = [];
const BASE_COLUMNS = { id: "text", created_date: "timestamptz", updated_date: "timestamptz", created_by_id: "text", created_by: "text" };
// Mapa entidade → tabela/colunas para o site (src/api/schema.js)
const clientMap = {
  User: {
    table: "profiles",
    columns: { id: "uuid", email: "text", full_name: "text", role: "text", phone: "text", account_deleted: "boolean", base44_id: "text", created_date: "timestamptz", updated_date: "timestamptz" },
  },
};
const policies = [];

out.push(`-- Esquema inicial gerado a partir de base44/entities (scripts/gen-schema.mjs). Não editar à mão.
-- Os ids são text para manter os ids originais do Base44 na importação dos CSV.

create extension if not exists pgcrypto;

-- ===== Perfis (substitui a entidade User do Base44) =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'user' check (role in ('admin', 'user')),
  base44_id text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);

create or replace function public.auth_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- Cria o perfil automaticamente quando alguém se regista
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Só um admin pode mudar o papel (role) de alguém
create or replace function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Sem permissão para alterar o papel';
  end if;
  return new;
end $$;

create trigger profiles_protect_role before update on public.profiles
for each row execute function public.protect_profile_role();

create or replace function public.set_updated_date() returns trigger
language plpgsql as $$ begin new.updated_date = now(); return new; end $$;

create trigger profiles_updated_date before update on public.profiles
for each row execute function public.set_updated_date();

alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy profiles_delete on public.profiles for delete to authenticated using (public.is_admin());
`);

for (const f of files) {
  const e = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
  if (e.name === "User") continue; // tratado na tabela profiles
  const table = snake(e.name);
  clientMap[e.name] = {
    table,
    columns: {
      ...BASE_COLUMNS,
      ...Object.fromEntries(
        Object.entries(e.properties || {})
          .filter(([n]) => !(SKIP[e.name] || []).includes(n))
          .map(([n, p]) => [n, sqlType(p)])
      ),
    },
  };
  const req = new Set(e.required || []);
  const cols = [
    "  id text primary key default gen_random_uuid()::text",
    "  created_date timestamptz not null default now()",
    "  updated_date timestamptz not null default now()",
    "  created_by_id text default auth.uid()::text",
    "  created_by text default nullif(public.auth_email(), '')",
  ];
  for (const [name, p] of Object.entries(e.properties || {})) {
    if ((SKIP[e.name] || []).includes(name)) continue;
    const type = sqlType(p);
    cols.push(`  ${name} ${type}${sqlDefault(p, type)}${req.has(name) ? " not null" : ""}`);
  }
  out.push(`-- ===== ${e.name} =====\ncreate table public.${table} (\n${cols.join(",\n")}\n);`);
  for (const [name, p] of Object.entries(e.properties || {})) {
    if ((SKIP[e.name] || []).includes(name)) continue;
    const c = [p.description, p.enum && "Valores: " + p.enum.join(", ")].filter(Boolean).join(" | ");
    if (c) out.push(`comment on column public.${table}.${name} is ${q(c)};`);
  }
  out.push(`create trigger ${table}_updated_date before update on public.${table} for each row execute function public.set_updated_date();`);
  out.push(`alter table public.${table} enable row level security;\n`);

  const r = e.rls || {};
  const roles = (expr) => (expr === "true" ? "anon, authenticated" : "authenticated");
  const sel = rule(r.read), ins = rule(r.create), upd = rule(r.update), del = rule(r.delete);
  policies.push(`-- ${e.name}`);
  if (sel !== "false") policies.push(`create policy ${table}_select on public.${table} for select to ${roles(sel)} using (${sel});`);
  if (ins !== "false") policies.push(`create policy ${table}_insert on public.${table} for insert to ${roles(ins)} with check (${ins});`);
  if (upd !== "false") policies.push(`create policy ${table}_update on public.${table} for update to ${roles(upd)} using (${upd}) with check (${upd});`);
  if (del !== "false") policies.push(`create policy ${table}_delete on public.${table} for delete to ${roles(del)} using (${del});`);
}

out.push(`-- ===== Funções que dependem das tabelas =====
-- Verdadeiro se o driver_id pertence ao motorista com sessão iniciada (pelo email)
create or replace function public.is_my_driver(p_driver_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.driver where id = p_driver_id and lower(email) = public.auth_email() and public.auth_email() <> '')
$$;

-- ===== Índices =====
create index booking_customer_email_idx on public.booking (lower(customer_email));
create index booking_driver_email_idx on public.booking (lower(driver_email));
create index booking_driver_id_idx on public.booking (driver_id);
create index booking_transfer_date_idx on public.booking (transfer_date);
create index booking_booking_ref_idx on public.booking (booking_ref);
create index driver_email_idx on public.driver (lower(email));
create index driver_location_driver_id_idx on public.driver_location (driver_id, created_date desc);
create index driver_unavailability_driver_id_idx on public.driver_unavailability (driver_id);
create index service_log_driver_id_idx on public.service_log (driver_id);
create index route_distance_lookup_key_idx on public.route_distance (lookup_key);
create index email_sent_booking_id_idx on public.email_sent (booking_id);
create index review_booking_id_idx on public.review (booking_id);

-- ===== Políticas RLS (traduzidas das regras "rls" do Base44) =====
${policies.join("\n")}
`);

if (process.argv.includes("--client")) {
  console.log(`// Gerado por scripts/gen-schema.mjs --client a partir de base44/entities. Não editar à mão.
// Entidade do Base44 → tabela e colunas no Supabase (usado por src/api/db.js).
export const SCHEMA = ${JSON.stringify(clientMap, null, 2)};`);
} else {
  console.log(out.join("\n"));
}
