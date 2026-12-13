-- 066_app_notifications_lecture.sql
-- CNE Planning Phase 3 : accusé de lecture + suivi coach/admin.
-- Aucun ALTER / DROP / RENAME sur les tables existantes
-- (joueurs, entraineurs, infrastructures, reservations_infrastructure, profiles).
-- Ne pas modifier 065_app_cne_planning_phase1.sql.
--
-- Colonnes ajoutées sur public.app_notifications :
--   lu_at         timestamptz  — horodatage de lecture (null = non lu)
--   envoye_par    uuid         — compte staff qui a envoyé la notification
--   programme_id  uuid         — lien semaine, nécessaire au suivi « Lu X/Y »
--                               sur la semaine publiée (publication = semaine,
--                               pas une séance). Documenté ici car hors
--                               demande stricte, sans toucher les tables métier.
--
-- Policies :
--   app_notifications_select : user_id = auth.uid() OR app_is_staff()
--     (coach/admin voient le suivi de lecture ; avant : app_is_admin() seulement)
--   app_notifications_update : inchangée (user_id = auth.uid())
--     le joueur marque lu / lu_at ; le staff relance via INSERT, pas UPDATE.
--
-- Realtime : replica identity full + table ajoutée à la publication
--   supabase_realtime si elle existe (publication, pas une table métier).

-- ---------------------------------------------------------------------------
-- Colonnes
-- ---------------------------------------------------------------------------

alter table public.app_notifications
  add column if not exists lu_at timestamptz;

alter table public.app_notifications
  add column if not exists envoye_par uuid references auth.users (id) on delete set null;

alter table public.app_notifications
  add column if not exists programme_id uuid references public.app_programmes (id) on delete set null;

comment on column public.app_notifications.lu_at is
  'Horodatage de lecture. Null tant que le joueur n’a pas ouvert / confirmé.';
comment on column public.app_notifications.envoye_par is
  'Compte auth du coach/admin qui a envoyé la notification.';
comment on column public.app_notifications.programme_id is
  'Programme (semaine) lié, pour le suivi de lecture de la semaine publiée.';

-- ---------------------------------------------------------------------------
-- Index
-- ---------------------------------------------------------------------------

create index if not exists app_notifications_user_created_idx
  on public.app_notifications (user_id, created_at desc);

create index if not exists app_notifications_seance_idx
  on public.app_notifications (seance_id, created_at desc)
  where seance_id is not null;

create index if not exists app_notifications_programme_type_idx
  on public.app_notifications (programme_id, type, created_at desc)
  where programme_id is not null;

create index if not exists app_notifications_envoye_par_idx
  on public.app_notifications (envoye_par)
  where envoye_par is not null;

-- ---------------------------------------------------------------------------
-- RLS : le staff (coach/admin) lit le suivi de lecture
-- ---------------------------------------------------------------------------

drop policy if exists "app_notifications_select" on public.app_notifications;
create policy "app_notifications_select"
  on public.app_notifications for select
  to authenticated
  using (user_id = auth.uid() or public.app_is_staff());

-- update / insert : recréées à l’identique de 065 (idempotent)
drop policy if exists "app_notifications_update" on public.app_notifications;
create policy "app_notifications_update"
  on public.app_notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "app_notifications_insert" on public.app_notifications;
create policy "app_notifications_insert"
  on public.app_notifications for insert
  to authenticated
  with check (public.app_is_staff() or public.app_is_admin());

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

grant select, insert, update on public.app_notifications to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter table public.app_notifications replica identity full;

do $migration$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.app_notifications';
    exception
      when duplicate_object then null;
    end;
  end if;
end
$migration$;

notify pgrst, 'reload schema';
