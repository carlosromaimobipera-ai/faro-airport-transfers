-- Fase 7: automatismos (substituem os "workflows" do Base44).
-- • Eventos nas reservas → triggers que chamam as Edge Functions (pg_net)
-- • Tarefas periódicas → pg_cron
-- • Cada automatismo tem um interruptor em private.automations (ex.: desligar
--   tudo durante a importação das reservas antigas, para não enviar emails).

create extension if not exists pg_net;
create extension if not exists pg_cron;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------- Segredo interno (gerado aqui, guardado no Vault, ninguém o vê) ----------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'internal_automation_secret') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'internal_automation_secret',
      'Cabeçalho x-internal-secret das chamadas automáticas às Edge Functions'
    );
  end if;
end $$;

create or replace function private.internal_secret()
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'internal_automation_secret' limit 1;
$$;

-- As Edge Functions leem o segredo por aqui (só com a chave de serviço)
create or replace function public.get_internal_automation_secret()
returns text language sql stable security definer set search_path = '' as $$
  select private.internal_secret();
$$;
revoke all on function public.get_internal_automation_secret() from public, anon, authenticated;
grant execute on function public.get_internal_automation_secret() to service_role;

-- ---------- Interruptores ----------
create table if not exists private.automations (
  name text primary key,
  enabled boolean not null default true,
  description text
);

insert into private.automations (name, enabled, description) values
  ('notifyBookingCreated',        true,  'Nova reserva: email de confirmação com voucher ao cliente (+ aviso curto ao admin)'),
  ('notifyAdminNewBooking',       true,  'Nova reserva: email detalhado ao admin'),
  ('notifyDriverAssigned',        true,  'Motorista atribuído: email ao motorista'),
  ('sendReviewRequest',           true,  'Reserva concluída: pedido de avaliação ao cliente'),
  ('syncBookingToCalendar',       false, 'Reserva criada/alterada: Google Calendar (por configurar)'),
  ('sendClientReminder',          true,  'De hora a hora: lembrete ao cliente 24h antes'),
  ('sendDriverReminder',          true,  'A cada 5 min: lembrete ao motorista 1h antes da recolha'),
  ('sendFeedbackRequest',         true,  'De hora a hora: pedido de feedback 24h após a viagem'),
  ('processPendingReviewRequests',true,  'A cada 30 min: pedido de avaliação Google 2h após a viagem'),
  ('syncAlgarveCalendar',         false, 'Diário 07:00 UTC: eventos do Algarve (por configurar)'),
  ('syncAlgarveNews',             false, 'Diário 08:00 UTC: notícias do Algarve por IA (por configurar)')
on conflict (name) do nothing;

create or replace function private.automation_enabled(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from private.automations where name = p_name), false);
$$;

-- ---------- Chamar uma Edge Function (assíncrono, não atrasa a gravação) ----------
create or replace function private.call_function(p_name text, p_body jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.automation_enabled(p_name) then
    return;
  end if;
  perform net.http_post(
    url := 'https://fdquokoptthvigdkrzxj.supabase.co/functions/v1/' || p_name,
    body := p_body,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      -- chave pública do projeto (a mesma que está no site)
      'apikey', 'sb_publishable_7a3n3j_ezsJkSpguYlfuMg_7imE8hYb',
      'x-internal-secret', private.internal_secret()
    ),
    timeout_milliseconds := 60000
  );
end;
$$;

-- ---------- Eventos das reservas (equivalente aos gatilhos de entidade do Base44) ----------
create or replace function private.booking_automations()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ev jsonb := jsonb_build_object('type', lower(tg_op), 'entity_name', 'Booking', 'entity_id', new.id);
begin
  if tg_op = 'INSERT' then
    ev := jsonb_set(ev, '{type}', '"create"');
    perform private.call_function('notifyBookingCreated',  jsonb_build_object('event', ev, 'data', to_jsonb(new)));
    perform private.call_function('notifyAdminNewBooking', jsonb_build_object('event', ev, 'data', to_jsonb(new)));
    perform private.call_function('syncBookingToCalendar', jsonb_build_object('event', ev, 'data', to_jsonb(new)));
  elsif tg_op = 'UPDATE' then
    -- "driver_id mudou e não está vazio"
    if new.driver_id is not null and new.driver_id is distinct from old.driver_id then
      perform private.call_function('notifyDriverAssigned',
        jsonb_build_object('event', ev, 'data', to_jsonb(new), 'old_data', to_jsonb(old)));
    end if;
    -- "status mudou para concluída"
    if new.status = 'completed' and old.status is distinct from 'completed' then
      perform private.call_function('sendReviewRequest', jsonb_build_object('event', ev, 'data', to_jsonb(new)));
    end if;
    perform private.call_function('syncBookingToCalendar',
      jsonb_build_object('event', ev, 'data', to_jsonb(new), 'old_data', to_jsonb(old)));
  end if;
  return null;
end;
$$;

drop trigger if exists booking_automations on public.booking;
create trigger booking_automations
  after insert or update on public.booking
  for each row execute function private.booking_automations();

-- ---------- Tarefas periódicas (UTC, como no Base44) ----------
do $$
declare j record;
begin
  for j in select * from (values
    ('sendClientReminder',           '0 * * * *'),
    ('sendDriverReminder',           '*/5 * * * *'),
    ('sendFeedbackRequest',          '7 * * * *'),
    ('processPendingReviewRequests', '*/30 * * * *'),
    ('syncAlgarveCalendar',          '0 7 * * *'),
    ('syncAlgarveNews',              '0 8 * * *')
  ) as t(name, schedule)
  loop
    perform cron.schedule('auto_' || j.name, j.schedule,
      format('select private.call_function(%L)', j.name));
  end loop;
end $$;
