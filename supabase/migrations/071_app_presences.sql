-- 071_app_presences.sql
-- Rubrique Présence (V3) : périodes de présence au Centre des coachs, staff et joueurs.
-- Indépendante de l'hébergement. Nouvelle table app_presences uniquement.

create table if not exists public.app_presences (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('joueur', 'staff')),
  joueur_id uuid references public.joueurs (id) on delete cascade,
  entraineur_id uuid references public.entraineurs (id) on delete cascade,
  nom_libre text,
  fonction text,
  date_arrivee date not null,
  date_depart date,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_presences_dates check (date_depart is null or date_depart >= date_arrivee),
  constraint app_presences_personne check (
    joueur_id is not null or entraineur_id is not null or nullif(trim(nom_libre), '') is not null
  )
);
create index if not exists app_presences_dates_idx on public.app_presences (date_arrivee, date_depart);

alter table public.app_presences enable row level security;

drop policy if exists "app_presences_select" on public.app_presences;
create policy "app_presences_select" on public.app_presences for select to authenticated
  using (public.app_is_staff() or public.app_is_lecteur());
drop policy if exists "app_presences_write" on public.app_presences;
create policy "app_presences_write" on public.app_presences for all to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

grant select, insert, update, delete on public.app_presences to authenticated;

notify pgrst, 'reload schema';
