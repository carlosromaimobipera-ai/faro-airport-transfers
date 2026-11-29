# Transfers Algarvestar (lisbonsevillefaroriders.com): migração do Base44

## Contexto
Este é o código exportado do **Base44** da aplicação de transfers privados (Faro, Lisboa, Porto, Sevilha e Granada).
O objetivo é **sair do Base44** e passar para uma stack standard que seja do dono:

- **Frontend:** manter o React + Vite + Tailwind + shadcn/ui existente e alojá-lo no alojamento web que o dono já tem (**WebHS**, com cPanel, preferida, ou **IONOS**: confirmar onde está o domínio) com o domínio lisbonsevillefaroriders.com. A Vercel não é usada.
- **Base de dados + autenticação + storage:** **Supabase** (Postgres + Auth + RLS)
- **Funções de servidor:** Supabase Edge Functions (já são Deno/TypeScript, por isso a conversão é direta)
- **Automatismos agendados:** `pg_cron` + `pg_net` no Supabase

O site atual continua a funcionar no Base44 até a nova versão estar testada. **Não desligar nada no Base44.**

O dono do projeto fala português de Portugal e não é programador: explicar cada passo de forma simples e pedir-lhe só o que for mesmo necessário (contas, chaves, cliques em painéis).

## O que existe no código (inventário)

