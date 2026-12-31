-- Esquema inicial gerado a partir de base44/entities (scripts/gen-schema.mjs). Não editar à mão.
-- Os ids são text para manter os ids originais do Base44 na importação dos CSV.

create extension if not exists pgcrypto;

-- ===== Perfis (substitui a entidade User do Base44) =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'user' check (role in ('admin', 'user')),
  base44_id text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);

create or replace function public.auth_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- Cria o perfil automaticamente quando alguém se regista
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Só um admin pode mudar o papel (role) de alguém
create or replace function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Sem permissão para alterar o papel';
  end if;
  return new;
end $$;

create trigger profiles_protect_role before update on public.profiles
for each row execute function public.protect_profile_role();

create or replace function public.set_updated_date() returns trigger
language plpgsql as $$ begin new.updated_date = now(); return new; end $$;

create trigger profiles_updated_date before update on public.profiles
for each row execute function public.set_updated_date();

alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy profiles_delete on public.profiles for delete to authenticated using (public.is_admin());

-- ===== AlgarveNews =====
create table public.algarve_news (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  title text not null,
  description text,
  type text default 'event' not null,
  category text default 'other',
  location text,
  date_from date,
  date_to date,
  image_url text,
  external_link text,
  priority numeric default 2,
  active boolean default true,
  data_source text default 'google_calendar',
  external_id text,
  lang text
);
comment on column public.algarve_news.title is 'Título do evento/notícia';
comment on column public.algarve_news.description is 'Descrição detalhada';
comment on column public.algarve_news.type is 'Tipo de notícia | Valores: event, promo, weather';
comment on column public.algarve_news.category is 'Categoria | Valores: festival, show, cultural, sports, gastronomy, promo, other';
comment on column public.algarve_news.location is 'Localização (ex: Albufeira, Carvoeiro)';
comment on column public.algarve_news.date_from is 'Data de início';
comment on column public.algarve_news.date_to is 'Data de fim';
comment on column public.algarve_news.image_url is 'URL da imagem';
comment on column public.algarve_news.external_link is 'Link externo para mais informações';
comment on column public.algarve_news.priority is 'Prioridade (1=alta, 2=média, 3=baixa)';
comment on column public.algarve_news.active is 'Visível na homepage';
comment on column public.algarve_news.data_source is 'Fonte dos dados | Valores: google_calendar, manual';
comment on column public.algarve_news.external_id is 'ID externo para evitar duplicados (ex: Google Calendar event ID)';
comment on column public.algarve_news.lang is 'Idioma do conteúdo (vazio = todos os idiomas) | Valores: pt, en, es, fr, de, nl';
create trigger algarve_news_updated_date before update on public.algarve_news for each row execute function public.set_updated_date();
alter table public.algarve_news enable row level security;

