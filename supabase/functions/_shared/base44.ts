// Camada de compatibilidade: dá às funções portadas do Base44 o mesmo
// createClientFromRequest(req) que usavam, mas sobre o Supabase.
//   base44.auth.me()                    → utilizador da sessão (perfil com role)
//   base44.entities.X                   → com as permissões (RLS) de quem chamou
//   base44.asServiceRole.entities.X     → acesso total (chave de serviço, só no servidor)
//   base44.asServiceRole.functions.invoke → chama outra Edge Function
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
// deno-lint-ignore no-explicit-any
import { createEntities as createEntitiesJs } from "./entitiesCore.js";
// deno-lint-ignore no-explicit-any
const createEntities = createEntitiesJs as (client: SupabaseClient, schema: unknown) => Record<string, any>;
import { SCHEMA } from "./schema.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

let serviceClient: SupabaseClient | null = null;
export function getServiceClient(): SupabaseClient {
  if (!serviceClient) serviceClient = createClient(SUPABASE_URL, SERVICE_KEY, noSession);
  return serviceClient;
}

// Token do utilizador (não as chaves públicas do projeto, que não são sessões)
function bearerToken(req: Request): string | null {
  const h = req.headers.get("Authorization") || "";
  const token = h.replace(/^Bearer\s+/i, "").trim();
  if (!token || token === ANON_KEY || token.startsWith("sb_publishable_") || token.startsWith("sb_secret_")) return null;
  return token.split(".").length === 3 ? token : null;
}

function httpError(message: string, status: number) {
  const e = new Error(message) as Error & { status?: number };
  e.status = status;
  return e;
}

async function invokeFunction(name: string, payload: unknown, token: string) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: ANON_KEY },
    body: JSON.stringify(payload ?? {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw httpError(data?.error || `Function ${name} failed (${res.status})`, res.status);
  return { data };
}

export function createClientFromRequest(req: Request) {
  const token = bearerToken(req);
  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    ...noSession,
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
  });
  let mePromise: Promise<Record<string, unknown>> | null = null;

  const auth = {
    me() {
      if (!mePromise) {
        mePromise = (async () => {
          if (!token) throw httpError("Not authenticated", 401);
          const { data, error } = await getServiceClient().auth.getUser(token);
          if (error || !data?.user) throw httpError("Not authenticated", 401);
          const u = data.user;
          const { data: profile } = await getServiceClient().from("profiles").select("*").eq("id", u.id).maybeSingle();
          return {
            ...(u.user_metadata || {}),
            ...(profile || {}),
            id: u.id,
            email: u.email,
            role: profile?.role || "user",
            full_name: profile?.full_name || u.user_metadata?.full_name || "",
          };
        })();
      }
      return mePromise;
    },
    async isAuthenticated() {
      try { await auth.me(); return true; } catch { return false; }
    },
  };

  const notConfigured = (what: string) => (..._args: unknown[]): never => {
    throw httpError(`${what} ainda não está configurado na nova versão`, 501);
  };

  return {
    auth,
    entities: createEntities(userClient, SCHEMA),
    functions: { invoke: (name: string, payload?: unknown) => invokeFunction(name, payload, token || ANON_KEY) },
    // Analytics do Base44: sem equivalente (o site já usa o Google Analytics)
    analytics: { track: async (..._args: unknown[]) => {} },
    asServiceRole: {
      entities: createEntities(getServiceClient(), SCHEMA),
      functions: { invoke: (name: string, payload?: unknown) => invokeFunction(name, payload, SERVICE_KEY) },
      connectors: { getConnection: notConfigured("A ligação ao Google Calendar") },
      integrations: { Core: { InvokeLLM: notConfigured("A IA (InvokeLLM)") } },
      supabase: getServiceClient(),
    },
  };
}

// ---------- Servidor HTTP com CORS (o site chama as funções a partir do browser) ----------
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-secret",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

export function serve(handler: (req: Request) => Response | Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    let res: Response;
    try {
      res = await handler(req);
    } catch (e) {
      const err = e as Error & { status?: number };
      res = Response.json({ error: err?.message || "Internal error" }, { status: err?.status || 500 });
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(corsHeaders)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  });
}
