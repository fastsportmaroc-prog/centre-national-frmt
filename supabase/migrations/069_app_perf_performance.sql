-- 069_app_perf_performance.sql
-- Rubrique Performance (V3) : WHOOP + suivi staff. Nouvelles tables app_perf_* uniquement.
-- Aucune table existante modifiée. Les joueurs restent ceux de public.joueurs (pas de doublon).

-- Joueurs inscrits au suivi + état de la connexion WHOOP et du consentement
create table if not exists public.app_perf_connexions (
  joueur_id uuid primary key references public.joueurs (id) on delete cascade,
  statut text not null default 'non_connecte'
    check (statut in ('non_connecte', 'en_attente', 'connecte', 'erreur', 'revoque')),
  whoop_user_id text,
  consentement_at timestamptz,
  consentement_par uuid,
  autorisation_parentale boolean not null default false,
  connecte_at timestamptz,
  derniere_sync timestamptz,
  derniere_erreur text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indicateurs quotidiens (WHOOP ou démo) — 1 ligne par joueur / jour / source
create table if not exists public.app_perf_jours (
  id uuid primary key default gen_random_uuid(),
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  date date not null,
  source text not null default 'whoop' check (source in ('whoop', 'demo')),
  recovery_score integer check (recovery_score between 0 and 100),
  hrv_ms numeric(6,1),
  rhr integer,
  spo2 numeric(5,1),
  skin_temp numeric(5,2),
  sleep_min integer,
  sleep_perf integer,
  sleep_debt_min integer,
  resp_rate numeric(5,2),
  strain numeric(4,1),
  calories integer,
  raw jsonb,
  updated_at timestamptz not null default now(),
  unique (joueur_id, date, source)
);
create index if not exists app_perf_jours_date_idx on public.app_perf_jours (date);

-- Activités WHOOP (workouts)
create table if not exists public.app_perf_activites (
  id uuid primary key default gen_random_uuid(),
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  source text not null default 'whoop' check (source in ('whoop', 'demo')),
  whoop_id text not null,
  debut timestamptz not null,
  fin timestamptz,
  sport text,
  strain numeric(4,1),
  calories integer,
  fc_moy integer,
  fc_max integer,
  updated_at timestamptz not null default now(),
  unique (source, whoop_id)
);
create index if not exists app_perf_activites_joueur_idx on public.app_perf_activites (joueur_id, debut);

-- Saisie manuelle du staff (préparateur physique, entraîneurs)
create table if not exists public.app_perf_suivi (
  id uuid primary key default gen_random_uuid(),
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  date date not null default current_date,
  poids_kg numeric(5,1),
  fatigue smallint check (fatigue between 1 and 10),
  sommeil_ressenti smallint check (sommeil_ressenti between 1 and 10),
  douleurs smallint check (douleurs between 0 and 10),
  douleurs_zone text,
  motivation smallint check (motivation between 1 and 10),
  duree_min integer check (duree_min >= 0),
  rpe smallint check (rpe between 1 and 10),
  charge integer generated always as (coalesce(duree_min, 0) * coalesce(rpe, 0)) stored,
  observations text,
  recommandations text,
  saisi_par uuid,
  created_at timestamptz not null default now()
);
create index if not exists app_perf_suivi_joueur_idx on public.app_perf_suivi (joueur_id, date);

-- Réglages (mode démo, seuils d'alerte). Les identifiants WHOOP restent dans les variables Vercel.
create table if not exists public.app_perf_config (
  id smallint primary key default 1 check (id = 1),
  mode_demo boolean not null default false,
  seuils jsonb not null default '{
    "recup_faible": 34,
    "sommeil_min_h": 6.5,
    "fatigue_haute": 8,
    "hrv_baisse_pct": 20,
    "strain_eleve": 18,
    "acwr_max": 1.5,
    "rhr_hausse_pct": 10,
    "sync_max_h": 48
  }'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.app_perf_config (id) values (1) on conflict (id) do nothing;

-- Jetons OAuth WHOOP (chiffrés côté serveur) et états OAuth : AUCUNE policy => service role uniquement
create table if not exists public.app_perf_tokens (
  joueur_id uuid primary key references public.joueurs (id) on delete cascade,
  access_token_enc text not null,
  refresh_token_enc text,
  expires_at timestamptz not null,
  scope text,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_perf_oauth_states (
  state text primary key,
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  created_by uuid,
  created_at timestamptz not null default now()
);

alter table public.app_perf_connexions enable row level security;
alter table public.app_perf_jours enable row level security;
alter table public.app_perf_activites enable row level security;
alter table public.app_perf_suivi enable row level security;
alter table public.app_perf_config enable row level security;
alter table public.app_perf_tokens enable row level security;
alter table public.app_perf_oauth_states enable row level security;

-- Lecture : staff (admin, coach), consultation, ou le joueur pour ses propres données
drop policy if exists "app_perf_connexions_select" on public.app_perf_connexions;
create policy "app_perf_connexions_select" on public.app_perf_connexions for select to authenticated
  using (public.app_is_staff() or public.app_is_lecteur() or joueur_id = public.app_my_joueur_id());
drop policy if exists "app_perf_connexions_write" on public.app_perf_connexions;
create policy "app_perf_connexions_write" on public.app_perf_connexions for all to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

drop policy if exists "app_perf_jours_select" on public.app_perf_jours;
create policy "app_perf_jours_select" on public.app_perf_jours for select to authenticated
  using (public.app_is_staff() or public.app_is_lecteur() or joueur_id = public.app_my_joueur_id());

drop policy if exists "app_perf_activites_select" on public.app_perf_activites;
create policy "app_perf_activites_select" on public.app_perf_activites for select to authenticated
  using (public.app_is_staff() or public.app_is_lecteur() or joueur_id = public.app_my_joueur_id());

drop policy if exists "app_perf_suivi_select" on public.app_perf_suivi;
create policy "app_perf_suivi_select" on public.app_perf_suivi for select to authenticated
  using (public.app_is_staff() or public.app_is_lecteur() or joueur_id = public.app_my_joueur_id());
drop policy if exists "app_perf_suivi_write" on public.app_perf_suivi;
create policy "app_perf_suivi_write" on public.app_perf_suivi for all to authenticated
  using (public.app_is_staff()) with check (public.app_is_staff());

drop policy if exists "app_perf_config_select" on public.app_perf_config;
create policy "app_perf_config_select" on public.app_perf_config for select to authenticated using (true);
drop policy if exists "app_perf_config_write" on public.app_perf_config;
create policy "app_perf_config_write" on public.app_perf_config for update to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

grant select on public.app_perf_connexions, public.app_perf_jours, public.app_perf_activites,
  public.app_perf_suivi, public.app_perf_config to authenticated;
grant insert, update, delete on public.app_perf_connexions, public.app_perf_suivi to authenticated;
grant update on public.app_perf_config to authenticated;
revoke all on public.app_perf_tokens, public.app_perf_oauth_states from anon, authenticated;

-- Inscrit au suivi les joueurs déjà présents dans les programmes CNE
insert into public.app_perf_connexions (joueur_id)
select distinct sj.joueur_id from public.app_seance_joueurs sj
join public.joueurs j on j.id = sj.joueur_id
on conflict (joueur_id) do nothing;

notify pgrst, 'reload schema';
