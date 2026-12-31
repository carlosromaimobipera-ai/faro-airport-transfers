// Segredo interno dos automatismos (cabeçalho x-internal-secret).
// É gerado dentro da base de dados (Supabase Vault) e nunca sai de lá a não ser
// para as próprias funções — ninguém o precisa de copiar ou conhecer.
// Se não existir no Vault, usa o segredo INTERNAL_AUTOMATION_SECRET das Edge Functions.
import { getServiceClient } from "./base44.ts";

async function loadInternalSecret(): Promise<string | undefined> {
  try {
    const { data, error } = await getServiceClient().rpc("get_internal_automation_secret");
    if (!error && typeof data === "string" && data) return data;
    if (error) console.log("internalSecret: Vault indisponível:", error.message);
  } catch (e) {
    console.log("internalSecret: erro a ler o Vault:", (e as Error).message);
  }
  return Deno.env.get("INTERNAL_AUTOMATION_SECRET") || undefined;
}

export const INTERNAL_AUTOMATION_SECRET = await loadInternalSecret();
