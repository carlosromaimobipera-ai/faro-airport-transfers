// NOTA: a pasta base44/ foi retirada na fase 9. Para voltar a correr este script:
//   git checkout base44-original -- base44   (e no fim: git rm -r --cached base44 && rm -rf base44)
// Porta as funções do Base44 (base44/functions/<nome>/entry.ts) para Supabase Edge
// Functions (supabase/functions/<nome>/index.ts), mantendo a lógica igual.
// A compatibilidade (createClientFromRequest, CORS) está em supabase/functions/_shared/base44.ts.
// Uso: node scripts/port-functions.mjs [nome ...]   (sem nomes: todas)
// Não reescreve funções que já foram ajustadas à mão (marcadas com "// AJUSTADO À MÃO").
import fs from "node:fs";

const SRC = "base44/functions";
const DST = "supabase/functions";
const SKIP = new Set(["emailTranslations"]); // só um helper, não é uma função (e não é usado)

const names = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(SRC);
for (const name of names) {
  if (SKIP.has(name)) continue;
  const out = `${DST}/${name}/index.ts`;
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8").includes("// AJUSTADO À MÃO")) {
    console.log(`= ${name} (ajustado à mão, não mexido)`);
    continue;
  }
  let code = fs.readFileSync(`${SRC}/${name}/entry.ts`, "utf8");

  code = code.replace(
    /import\s*\{\s*createClientFromRequest\s*\}\s*from\s*['"]npm:@base44\/sdk@[^'"]+['"];?/,
    'import { createClientFromRequest, serve } from "../_shared/base44.ts";'
  );
  code = code.replace(/from\s*["']base44:runtime["']/g, 'from "../_shared/runtime.ts"');
  code = code.replace(/(["'])\.\.\/\.\.\/shared\//g, "$1../_shared/");
  code = code.replace(/\bDeno\.serve\(/g, "serve(");
  if (/export default async function/.test(code)) {
    code = code.replace(/export default async function\s*\(/, "serve(async function (");
    code = code.trimEnd() + ");\n";
  }
  // Segredo interno dos automatismos: vem do Vault (ver _shared/internalSecret.ts).
  // O webhook externo mantém o segredo das Edge Functions, que o dono pode partilhar.
  if (name !== "webhookReceiveBooking" && /INTERNAL_AUTOMATION_SECRET["']\)/.test(code)) {
    code = code.replace(/(?:Deno\.env\.get|secrets\.get)\(\s*["']INTERNAL_AUTOMATION_SECRET["']\s*\)/g, "INTERNAL_AUTOMATION_SECRET");
    code = 'import { INTERNAL_AUTOMATION_SECRET } from "../_shared/internalSecret.ts";\n' + code;
  }
  if (/\bserve\(/.test(code) && !/import \{[^}]*\bserve\b[^}]*\} from "\.\.\/_shared\/base44\.ts"/.test(code)) {
    code = 'import { serve } from "../_shared/base44.ts";\n' + code;
  }
  if (/@base44\/sdk|base44:runtime/.test(code)) throw new Error(`${name}: ficou uma referência ao Base44`);

  fs.mkdirSync(`${DST}/${name}`, { recursive: true });
  fs.writeFileSync(out, `// Portado de base44/functions/${name}/entry.ts por scripts/port-functions.mjs\n${code}`);
  console.log(`+ ${name}`);
}
