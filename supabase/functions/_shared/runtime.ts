// Substitui o módulo "base44:runtime" do Base44.
// waitUntil: continua o trabalho depois de responder (ex.: guardar cache).
export function waitUntil(promise: Promise<unknown>) {
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(promise);
  else promise.catch((e) => console.error("waitUntil:", e));
}

// secrets.get("NOME") → segredo definido com `supabase secrets set NOME=...`
export const secrets = {
  get: (name: string) => Deno.env.get(name),
};
