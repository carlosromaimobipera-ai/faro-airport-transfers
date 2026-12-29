-- Permissões das tabelas para a API (o acesso fino é controlado pelas políticas RLS)
grant usage on schema public to anon, authenticated;

-- Utilizadores com sessão iniciada: todas as operações (filtradas pelas políticas)
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Visitantes sem sessão: só o que as regras do Base44 deixavam público
grant select on public.algarve_news, public.popular_place, public.price_config, public.price_rule,
  public.review, public.route, public.route_distance to anon;
grant insert on public.booking, public.review to anon;