### Frontend (`src/`)
- Rotas em `src/App.jsx`: `/`, `/transfers/faro`, `/transfers/lisbon`, `/transfers/seville`, `/chauffeur-por-hora`, `/transfer-day-trips`, `/confirmacao`, `/review`, `/contacto`, `/sobre`, `/politica-de-privacidade`, `/termos-de-servico`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/area-cliente`, `/eliminar-conta`, `/admin`, `/driver`, `/mfa`, `/oauth-consent`
- Cliente Base44: `src/api/base44Client.js` (54 ficheiros importam `base44`)
- Contextos: auth (`src/lib/AuthContext.jsx`, MFA em `authMfa*.js`), idioma (`i18n.js`), moeda (EUR/GBP/USD/BRL/CHF/SEK)
- Admin (`src/components/admin/`): reservas, motoristas, CRM, utilizadores, preços, regras de preço, mapa de motoristas em direto, dashboard financeiro, indisponibilidades, exportação do horário diário
- Motorista (`src/components/driver/`): reservas atribuídas, passos da viagem, GPS (`useGpsTracking.js`), horas de serviço e registo de serviço

### Utilização do SDK Base44 (o que é preciso substituir)
- `base44.entities.X.list/filter/get/create/update/delete` → `supabase.from('x')...`
- `base44.asServiceRole.entities...` (dentro das funções) → cliente Supabase com a service role key
- `base44.auth.*` (me, loginViaEmailPassword, loginWithProvider('google'), register, verifyOtp, resendOtp, resetPasswordRequest, resetPassword, updateMe, logout, redirectToLogin, setToken, isAuthenticated) → Supabase Auth
- `base44.functions.invoke('nome', payload)` → `supabase.functions.invoke('nome', { body })`
- `base44.users.inviteUser` → `supabase.auth.admin.inviteUserByEmail` (numa edge function)
- `base44.asServiceRole.integrations.Core.InvokeLLM` (usado em `syncAlgarveNews`) → chamada direta a uma API de LLM (pedir a chave ao dono) ou desativar
- `base44.asServiceRole.connectors` (Google Calendar) → OAuth Google próprio ou service account

**Estratégia recomendada:** criar `src/api/db.js`, uma camada fina com a mesma "forma" das chamadas mais usadas, para trocar o Base44 pelo Supabase sem reescrever todos os componentes de uma vez. Depois ir limpando.

### Tabelas (`base44/entities/*.jsonc`)
16 entidades, cada uma com o schema e as regras RLS no próprio ficheiro: AlgarveNews, Booking, Client, ClientReminder, Driver, DriverLocation, DriverUnavailability, EmailSent, PopularPlace, PriceConfig, PriceRule, Review, Route, RouteDistance, ServiceLog, User.
- Converter cada uma numa tabela Postgres (snake_case, `id uuid`, `created_date`, `updated_date` e `created_by_id`, como no Base44)
- Traduzir as regras `rls` de cada ficheiro em políticas RLS do Supabase. Os papéis são `admin`, motorista (por `driver_email`/`driver_id`) e cliente (por `customer_email`). Guardar o papel numa tabela `profiles` (`role`).
- Gerar as migrações em `supabase/migrations/`.

### Funções de servidor (`base44/functions/*/entry.ts`)
31 funções Deno, entre elas: PayPal (`createPaypalOrder`, `capturePaypalOrder`, `getPaypalClientId`), Google Maps/Places (`geocodeAddress`, `getPlacePredictions`, `calculateDistance`, `precomputeRouteDistances`, `getGoogleApiKey`), emails pela Resend (`notify*`, `send*`, `emailTranslations`), PDFs (`generateInvoicePdf`, `exportServiceLogPdf`, `exportDriverPdf`, `exportDailySchedule`), `exportBookingsCSV`, `webhookReceiveBooking`, `getBookingPublic`, `weeklyReport`, `syncAlgarveNews`, `syncAlgarveCalendar` e `syncBookingToCalendar`.
Código partilhado: `base44/shared/routing.ts`, `base44/shared/voucher.ts`.
→ Converter em `supabase/functions/<nome>/index.ts`.

### Automatismos (`base44/workflows/*.jsonc`)
Atenção: há **duplicados** (dois "Alerta ao Motorista — Nova Atribuição" e dois "Email de Confirmação ao Cliente"). Confirmar com o dono qual está ativo para não enviar emails em duplicado.
| Automatismo | Função |
|---|---|
| Email de confirmação ao cliente (nova reserva) | notifyBookingCreated |
| Notificar admin (nova reserva) | notifyAdminNewBooking |
| Alerta ao motorista (atribuição) | notifyDriverAssigned |
| Sincronizar reserva com o Google Calendar | syncBookingToCalendar |
| Lembrete ao cliente 24h antes | sendClientReminder |
| Lembrete ao motorista 1h antes da recolha | sendDriverReminder |
| Pedido de feedback 24h após a reserva | sendFeedbackRequest |
| Pedido de avaliação ao cliente | sendReviewRequest |
| Pedido automático de avaliação Google | processPendingReviewRequests |
| Sync de notícias do Algarve (IA) | syncAlgarveNews |
| Sync do calendário de eventos do Algarve | syncAlgarveCalendar |
Ler cada `.jsonc` para saber o gatilho (evento de entidade ou cron). Os eventos de entidade → Database Webhooks/triggers do Supabase. Os cron → `pg_cron`.

### Segredos / variáveis de ambiente necessárias
`RESEND_API_KEY`, `FROM_EMAIL`, `ADMIN_EMAIL`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `GOOGLE_MAPS_SERVER_KEY`, `GOOGLE_PLACES_API_KEY`, `VITE_GOOGLE_PLACES_API_KEY`, `VITE_PAYPAL_CLIENT_ID`, `INTERNAL_AUTOMATION_SECRET`, mais `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`.
O dono tem de copiar os valores atuais do painel do Base44 (Settings → Secrets) ou das contas PayPal/Resend/Google. **Nunca fazer commit de chaves.** Usar `.env.local` e `supabase secrets set`.

## Problemas a corrigir durante a migração
1. **Palavra-passe dos motoristas guardada em texto simples:** `Driver.app_password` (ver `src/components/admin/DriversManager.jsx`). Na nova versão, criar o motorista com `auth.admin.createUser`/convite e **não guardar a palavra-passe na tabela**.
2. **Automatismos duplicados** (ver acima).
3. Dependências que podem não ser usadas: `@stripe/*` (os pagamentos são PayPal). Confirmar antes de remover.
4. O **blog** (~80 artigos no site público) **não está neste código**: não há rota de blog em `App.jsx`. Perguntar ao dono onde está alojado o blog antes de mudar o DNS, para não o perder.

## Dados
O ZIP traz apenas a estrutura, não os dados. O dono tem de exportar cada tabela do Base44 em CSV (Dashboard → Data → cada entidade → Export). Criar `scripts/import-csv.ts` para os importar para o Supabase, mantendo os IDs originais (as reservas referenciam `driver_id`, etc.).
**Utilizadores:** as palavras-passe não são exportáveis. Importar os emails para o Supabase Auth e, no lançamento, enviar a todos um email de "definir nova palavra-passe". O login com Google continua a funcionar depois de configurar o Google OAuth no Supabase.

## Plano de trabalho (seguir por esta ordem e confirmar com o dono no fim de cada fase)
1. **Preparação:** `git init`, primeiro commit com o código original intacto (branch `base44-original`), `npm install`, confirmar que compila (`npm run build`).
2. **Supabase:** guiar o dono a criar a conta e o projeto (região UE, Frankfurt ou Paris). Instalar a Supabase CLI e fazer `supabase init` / `supabase link`.
3. **Esquema:** migrações SQL das 16 tabelas, tabela `profiles` e políticas RLS.
4. **Auth:** email+palavra-passe, Google OAuth, OTP/MFA e recuperação de palavra-passe. Substituir `AuthContext.jsx` e `ProtectedRoute.jsx`.
5. **Camada de dados:** substituir o `base44Client.js` por `supabaseClient.js` + `db.js` e migrar os 54 ficheiros.
6. **Edge Functions:** portar as 31 funções e o código partilhado. Testar o PayPal em sandbox primeiro.
7. **Automatismos:** triggers/webhooks + `pg_cron`. Desativar os duplicados.
8. **Importar dados** a partir dos CSV.
9. **Remover o Base44:** `@base44/sdk`, `@base44/vite-plugin`, `app-params.js` e a pasta `base44/` (mantê-la só no branch original).
10. **Deploy no alojamento (WebHS/IONOS):** `npm run build` e enviar a pasta `dist/` por SFTP (pedir ao dono os dados de acesso SFTP/cPanel). Criar `public/.htaccess` com rewrite de SPA (todas as rotas para `index.html`, exceto ficheiros existentes e `/.well-known/`), forçar HTTPS e ativar o SSL (Let's Encrypt/AutoSSL no cPanel). Criar `scripts/deploy.sh` para as atualizações futuras. Testar primeiro num subdomínio (ex.: `novo.lisbonsevillefaroriders.com`) com o dono: reserva de teste, pagamento sandbox, painel admin, painel de motorista com GPS e emails.
11. **Lançamento do site:** apontar o domínio principal para a nova versão, enviar o email de redefinição de palavra-passe aos utilizadores e manter o Base44 ligado em paralelo.
12. **Apps móveis (as contas Google Play e Apple são do dono):** manter as MESMAS apps e publicar uma atualização.
    - Android: package `com.base69f9fe03f147edc32575e815.app`; iOS: "Transfers Algarvestar", App Store id `6782687502`. **Não mudar estes identificadores**, ou a loja trata-a como uma app nova.
    - Usar o **Capacitor** (`@capacitor/android`, `@capacitor/ios`) com o mesmo `appId`. Para o GPS dos motoristas em segundo plano, avaliar o `@capacitor/geolocation` / background geolocation.
    - Ícones e splash: estão em `media.base44.com` (ver `public/manifest.json`). Descarregá-los já para `public/icons/` e gerá-los com `@capacitor/assets`.
    - Google: verificar no Play Console se a Play App Signing está ativa. Se a chave de upload foi gerada pelo Base44 e o dono não a tiver, guiá-lo no pedido de "redefinir chave de upload" (Integridade da app) e gerar uma nova keystore (guardá-la fora do repositório, com cópia de segurança). Atualizar o `public/.well-known/assetlinks.json` com a impressão digital SHA-256 do certificado de assinatura da app (Play Console → Integridade da app).
    - Apple: **o dono NÃO tem Mac.** Fazer o build do iOS na cloud com o **Codemagic** (ligado ao repositório GitHub, com `codemagic.yaml` no projeto). Usar a assinatura automática com uma chave da App Store Connect API (o dono cria-a em App Store Connect → Utilizadores e acesso → Integrações → Chaves) e publicar diretamente no TestFlight/App Store a partir do Codemagic. Nunca pôr a chave no repositório: guardá-la nas variáveis seguras do Codemagic. Gerar os certificados/perfis na conta Apple do dono. Garantir funcionalidades nativas reais (GPS, notificações) por causa da regra 4.2 da Apple (apps que são só um site são recusadas).
    - Incrementar `versionCode`/`CFBundleVersion`, preparar as notas da versão (PT/EN) e guiar o dono no upload e no envio para revisão. Fazer isto só depois de o novo site estar estável.
13. Só depois de as atualizações das apps estarem aprovadas nas duas lojas e de 1–2 semanas estável: cancelar o Base44 e cancelar o alojamento que ficar sem uso (IONOS ou WebHS).

## Regras
- Fazer commits pequenos e frequentes, com mensagens em português.
- Não apagar funcionalidades. Se algo não tiver equivalente direto, perguntar ao dono.
- Manter os textos, as traduções e o design atuais. Esta migração é técnica, não um redesign.