-- ===== Booking =====
create table public.booking (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  booking_ref text,
  linked_booking_ref text,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  origin text not null,
  destination text not null,
  origin_coords jsonb,
  destination_coords jsonb,
  trip_type text default 'one_way',
  return_date date,
  return_time text,
  vehicle_type text not null,
  distance_km numeric,
  price numeric,
  extras text[],
  extras_price numeric,
  transfer_date date not null,
  transfer_time text not null,
  flight_number text,
  return_flight_number text,
  passengers numeric,
  luggage numeric,
  notes text,
  admin_notes text,
  status text default 'pending',
  driver_status text,
  payment_status text default 'unpaid',
  driver_id text,
  driver_name text,
  driver_email text,
  google_calendar_event_id text,
  language text default 'pt',
  review_requested boolean default false
);
comment on column public.booking.booking_ref is 'Unique booking reference code';
comment on column public.booking.linked_booking_ref is 'Referência da reserva associada (ida e volta ligadas)';
comment on column public.booking.customer_name is 'Full name of the customer';
comment on column public.booking.customer_email is 'Customer email address';
comment on column public.booking.customer_phone is 'Customer phone number';
comment on column public.booking.origin is 'Pickup location';
comment on column public.booking.destination is 'Drop-off location';
comment on column public.booking.origin_coords is 'Latitude and longitude of origin';
comment on column public.booking.destination_coords is 'Latitude and longitude of destination';
comment on column public.booking.trip_type is 'One-way or round trip | Valores: one_way, round_trip';
comment on column public.booking.return_date is 'Return date (for round trips)';
comment on column public.booking.return_time is 'Return time (for round trips)';
comment on column public.booking.vehicle_type is 'Type of vehicle | Valores: sedan, premium, minivan, minibus';
comment on column public.booking.distance_km is 'Distance in kilometers';
comment on column public.booking.price is 'Total price in euros';
comment on column public.booking.extras is 'Selected extra services (IDs)';
comment on column public.booking.extras_price is 'Total price of extras in euros';
comment on column public.booking.transfer_date is 'Date of transfer';
comment on column public.booking.transfer_time is 'Time of transfer';
comment on column public.booking.flight_number is 'Flight number (optional)';
comment on column public.booking.return_flight_number is 'Return flight number (optional)';
comment on column public.booking.passengers is 'Number of passengers';
comment on column public.booking.luggage is 'Number of luggage pieces';
comment on column public.booking.notes is 'Special requests or notes';
comment on column public.booking.admin_notes is 'Internal notes visible only to admin';
comment on column public.booking.status is 'Booking status | Valores: pending, confirmed, in_progress, completed, cancelled';
comment on column public.booking.driver_status is 'Step-by-step driver execution status | Valores: assigned, on_the_way, on_site, on_board, done';
comment on column public.booking.payment_status is 'Payment status | Valores: unpaid, paid, refunded';
comment on column public.booking.driver_id is 'ID do motorista responsável';
comment on column public.booking.driver_name is 'Nome do motorista (cache)';
comment on column public.booking.driver_email is 'Email do motorista (cache) - usado para RLS';
comment on column public.booking.google_calendar_event_id is 'ID do evento criado no Google Calendar';
comment on column public.booking.language is 'Idioma selecionado na reserva | Valores: pt, en, es, fr, de, nl';
comment on column public.booking.review_requested is 'Se o pedido de avaliação Google já foi enviado automaticamente';
create trigger booking_updated_date before update on public.booking for each row execute function public.set_updated_date();
alter table public.booking enable row level security;

-- ===== Client =====
create table public.client (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  name text not null,
  email text not null,
  phone text,
  total_bookings numeric default 0,
  total_spent numeric default 0,
  last_booking_date date,
  notes text
);
comment on column public.client.name is 'Nome completo do cliente';
comment on column public.client.email is 'Email do cliente';
comment on column public.client.phone is 'Telefone do cliente';
comment on column public.client.total_bookings is 'Total de reservas do cliente';
comment on column public.client.total_spent is 'Total gasto pelo cliente (em euros)';
comment on column public.client.last_booking_date is 'Data da última reserva';
comment on column public.client.notes is 'Notas internas sobre o cliente';
create trigger client_updated_date before update on public.client for each row execute function public.set_updated_date();
alter table public.client enable row level security;

-- ===== ClientReminder =====
create table public.client_reminder (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  booking_id text not null,
  booking_ref text,
  reminder_date text,
  sent_at text,
  description text
);
comment on column public.client_reminder.booking_id is 'ID da reserva';
comment on column public.client_reminder.booking_ref is 'Referência da reserva';
comment on column public.client_reminder.reminder_date is 'Data do lembrete (YYYY-MM-DD)';
comment on column public.client_reminder.sent_at is 'Timestamp ISO do envio';
comment on column public.client_reminder.description is 'Notas adicionais sobre este lembrete';
create trigger client_reminder_updated_date before update on public.client_reminder for each row execute function public.set_updated_date();
alter table public.client_reminder enable row level security;

-- ===== Driver =====
create table public.driver (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  name text not null,
  phone text not null,
  email text,
  vehicle_plate text,
  vehicle_model text,
  vehicle_type text,
  active boolean default true,
  notes text
);
comment on column public.driver.name is 'Nome completo do motorista';
comment on column public.driver.phone is 'Número de telefone';
comment on column public.driver.email is 'Email do motorista';
comment on column public.driver.vehicle_plate is 'Matrícula do veículo';
comment on column public.driver.vehicle_model is 'Modelo do veículo';
comment on column public.driver.vehicle_type is 'Tipo de veículo que conduz | Valores: sedan, minivan, minibus, nenhum';
comment on column public.driver.active is 'Motorista ativo';
comment on column public.driver.notes is 'Notas internas';
create trigger driver_updated_date before update on public.driver for each row execute function public.set_updated_date();
alter table public.driver enable row level security;

