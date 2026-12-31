-- Alterações às reservas em tempo real (notificações no painel admin e na área de cliente).
-- O Realtime respeita as políticas RLS: cada pessoa só recebe as reservas que pode ver.
alter publication supabase_realtime add table public.booking;
