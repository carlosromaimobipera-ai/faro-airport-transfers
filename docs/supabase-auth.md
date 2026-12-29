# Configuração do login no painel do Supabase

**Estado (29/12/2026):** passos 1 a 4 feitos e testados (o email com o código chega do endereço info, com 6 dígitos). Faltam os passos 5 e 6 (logins sociais).

Estes passos fazem-se uma vez, no painel do Supabase (https://supabase.com/dashboard), no projeto **faro-airport-transfers**.
Nenhum destes valores vai para o código.

## 1. Envio de emails pela Resend (obrigatório)

Sem isto, o Supabase só envia meia dúzia de emails por hora e não deixa mudar o texto dos emails.

**Authentication → Emails → SMTP Settings → Enable custom SMTP**

| Campo | Valor |
|---|---|
| Sender email | o mesmo `FROM_EMAIL` usado hoje (ex.: `reservas@lisbonsevillefaroriders.com`) |
| Sender name | Transfers Algarvestar |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | a chave da Resend (`RESEND_API_KEY`, começa por `re_`) |

O domínio do remetente tem de estar verificado na Resend (já deve estar, porque o site atual envia emails por lá).

## 2. Código de 6 dígitos

**Authentication → Sign In / Providers → Email**
- **Confirm email**: ligado
- **Email OTP Length**: `6` (o ecrã de login espera 6 dígitos). Já é o valor por omissão: confirmado no teste de 29/12/2026.

## 3. Endereços do site

**Authentication → URL Configuration**
- **Site URL**: `https://lisbonsevillefaroriders.com`
- **Redirect URLs** (adicionar todas):
  - `http://localhost:5173/**`
  - `https://novo.lisbonsevillefaroriders.com/**`
  - `https://lisbonsevillefaroriders.com/**`

## 4. Textos dos emails

**Authentication → Emails → Templates** (depois do passo 1)

**Confirm sign up**, assunto `Your verification code`:
```html
<h2>Confirm your email</h2>
<p>Your verification code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>Enter this code on the website to finish creating your account.</p>
```

**Reset password**, assunto `Reset your password`:
```html
<h2>Reset your password</h2>
<p>Click the link below to choose a new password:</p>
<p><a href="{{ .RedirectTo }}?token={{ .TokenHash }}">Choose a new password</a></p>
<p>If you didn't request this, you can ignore this email.</p>
```
(O link tem de ser exatamente este: a página `/reset-password` lê o `token` do endereço.)

## 5. Login com o Google

O login com o Google do Base44 usava as credenciais do próprio Base44, por isso é preciso criar umas novas, da sua conta Google.

1. Abrir https://console.cloud.google.com/ → criar (ou escolher) um projeto.
2. **APIs e serviços → Ecrã de consentimento OAuth**: tipo "Externo", nome "Transfers Algarvestar", email de suporte, domínio `lisbonsevillefaroriders.com`. Publicar.
3. **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth**
   - Tipo: **Aplicação Web**
   - Origens JavaScript autorizadas: `https://lisbonsevillefaroriders.com`, `https://novo.lisbonsevillefaroriders.com`, `http://localhost:5173`
   - URIs de redirecionamento autorizados: `https://fdquokoptthvigdkrzxj.supabase.co/auth/v1/callback`
4. Copiar o **ID do cliente** e o **Segredo do cliente**.
5. No Supabase: **Authentication → Sign In / Providers → Google** → ligar e colar os dois valores → Save.

## 6. Login com Microsoft, Facebook e Apple

Os botões ficam, para os clientes entrarem com as contas que já têm. Cada um tem de ser ligado uma vez.
Em todos, o endereço de retorno ("redirect"/"callback") é o mesmo:

`https://fdquokoptthvigdkrzxj.supabase.co/auth/v1/callback`

### 6a. Microsoft (gratuito)
1. Abrir https://portal.azure.com → **Microsoft Entra ID → Registos de aplicações → Novo registo**.
2. Nome: `Transfers Algarvestar`.
3. **Tipos de conta suportados**: "Contas em qualquer diretório organizacional **e contas Microsoft pessoais**" (Hotmail, Outlook, Live). Sem isto, os clientes com Hotmail não conseguem entrar.
4. **URI de redirecionamento**: tipo **Web** → o endereço de retorno acima. Registar.
5. Copiar o **ID da aplicação (cliente)**.
6. **Certificados e segredos → Novo segredo do cliente** → validade de 24 meses → copiar o **Valor** logo (só aparece uma vez).
7. No Supabase: **Authentication → Sign In / Providers → Azure** → ligar, colar o ID e o segredo. Deixar o "Azure Tenant URL" vazio. Save.

⚠️ O segredo expira ao fim de 24 meses. Pôr um lembrete no calendário para criar um novo antes disso.

### 6b. Facebook (gratuito)
1. Abrir https://developers.facebook.com → **As minhas apps → Criar app** → caso de uso **"Autenticar e pedir dados aos utilizadores com o Login do Facebook"**.
2. **Casos de uso → Autenticação e criação de conta → Editar**: confirmar que `public_profile` e `email` estão ativos (se `email` não estiver, clicar **Adicionar**). Sem o `email`, o login falha.
3. **Login do Facebook → Definições → URIs de redirecionamento OAuth válidos**: o endereço de retorno acima → Guardar.
4. **Definições → Básicas**:
   - URL da Política de Privacidade: `https://lisbonsevillefaroriders.com/politica-de-privacidade`
   - URL dos Termos de Serviço: `https://lisbonsevillefaroriders.com/termos-de-servico`
   - Eliminação de dados do utilizador: `https://lisbonsevillefaroriders.com/eliminar-conta`
   - Copiar o **ID da app** e o **Segredo da app** (clicar "Mostrar").
5. **Publicar** a app (modo "Ativo"). Em modo de desenvolvimento só o próprio dono consegue entrar.
6. No Supabase: **Authentication → Sign In / Providers → Facebook** → ligar, colar o ID e o segredo → Save.

### 6c. Apple (precisa da conta Apple Developer paga, que já tem por causa da app iOS)
Em https://developer.apple.com/account:
1. Anotar o **Team ID** (10 caracteres, no canto superior direito).
2. **Identifiers → App IDs**: abrir o App ID da app "Transfers Algarvestar" e ativar **Sign in with Apple**. Deixar vazio o campo "Server-to-Server Notification Endpoint". Guardar.
3. **Identifiers → + → Services IDs**: descrição `Transfers Algarvestar Web`, identificador por exemplo `com.lisbonsevillefaroriders.web`. Depois de criar, abrir, ativar **Sign in with Apple → Configure**:
   - Primary App ID: o da app
   - Domains: `fdquokoptthvigdkrzxj.supabase.co`
   - Return URLs: o endereço de retorno acima
4. **Keys → +**: nome `Supabase Sign in with Apple`, ativar **Sign in with Apple** (ligada ao App ID) → descarregar o ficheiro `AuthKey_XXXXXXXXXX.p8` e anotar o **Key ID**.
   Guardar o `.p8` num sítio seguro, **fora** do código e com cópia de segurança. Só se pode descarregar uma vez.
5. **Services → Sign in with Apple for Email Communication**: registar o domínio de onde saem os emails (o mesmo da Resend), para os clientes que escondem o email continuarem a receber as confirmações.
6. No Supabase: **Authentication → Sign In / Providers → Apple** → ligar.
   - Client IDs: o **Services ID** do passo 3 **em primeiro lugar**. Depois, separado por vírgula, o App ID da app (para quando a app iOS usar o login nativo).
   - Secret Key: gerada a partir do `.p8`, do Team ID e do Key ID. O painel do Supabase tem uma ferramenta para isto na página do Apple. Posso fazê-lo consigo.

⚠️ A Apple obriga a gerar uma nova "Secret Key" a cada 6 meses, com o mesmo `.p8`. Se esquecer, o login com Apple deixa de funcionar. Pôr um lembrete no calendário.

## 7. Dar o papel de administrador

Depois de a pessoa criar conta no site novo, no **SQL Editor**:
```sql
update public.profiles set role = 'admin' where email = 'email-da-pessoa@exemplo.com';
```
