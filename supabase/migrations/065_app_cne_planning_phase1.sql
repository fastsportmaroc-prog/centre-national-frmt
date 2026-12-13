-- 065_app_cne_planning_phase1.sql
-- CNE Planning Phase 1 : nouvelles tables préfixe app_ + RLS.
-- Aucun ALTER / DROP / RENAME sur les tables existantes.
-- Les FK pointent vers des tables déjà en place (lecture / références seulement).

-- ---------------------------------------------------------------------------
-- Helpers (nouvelles fonctions app_* — lecture profiles / joueurs, pas d'ALTER)
-- ---------------------------------------------------------------------------

create or replace function public.app_current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select case
        when public.is_current_user_admin() then 'admin'
        else lower(coalesce(p.role, 'viewer'))
      end
      from public.profiles p
      where p.id = auth.uid()
    ),
    case when public.is_current_user_admin() then 'admin' else 'viewer' end
  );
$$;

create or replace function public.app_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_current_user_admin()
    or public.app_current_role() in ('admin', 'direction');
$$;

create or replace function public.app_is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.app_is_admin()
    or public.app_current_role() in ('coach', 'entraineur');
$$;

create or replace function public.app_my_joueur_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select j.id
  from public.joueurs j
  join auth.users u on u.id = auth.uid()
  where j.email is not null
    and u.email is not null
    and lower(trim(j.email)) = lower(trim(u.email::text))
    and j.deleted_at is null
  limit 1;
$$;

grant execute on function public.app_current_role() to authenticated;
grant execute on function public.app_is_admin() to authenticated;
grant execute on function public.app_is_staff() to authenticated;
grant execute on function public.app_my_joueur_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.app_axes (
  id uuid primary key default gen_random_uuid(),
  cle text not null unique,
  nom text not null,
  emoji text not null,
  couleur text not null,
  lieu_requis boolean not null default false,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_programmes (
  id uuid primary key default gen_random_uuid(),
  date_debut date not null,
  date_fin date not null,
  titre text not null,
  cree_par uuid references auth.users (id) on delete set null,
  statut text not null default 'brouillon'
    check (statut in ('brouillon', 'publie')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_programmes_dates check (date_fin >= date_debut)
);

create table if not exists public.app_seances (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.app_programmes (id) on delete cascade,
  date_seance date not null,
  heure_debut time not null,
  duree_minutes integer not null default 60
    check (duree_minutes > 0 and duree_minutes <= 480),
  axe_id uuid not null references public.app_axes (id),
  axe2_id uuid references public.app_axes (id),
  terrain_id uuid references public.infrastructures (id) on delete set null,
  lieu text,
  coach_id uuid references public.entraineurs (id) on delete set null,
  note text,
  modifiee boolean not null default false,
  annulee boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists app_seances_programme_date_idx
  on public.app_seances (programme_id, date_seance, heure_debut);
create index if not exists app_seances_date_terrain_idx
  on public.app_seances (date_seance, terrain_id);

create table if not exists public.app_seance_joueurs (
  seance_id uuid not null references public.app_seances (id) on delete cascade,
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (seance_id, joueur_id)
);

create index if not exists app_seance_joueurs_joueur_idx
  on public.app_seance_joueurs (joueur_id);

create table if not exists public.app_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null
    check (type in ('publication', 'changement', 'annulation', 'rappel_matin')),
  titre text not null,
  corps text,
  lu boolean not null default false,
  seance_id uuid references public.app_seances (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists app_notifications_user_lu_idx
  on public.app_notifications (user_id, lu, created_at desc);

-- ---------------------------------------------------------------------------
-- Axes par défaut
-- ---------------------------------------------------------------------------

insert into public.app_axes (cle, nom, emoji, couleur, lieu_requis)
values
  ('physique_salle', 'Physique (salle)', '🏋️', '#7c3aed', false),
  ('physique_exterieur', 'Physique extérieur', '🏃', '#ea580c', false),
  ('tennis', 'Tennis', '🎾', '#16a34a', true),
  ('kine', 'Kiné & soins', '💆', '#0284c7', false)
on conflict (cle) do nothing;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.app_axes enable row level security;
alter table public.app_programmes enable row level security;
alter table public.app_seances enable row level security;
alter table public.app_seance_joueurs enable row level security;
alter table public.app_notifications enable row level security;

-- app_axes
drop policy if exists "app_axes_select" on public.app_axes;
drop policy if exists "app_axes_write" on public.app_axes;
create policy "app_axes_select"
  on public.app_axes for select
  to authenticated
  using (true);
create policy "app_axes_write"
  on public.app_axes for all
  to authenticated
  using (public.app_is_staff())
  with check (public.app_is_staff());

-- app_programmes
drop policy if exists "app_programmes_select" on public.app_programmes;
drop policy if exists "app_programmes_write" on public.app_programmes;
create policy "app_programmes_select"
  on public.app_programmes for select
  to authenticated
  using (
    public.app_is_staff()
    or statut = 'publie'
  );
create policy "app_programmes_write"
  on public.app_programmes for all
  to authenticated
  using (public.app_is_staff())
  with check (public.app_is_staff());

-- app_seances
drop policy if exists "app_seances_select" on public.app_seances;
drop policy if exists "app_seances_write" on public.app_seances;
create policy "app_seances_select"
  on public.app_seances for select
  to authenticated
  using (
    public.app_is_staff()
    or (
      exists (
        select 1
        from public.app_programmes p
        where p.id = programme_id
          and p.statut = 'publie'
      )
      and exists (
        select 1
        from public.app_seance_joueurs sj
        where sj.seance_id = app_seances.id
          and sj.joueur_id = public.app_my_joueur_id()
      )
    )
  );
create policy "app_seances_write"
  on public.app_seances for all
  to authenticated
  using (public.app_is_staff())
  with check (public.app_is_staff());

-- app_seance_joueurs
drop policy if exists "app_seance_joueurs_select" on public.app_seance_joueurs;
drop policy if exists "app_seance_joueurs_write" on public.app_seance_joueurs;
create policy "app_seance_joueurs_select"
  on public.app_seance_joueurs for select
  to authenticated
  using (
    public.app_is_staff()
    or joueur_id = public.app_my_joueur_id()
  );
create policy "app_seance_joueurs_write"
  on public.app_seance_joueurs for all
  to authenticated
  using (public.app_is_staff())
  with check (public.app_is_staff());

-- app_notifications
drop policy if exists "app_notifications_select" on public.app_notifications;
drop policy if exists "app_notifications_update" on public.app_notifications;
drop policy if exists "app_notifications_insert" on public.app_notifications;
create policy "app_notifications_select"
  on public.app_notifications for select
  to authenticated
  using (user_id = auth.uid() or public.app_is_admin());
create policy "app_notifications_update"
  on public.app_notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "app_notifications_insert"
  on public.app_notifications for insert
  to authenticated
  with check (public.app_is_staff() or public.app_is_admin());

grant select, insert, update, delete on public.app_axes to authenticated;
grant select, insert, update, delete on public.app_programmes to authenticated;
grant select, insert, update, delete on public.app_seances to authenticated;
grant select, insert, update, delete on public.app_seance_joueurs to authenticated;
grant select, insert, update on public.app_notifications to authenticated;

notify pgrst, 'reload schema';
