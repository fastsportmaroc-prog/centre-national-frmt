-- Notifications push (Web Push) : abonnements des téléphones + récap du programme du lendemain.
-- Tables accessibles uniquement par le serveur (service role) : RLS activée, aucune policy.

create table if not exists public.app_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email text,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  last_error text
);
alter table public.app_push_subscriptions enable row level security;

create table if not exists public.app_push_config (
  id integer primary key default 1 check (id = 1),
  vapid_public text,
  vapid_private_jwk jsonb,
  cron_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  digest_emails text[] not null default '{}',
  digest_heure integer not null default 20 check (digest_heure between 0 and 23),
  last_digest_for date
);
alter table public.app_push_config enable row level security;

insert into public.app_push_config (id, digest_emails)
values (1, array['s.abderrazzaq@frmt.ma'])
on conflict (id) do nothing;

-- Appel horaire : le serveur n'envoie le récap qu'à 20h (heure de Casablanca), une fois par jour.
create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.schedule(
  'app_push_digest_veille',
  '0 * * * *',
  $cron$
  select net.http_post(
    url := 'https://centre-national-frmt.vercel.app/auth/push/digest',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-token', (select cron_token from public.app_push_config where id = 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $cron$
);