-- ===== DriverLocation =====
create table public.driver_location (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  driver_id text not null,
  driver_name text,
  booking_id text,
  booking_ref text,
  lat numeric not null,
  lng numeric not null,
  accuracy numeric,
  speed numeric,
  heading numeric,
  recorded_at text,
  description text
);
comment on column public.driver_location.driver_id is 'ID do motorista';
comment on column public.driver_location.driver_name is 'Nome do motorista (cache)';
comment on column public.driver_location.booking_id is 'ID da reserva ativa associada';
comment on column public.driver_location.booking_ref is 'Referência da reserva';
comment on column public.driver_location.lat is 'Latitude';
comment on column public.driver_location.lng is 'Longitude';
comment on column public.driver_location.accuracy is 'Precisão em metros';
comment on column public.driver_location.speed is 'Velocidade em km/h';
comment on column public.driver_location.heading is 'Direção em graus';
comment on column public.driver_location.recorded_at is 'Timestamp ISO da posição';
comment on column public.driver_location.description is 'Notas adicionais sobre este registo de localização';
create trigger driver_location_updated_date before update on public.driver_location for each row execute function public.set_updated_date();
alter table public.driver_location enable row level security;

-- ===== DriverUnavailability =====
create table public.driver_unavailability (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  driver_id text not null,
  driver_name text,
  date_from date not null,
  date_to date not null,
  reason text,
  description text
);
comment on column public.driver_unavailability.driver_id is 'ID do motorista';
comment on column public.driver_unavailability.driver_name is 'Nome do motorista (cache)';
comment on column public.driver_unavailability.date_from is 'Data de início da indisponibilidade';
comment on column public.driver_unavailability.date_to is 'Data de fim da indisponibilidade';
comment on column public.driver_unavailability.reason is 'Motivo (folga, férias, doença, etc.)';
comment on column public.driver_unavailability.description is 'Descrição adicional sobre a indisponibilidade';
create trigger driver_unavailability_updated_date before update on public.driver_unavailability for each row execute function public.set_updated_date();
alter table public.driver_unavailability enable row level security;

-- ===== EmailSent =====
create table public.email_sent (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  booking_id text not null,
  email_type text not null,
  description text
);
comment on column public.email_sent.booking_id is 'ID da reserva';
comment on column public.email_sent.email_type is 'Tipo de email enviado (ex: feedback_request)';
comment on column public.email_sent.description is 'Notas adicionais sobre este email enviado';
create trigger email_sent_updated_date before update on public.email_sent for each row execute function public.set_updated_date();
alter table public.email_sent enable row level security;

-- ===== PopularPlace =====
create table public.popular_place (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  name text not null,
  category text,
  lat numeric,
  lng numeric,
  search_count numeric default 0,
  last_search text
);
comment on column public.popular_place.name is 'Nome do local de interesse escolhido pelo cliente';
comment on column public.popular_place.category is 'Categoria do local (beach, viewpoint, historic, nature, wine, market)';
comment on column public.popular_place.lat is 'Latitude do local';
comment on column public.popular_place.lng is 'Longitude do local';
comment on column public.popular_place.search_count is 'Quantas vezes os clientes escolheram este local';
comment on column public.popular_place.last_search is 'Data e hora da última escolha (ISO)';
create trigger popular_place_updated_date before update on public.popular_place for each row execute function public.set_updated_date();
alter table public.popular_place enable row level security;

-- ===== PriceConfig =====
create table public.price_config (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  key text not null,
  value numeric not null,
  label text,
  config_type text not null,
  description text
);
comment on column public.price_config.key is 'Identifier: ''vehicle_sedan'', ''vehicle_minivan'', ''vehicle_minibus'', or ''route_originId-destinationId''';
comment on column public.price_config.value is 'Price per km (for vehicles) or distance in km (for routes)';
comment on column public.price_config.label is 'Human-readable label';
comment on column public.price_config.config_type is 'Type of config | Valores: vehicle, route';
comment on column public.price_config.description is 'Descrição adicional sobre a configuração de preço';
create trigger price_config_updated_date before update on public.price_config for each row execute function public.set_updated_date();
alter table public.price_config enable row level security;

