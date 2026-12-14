-- 072_app_presence_editeurs.sql
-- Saisie de la rubrique Présence : admin + comptes désignés (ex. m.aitbarhouch@frmt.ma).

create table if not exists public.app_presence_editeurs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_presence_editeurs enable row level security;
drop policy if exists "app_presence_editeurs_select" on public.app_presence_editeurs;
create policy "app_presence_editeurs_select" on public.app_presence_editeurs for select to authenticated
  using (user_id = auth.uid() or public.app_is_admin());

create or replace function public.app_can_edit_presence()
returns boolean language sql stable security definer set search_path = public as $$
  select public.app_is_admin()
    or exists (select 1 from public.app_presence_editeurs e where e.user_id = auth.uid());
$$;
grant execute on function public.app_can_edit_presence() to authenticated;

drop policy if exists "app_presences_write" on public.app_presences;
create policy "app_presences_write" on public.app_presences for all to authenticated
  using (public.app_can_edit_presence()) with check (public.app_can_edit_presence());

-- m.aitbarhouch : consultation (voit les rubriques des responsables) + saisie Présence
insert into public.app_presence_editeurs (user_id)
select id from auth.users where lower(email) = 'm.aitbarhouch@frmt.ma'
on conflict do nothing;
insert into public.app_user_roles (user_id, role)
select id, 'consultation' from auth.users where lower(email) = 'm.aitbarhouch@frmt.ma'
on conflict do nothing;

notify pgrst, 'reload schema';
