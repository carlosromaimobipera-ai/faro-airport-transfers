-- Reforço de segurança (avisos do Security Advisor do Supabase)

-- search_path fixo nas funções
alter function public.auth_email() set search_path = public;
alter function public.set_updated_date() set search_path = public;

-- Funções de trigger: ninguém as deve chamar pela API
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_profile_role() from public, anon, authenticated;

-- Funções usadas nas políticas: só para utilizadores com sessão iniciada
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_my_driver(text) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_my_driver(text) to authenticated;