-- ===== PriceRule =====
create table public.price_rule (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  name text not null,
  rule_type text not null,
  multiplier numeric not null,
  date_from date,
  date_to date,
  weekdays numeric[],
  vehicle_types text[],
  route_region text default 'all',
  active boolean default true,
  priority numeric default 0,
  description text
);
comment on column public.price_rule.name is 'Nome da regra (ex: Alta Temporada, Fim de Semana)';
comment on column public.price_rule.rule_type is 'Tipo de regra | Valores: season, weekday, vehicle, route_region';
comment on column public.price_rule.multiplier is 'Multiplicador do preço (ex: 1.2 = +20%, 0.9 = -10%)';
comment on column public.price_rule.date_from is 'Data início (para regras de época)';
comment on column public.price_rule.date_to is 'Data fim (para regras de época)';
comment on column public.price_rule.weekdays is 'Dias da semana [0=Dom, 1=Seg ... 6=Sáb] (para regras de dia)';
comment on column public.price_rule.vehicle_types is 'Veículos afetados (sedan, minivan, minibus). Vazio = todos.';
comment on column public.price_rule.route_region is 'Região da rota afetada | Valores: all, algarve_local, lisbon, spain';
comment on column public.price_rule.active is 'Regra ativa';
comment on column public.price_rule.priority is 'Prioridade (maior = aplica depois, pode sobrepor)';
comment on column public.price_rule.description is 'Notas internas sobre esta regra';
create trigger price_rule_updated_date before update on public.price_rule for each row execute function public.set_updated_date();
alter table public.price_rule enable row level security;

-- ===== Review =====
create table public.review (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  booking_id text not null,
  booking_ref text,
  customer_name text,
  customer_email text,
  rating numeric not null,
  comment text,
  route text,
  transfer_date date,
  google_redirect boolean default false,
  description text
);
comment on column public.review.booking_id is 'ID da reserva';
comment on column public.review.booking_ref is 'Referência da reserva';
comment on column public.review.customer_name is 'Nome do cliente';
comment on column public.review.customer_email is 'Email do cliente';
comment on column public.review.rating is 'Classificação de 1 a 5';
comment on column public.review.comment is 'Comentário do cliente';
comment on column public.review.route is 'Rota da viagem (cache)';
comment on column public.review.transfer_date is 'Data da viagem';
comment on column public.review.google_redirect is 'Se o cliente clicou para Google';
comment on column public.review.description is 'Notas adicionais sobre esta avaliação';
create trigger review_updated_date before update on public.review for each row execute function public.set_updated_date();
alter table public.review enable row level security;

-- ===== Route =====
create table public.route (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  origin text not null,
  destination text not null,
  origin_coords jsonb,
  destination_coords jsonb,
  distance_km numeric,
  sedan_price numeric not null,
  minivan_price numeric not null,
  minibus_price numeric not null,
  active boolean default true,
  description text
);
comment on column public.route.origin is 'Origem (ex: Faro Airport)';
comment on column public.route.destination is 'Destino (ex: Albufeira)';
comment on column public.route.origin_coords is 'Coordenadas da origem';
comment on column public.route.destination_coords is 'Coordenadas do destino';
comment on column public.route.distance_km is 'Distância em km';
comment on column public.route.sedan_price is 'Preço fixo para Sedan';
comment on column public.route.minivan_price is 'Preço fixo para Minivan';
comment on column public.route.minibus_price is 'Preço fixo para Minibus';
comment on column public.route.active is 'Rota ativa';
comment on column public.route.description is 'Descrição adicional sobre a rota';
create trigger route_updated_date before update on public.route for each row execute function public.set_updated_date();
alter table public.route enable row level security;

-- ===== RouteDistance =====
create table public.route_distance (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  lookup_key text not null,
  origin_lat numeric not null,
  origin_lng numeric not null,
  destination_lat numeric not null,
  destination_lng numeric not null,
  distance_km numeric not null,
  duration_minutes numeric,
  source text not null
);
comment on column public.route_distance.lookup_key is 'Chave composta: ''oLat,oLng|dLat,dLng'' (coordenadas arredondadas a 3 casas)';
comment on column public.route_distance.origin_lat is 'Latitude da origem (arredondada a 3 casas)';
comment on column public.route_distance.origin_lng is 'Longitude da origem (arredondada a 3 casas)';
comment on column public.route_distance.destination_lat is 'Latitude do destino (arredondada a 3 casas)';
comment on column public.route_distance.destination_lng is 'Longitude do destino (arredondada a 3 casas)';
comment on column public.route_distance.distance_km is 'Distância real por estrada em km';
comment on column public.route_distance.duration_minutes is 'Duração estimada em minutos';
comment on column public.route_distance.source is 'Serviço de roteamento que produziu este valor | Valores: osrm, google';
create trigger route_distance_updated_date before update on public.route_distance for each row execute function public.set_updated_date();
alter table public.route_distance enable row level security;

