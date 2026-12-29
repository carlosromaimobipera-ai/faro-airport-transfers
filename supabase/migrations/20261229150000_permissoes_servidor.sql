-- As funções de servidor (Edge Functions) usam a chave de serviço (service_role),
-- que ignora as regras RLS mas precisa de permissão nas tabelas.
-- Os projetos novos do Supabase não a dão automaticamente.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
