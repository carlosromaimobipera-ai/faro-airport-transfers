// Camada de autenticação com a mesma "forma" que base44.auth, mas sobre o Supabase Auth.
// Os componentes passam a chamar auth.me(), auth.logout(), etc., sem reescrever a lógica.
import { supabase } from '@/api/supabaseClient';

// Campos do utilizador guardados na tabela profiles (o resto vai para user_metadata)
const PROFILE_FIELDS = ['full_name', 'phone', 'account_deleted'];

// Provedores com nomes diferentes no Supabase
const PROVIDERS = { microsoft: 'azure' };
// A Microsoft só devolve o email do cliente se for pedido
const PROVIDER_SCOPES = { azure: 'email' };

const origin = () => window.location.origin;

// Converte um URL completo ou caminho num caminho local seguro (evita redirecionamentos para fora)
function toLocalPath(target, fallback = '/') {
  if (!target) return fallback;
  try {
    const url = new URL(target, origin());
    if (url.origin !== origin()) return fallback;
    const path = url.pathname + url.search + url.hash;
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return fallback;
    return path;
  } catch {
    return fallback;
  }
}

// Erros do Supabase com mensagens que o resto da app já reconhece
function authError(error) {
  const err = new Error(error?.message || 'Authentication error');
  err.status = error?.status;
  err.code = error?.code;
  if (error?.code === 'email_not_confirmed' || /email not confirmed/i.test(error?.message || '')) {
    err.message = 'Email not verified';
  } else if (error?.code === 'invalid_credentials') {
    err.message = 'Invalid email or password';
  }
  return err;
}

async function currentUser() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user || null;
}

export const auth = {
  // Utilizador atual no formato do Base44: { id, email, full_name, role, created_date, ... }.
  // Lança erro 401 se não houver sessão (como o SDK do Base44).
  async me() {
    const user = await currentUser();
    if (!user) {
      const err = new Error('Not authenticated');
      err.status = 401;
      throw err;
    }
    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    return {
      ...(user.user_metadata || {}),
      ...(profile || {}),
      id: user.id,
      email: user.email,
      role: profile?.role || 'user',
      full_name: profile?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || '',
      created_date: profile?.created_date || user.created_at,
    };
  },

  async isAuthenticated() {
    return !!(await currentUser());
  },

  async loginViaEmailPassword(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw authError(error);
    return { access_token: data.session?.access_token, user: data.user };
  },

  // Cria a conta; o Supabase envia o email com o código de 6 dígitos para confirmar
  async register({ email, password, full_name }) {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${origin()}/`,
        data: full_name ? { full_name } : undefined,
      },
    });
    if (error) throw authError(error);
    return data;
  },

  // Confirma o email com o código de 6 dígitos e inicia sessão
  async verifyOtp({ email, otpCode }) {
    const token = String(otpCode || '').trim();
    let { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'signup' });
    if (error) {
      // O mesmo código também pode ser um código de login por email
      const retry = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'email' });
      if (!retry.error) ({ data, error } = retry);
    }
    if (error) throw authError(error);
    return { access_token: data.session?.access_token, user: data.user };
  },

  async resendOtp(email) {
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: `${origin()}/` } });
    if (error) throw authError(error);
  },

  // Envia o email de recuperação. O modelo de email do Supabase aponta para
  // /reset-password?token={{ .TokenHash }} (ver docs/supabase-auth.md)
  async resetPasswordRequest(email) {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${origin()}/reset-password` });
    if (error) throw authError(error);
  },

  async resetPassword({ resetToken, newPassword }) {
    const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: resetToken, type: 'recovery' });
    if (verifyError) throw authError(verifyError);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw authError(error);
    // Como no Base44: depois de mudar a palavra-passe, a pessoa volta a fazer login
    await supabase.auth.signOut();
  },

  async updateMe(data = {}) {
    const user = await currentUser();
    if (!user) throw authError({ message: 'Not authenticated', status: 401 });
    const profileData = {};
    const metadata = {};
    for (const [key, value] of Object.entries(data)) {
      if (PROFILE_FIELDS.includes(key)) profileData[key] = value;
      else if (key !== 'role' && key !== 'email' && key !== 'id') metadata[key] = value;
    }
    if (Object.keys(profileData).length) {
      const { error } = await supabase.from('profiles').update(profileData).eq('id', user.id);
      if (error) throw authError(error);
    }
    if (Object.keys(metadata).length) {
      const { error } = await supabase.auth.updateUser({ data: metadata });
      if (error) throw authError(error);
    }
    return auth.me();
  },

  async logout(redirectUrl) {
    await supabase.auth.signOut().catch(() => {});
    if (redirectUrl) window.location.href = toLocalPath(redirectUrl);
  },

  redirectToLogin(returnUrl) {
    const returnTo = toLocalPath(returnUrl || window.location.href);
    window.location.href = returnTo === '/' ? '/login' : `/login?returnTo=${encodeURIComponent(returnTo)}`;
  },

  // provider: 'google' | 'microsoft' | 'facebook' | 'apple'
  async loginWithProvider(provider, returnTo = '/') {
    const name = PROVIDERS[provider] || provider;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: name,
      options: { redirectTo: `${origin()}${toLocalPath(returnTo)}`, scopes: PROVIDER_SCOPES[name] },
    });
    if (error) throw authError(error);
  },

  // Com o Supabase a sessão é gerida pelo próprio cliente; mantido para compatibilidade
  setToken() {},
};

export default auth;