-- ===== ServiceLog =====
create table public.service_log (
  id text primary key default gen_random_uuid()::text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  created_by_id text default auth.uid()::text,
  created_by text default nullif(public.auth_email(), ''),
  driver_id text not null,
  driver_name text,
  driver_email text,
  vehicle_plate text,
  vehicle_model text,
  service_date date not null,
  start_time text not null,
  end_time text,
  total_minutes numeric,
  status text default 'open' not null,
  notes text
);
comment on column public.service_log.driver_id is 'ID do motorista';
comment on column public.service_log.driver_name is 'Nome do motorista (cache)';
comment on column public.service_log.driver_email is 'Email do motorista (cache)';
comment on column public.service_log.vehicle_plate is 'Matrícula do veículo usado no serviço';
comment on column public.service_log.vehicle_model is 'Modelo do veículo (cache)';
comment on column public.service_log.service_date is 'Data do serviço (YYYY-MM-DD)';
comment on column public.service_log.start_time is 'Timestamp ISO do início do serviço';
comment on column public.service_log.end_time is 'Timestamp ISO do fim do serviço (vazio se em curso)';
comment on column public.service_log.total_minutes is 'Total de minutos de serviço';
comment on column public.service_log.status is 'open = serviço em curso, closed = terminado | Valores: open, closed';
comment on column public.service_log.notes is 'Observações sobre o período de serviço';
create trigger service_log_updated_date before update on public.service_log for each row execute function public.set_updated_date();
alter table public.service_log enable row level security;

-- ===== Funções que dependem das tabelas =====
-- Verdadeiro se o driver_id pertence ao motorista com sessão iniciada (pelo email)
create or replace function public.is_my_driver(p_driver_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.driver where id = p_driver_id and lower(email) = public.auth_email() and public.auth_email() <> '')
$$;

-- ===== Índices =====
create index booking_customer_email_idx on public.booking (lower(customer_email));
create index booking_driver_email_idx on public.booking (lower(driver_email));
create index booking_driver_id_idx on public.booking (driver_id);
create index booking_transfer_date_idx on public.booking (transfer_date);
create index booking_booking_ref_idx on public.booking (booking_ref);
create index driver_email_idx on public.driver (lower(email));
create index driver_location_driver_id_idx on public.driver_location (driver_id, created_date desc);
create index driver_unavailability_driver_id_idx on public.driver_unavailability (driver_id);
create index service_log_driver_id_idx on public.service_log (driver_id);
create index route_distance_lookup_key_idx on public.route_distance (lookup_key);
create index email_sent_booking_id_idx on public.email_sent (booking_id);
create index review_booking_id_idx on public.review (booking_id);

