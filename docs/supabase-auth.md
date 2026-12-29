# Configuração do login no painel do Supabase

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
- **Email OTP Length**: `6` (o ecrã de login espera 6 dígitos)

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

## 6. Microsoft, Facebook e Apple

Os botões existem no ecrã de login. Só funcionam depois de configurar cada um em
**Authentication → Sign In / Providers** (Azure, Facebook, Apple), cada um com a sua conta de programador.
Se não forem usados, podem ser escondidos.

## 7. Dar o papel de administrador

Depois de a pessoa criar conta no site novo, no **SQL Editor**:
```sql
update public.profiles set role = 'admin' where email = 'email-da-pessoa@exemplo.com';
```
