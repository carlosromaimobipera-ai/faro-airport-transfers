import { createClient } from '@supabase/supabase-js';

// Valores públicos do projeto Supabase (definidos em .env.local; ver .env.example).
// A chave "anon"/publishable é pública por natureza: o acesso real é controlado pelas políticas RLS.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Faltam VITE_SUPABASE_URL e/ou VITE_SUPABASE_ANON_KEY (ver .env.example).');
}

export const supabase = createClient(supabaseUrl || 'http://localhost', supabaseAnonKey || 'missing-key', {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
