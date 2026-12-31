// NOTA: a pasta base44/ foi retirada na fase 9. Para voltar a correr este script:
//   git checkout base44-original -- base44   (e no fim: git rm -r --cached base44 && rm -rf base44)
// Copia o código partilhado do site para as Edge Functions (que não podem importar de src/).
// Uso: node scripts/sync-functions-shared.mjs   (correr depois de mudar src/api/entitiesCore.js ou schema.js)
import fs from "node:fs";

const OUT = "supabase/functions/_shared";
const note = "// CÓPIA GERADA por scripts/sync-functions-shared.mjs. Editar o original em src/api/.\n";
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/entitiesCore.js`, note + fs.readFileSync("src/api/entitiesCore.js", "utf8"));
// Mapa de tabelas numa linha (mais pequeno para enviar ao Supabase)
const { SCHEMA } = await import(new URL("../src/api/schema.js", import.meta.url));
fs.writeFileSync(`${OUT}/schema.js`, note + `export const SCHEMA = ${JSON.stringify(SCHEMA)};\n`);
// Código partilhado das funções do Base44 (routing, voucher): só troca o import do runtime
for (const f of ["routing.ts", "voucher.ts"]) {
  const src = fs.readFileSync(`base44/shared/${f}`, "utf8").replace(/from ["']base44:runtime["']/g, 'from "./runtime.ts"');
  fs.writeFileSync(`${OUT}/${f}`, "// Portado de base44/shared/" + f + " (gerado por scripts/sync-functions-shared.mjs)\n" + src);
}
console.log("ok");