-- ===== Políticas RLS (traduzidas das regras "rls" do Base44) =====
-- AlgarveNews
create policy algarve_news_select on public.algarve_news for select to anon, authenticated using (true);
create policy algarve_news_insert on public.algarve_news for insert to authenticated with check (public.is_admin());
create policy algarve_news_update on public.algarve_news for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy algarve_news_delete on public.algarve_news for delete to authenticated using (public.is_admin());
-- Booking
create policy booking_select on public.booking for select to authenticated using ((lower(customer_email) = public.auth_email()) or (public.is_admin()) or (lower(driver_email) = public.auth_email()));
create policy booking_insert on public.booking for insert to anon, authenticated with check (true);
create policy booking_update on public.booking for update to authenticated using ((public.is_admin()) or (lower(driver_email) = public.auth_email())) with check ((public.is_admin()) or (lower(driver_email) = public.auth_email()));
create policy booking_delete on public.booking for delete to authenticated using (public.is_admin());
-- Client
create policy client_select on public.client for select to authenticated using (public.is_admin());
create policy client_insert on public.client for insert to authenticated with check (public.is_admin());
create policy client_update on public.client for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy client_delete on public.client for delete to authenticated using (public.is_admin());
-- ClientReminder
create policy client_reminder_select on public.client_reminder for select to authenticated using (public.is_admin());
create policy client_reminder_insert on public.client_reminder for insert to authenticated with check (public.is_admin());
create policy client_reminder_update on public.client_reminder for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy client_reminder_delete on public.client_reminder for delete to authenticated using (public.is_admin());
-- Driver
create policy driver_select on public.driver for select to authenticated using ((public.is_admin()) or (lower(email) = public.auth_email()));
create policy driver_insert on public.driver for insert to authenticated with check (public.is_admin());
create policy driver_update on public.driver for update to authenticated using ((public.is_admin()) or (lower(email) = public.auth_email())) with check ((public.is_admin()) or (lower(email) = public.auth_email()));
create policy driver_delete on public.driver for delete to authenticated using (public.is_admin());
-- DriverLocation
create policy driver_location_select on public.driver_location for select to authenticated using ((public.is_admin()) or (public.is_my_driver(driver_id)));
create policy driver_location_insert on public.driver_location for insert to authenticated with check ((public.is_admin()) or (public.is_my_driver(driver_id)));
create policy driver_location_update on public.driver_location for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy driver_location_delete on public.driver_location for delete to authenticated using (public.is_admin());
-- DriverUnavailability
create policy driver_unavailability_select on public.driver_unavailability for select to authenticated using ((public.is_admin()) or (public.is_my_driver(driver_id)));
create policy driver_unavailability_insert on public.driver_unavailability for insert to authenticated with check (public.is_admin());
create policy driver_unavailability_update on public.driver_unavailability for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy driver_unavailability_delete on public.driver_unavailability for delete to authenticated using (public.is_admin());
-- EmailSent
create policy email_sent_select on public.email_sent for select to authenticated using (public.is_admin());
create policy email_sent_insert on public.email_sent for insert to authenticated with check (public.is_admin());
create policy email_sent_update on public.email_sent for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy email_sent_delete on public.email_sent for delete to authenticated using (public.is_admin());
-- PopularPlace
create policy popular_place_select on public.popular_place for select to anon, authenticated using (true);
create policy popular_place_insert on public.popular_place for insert to authenticated with check (public.is_admin());
create policy popular_place_update on public.popular_place for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy popular_place_delete on public.popular_place for delete to authenticated using (public.is_admin());
-- PriceConfig
create policy price_config_select on public.price_config for select to anon, authenticated using (true);
create policy price_config_insert on public.price_config for insert to authenticated with check (public.is_admin());
create policy price_config_update on public.price_config for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy price_config_delete on public.price_config for delete to authenticated using (public.is_admin());
-- PriceRule
create policy price_rule_select on public.price_rule for select to anon, authenticated using (true);
create policy price_rule_insert on public.price_rule for insert to authenticated with check (public.is_admin());
create policy price_rule_update on public.price_rule for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy price_rule_delete on public.price_rule for delete to authenticated using (public.is_admin());
-- Review
create policy review_select on public.review for select to anon, authenticated using (true);
create policy review_insert on public.review for insert to anon, authenticated with check (true);
create policy review_update on public.review for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy review_delete on public.review for delete to authenticated using (public.is_admin());
-- Route
create policy route_select on public.route for select to anon, authenticated using (true);
create policy route_insert on public.route for insert to authenticated with check (public.is_admin());
create policy route_update on public.route for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy route_delete on public.route for delete to authenticated using (public.is_admin());
-- RouteDistance
create policy route_distance_select on public.route_distance for select to anon, authenticated using (true);
create policy route_distance_insert on public.route_distance for insert to authenticated with check (public.is_admin());
create policy route_distance_update on public.route_distance for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy route_distance_delete on public.route_distance for delete to authenticated using (public.is_admin());
-- ServiceLog
create policy service_log_select on public.service_log for select to authenticated using ((created_by_id = auth.uid()::text) or (public.is_admin()));
create policy service_log_insert on public.service_log for insert to authenticated with check (created_by_id = auth.uid()::text);
create policy service_log_update on public.service_log for update to authenticated using ((created_by_id = auth.uid()::text) or (public.is_admin())) with check ((created_by_id = auth.uid()::text) or (public.is_admin()));
create policy service_log_delete on public.service_log for delete to authenticated using (public.is_admin());

