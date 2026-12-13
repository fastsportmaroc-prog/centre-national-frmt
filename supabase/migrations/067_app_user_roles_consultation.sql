-- 067_app_user_roles_consultation.sql
-- CNE Planning : rôle consultation hors profiles.role.
-- NE PAS modifier la contrainte CHECK de profiles.role
-- (admin, entraineur, coach, viewer, direction).
-- Aucun ALTER / DROP / RENAME sur les tables existantes.
-- Ne pas modifier 065 ni 066.

-- ---------------------------------------------------------------------------
-- Table nouvelle
-- ---------------------------------------------------------------------------

create table if not exists public.app_user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('consultation')),
  created_at timestamptz default now()
);

alter table public.app_user_roles enable row level security;

drop policy if exists "app_user_roles_select" on public.app_user_roles;
create policy "app_user_roles_select"
  on public.app_user_roles for select
  to authenticated
  using (user_id = auth.uid() or public.app_is_admin());

drop policy if exists "app_user_roles_insert" on public.app_user_roles;
create policy "app_user_roles_insert"
  on public.app_user_roles for insert
  to authenticated
  with check (public.app_is_admin());

drop policy if exists "app_user_roles_update" on public.app_user_roles;
create policy "app_user_roles_update"
  on public.app_user_roles for update
  to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

drop policy if exists "app_user_roles_delete" on public.app_user_roles;
create policy "app_user_roles_delete"
  on public.app_user_roles for delete
  to authenticated
  using (public.app_is_admin());

grant select, insert, update, delete on public.app_user_roles to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (CREATE OR REPLACE, sans toucher profiles)
-- ---------------------------------------------------------------------------

create or replace function public.app_is_lecteur()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.app_user_roles r
    where r.user_id = auth.uid()
      and r.role = 'consultation'
  );
$$;

create or replace function public.app_current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select 'consultation'
      from public.app_user_roles r
      where r.user_id = auth.uid()
        and r.role = 'consultation'
      limit 1
    ),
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

grant execute on function public.app_is_lecteur() to authenticated;
grant execute on function public.app_current_role() to authenticated;

-- ---------------------------------------------------------------------------
-- Lecture V3 : consultation voit TOUT (brouillons + publiés), sans écriture
-- (policies sans sous-requête croisée programmes <-> séances : évite la récursion RLS)
-- ---------------------------------------------------------------------------

drop policy if exists "app_programmes_select" on public.app_programmes;
create policy "app_programmes_select"
  on public.app_programmes for select
  to authenticated
  using (
    public.app_is_staff()
    or public.app_is_lecteur()
    or statut = 'publie'
  );

drop policy if exists "app_seances_select" on public.app_seances;
create policy "app_seances_select"
  on public.app_seances for select
  to authenticated
  using (
    public.app_is_staff()
    or public.app_is_lecteur()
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

drop policy if exists "app_seance_joueurs_select" on public.app_seance_joueurs;
create policy "app_seance_joueurs_select"
  on public.app_seance_joueurs for select
  to authenticated
  using (
    public.app_is_staff()
    or public.app_is_lecteur()
    or joueur_id = public.app_my_joueur_id()
  );

drop policy if exists "app_notifications_select" on public.app_notifications;
create policy "app_notifications_select"
  on public.app_notifications for select
  to authenticated
  using (user_id = auth.uid() or public.app_is_staff() or public.app_is_lecteur());

-- ---------------------------------------------------------------------------
-- Comptes consultation
-- ---------------------------------------------------------------------------

insert into public.app_user_roles (user_id, role)
select id, 'consultation'
from auth.users
where lower(email) in ('afif.dtn@gmail.com', 'm.laraichi@frmt.ma')
on conflict (user_id) do nothing;

notify pgrst, 'reload schema';
