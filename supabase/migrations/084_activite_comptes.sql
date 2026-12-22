-- 084 · Dernière activité réelle des comptes (auth.users.last_sign_in_at ne bouge qu'à une vraie saisie du mot de passe,
-- pas quand une session persistante est simplement rouverte). Additif : nouvelle table, service role uniquement.
create table if not exists public.app_user_activity (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  last_path text,
  nb_visites bigint not null default 1
);
alter table public.app_user_activity enable row level security;   -- aucune policy : lecture/écriture réservées au service role
revoke all on public.app_user_activity from anon, authenticated;
notify pgrst, 'reload schema';
