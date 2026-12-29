// AJUSTADO À MÃO: função nova (no Base44 isto era feito pelo SDK no browser).
// Gestão de contas pelo administrador, com a chave de serviço (nunca no browser):
//   { action: "invite", email, role }            → envia convite por email
//   { action: "create", email, password, role }  → cria a conta já confirmada
//   { action: "delete", id }                     → apaga a conta (e o perfil)
// A palavra-passe dos motoristas NÃO é guardada em lado nenhum além do Supabase Auth.
import { createClientFromRequest, getServiceClient, serve } from "../_shared/base44.ts";

const SITE_URL = Deno.env.get("SITE_URL") || "https://lisbonsevillefaroriders.com";
const isEmail = (e: unknown) => typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const cleanRole = (r: unknown) => (r === "admin" ? "admin" : "user");

serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const me = await base44.auth.me().catch(() => null);
  if (me?.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const admin = getServiceClient().auth.admin;
  const setRole = async (id: string, role: string) => {
    const { error } = await getServiceClient().from("profiles").update({ role }).eq("id", id);
    if (error) throw error;
  };

  switch (body.action) {
    case "invite": {
      if (!isEmail(body.email)) return Response.json({ error: "Email inválido" }, { status: 400 });
      const { data, error } = await admin.inviteUserByEmail(body.email.trim().toLowerCase(), {
        redirectTo: `${SITE_URL}/reset-password`,
      });
      if (error) return Response.json({ error: error.message }, { status: 400 });
      await setRole(data.user.id, cleanRole(body.role));
      return Response.json({ ok: true, id: data.user.id });
    }
    case "create": {
      if (!isEmail(body.email)) return Response.json({ error: "Email inválido" }, { status: 400 });
      if (typeof body.password !== "string" || body.password.length < 8) {
        return Response.json({ error: "A palavra-passe deve ter pelo menos 8 caracteres" }, { status: 400 });
      }
      const { data, error } = await admin.createUser({
        email: body.email.trim().toLowerCase(),
        password: body.password,
        email_confirm: true,
      });
      if (error) return Response.json({ error: error.message }, { status: 400 });
      await setRole(data.user.id, cleanRole(body.role));
      return Response.json({ ok: true, id: data.user.id });
    }
    case "delete": {
      if (typeof body.id !== "string") return Response.json({ error: "id em falta" }, { status: 400 });
      if (body.id === me.id) return Response.json({ error: "Não pode apagar a sua própria conta aqui" }, { status: 400 });
      const { error } = await admin.deleteUser(body.id);
      if (error) return Response.json({ error: error.message }, { status: 400 });
      return Response.json({ ok: true });
    }
    default:
      return Response.json({ error: "Ação desconhecida" }, { status: 400 });
  }
});
