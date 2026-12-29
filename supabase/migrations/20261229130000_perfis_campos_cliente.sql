-- Campos do perfil que a área de cliente escreve (auth.updateMe)
alter table public.profiles
  add column phone text,
  add column account_deleted boolean not null default false;

comment on column public.profiles.phone is 'Telefone do utilizador';
comment on column public.profiles.account_deleted is 'Conta marcada como eliminada pelo próprio utilizador';
