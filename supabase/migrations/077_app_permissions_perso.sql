-- 077 — Périmètre « ses données » appliqué au Programme, quel que soit l'ancien rôle du compte.
create or replace function public.app_ma_seance(p_seance uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_seance_joueurs sj where sj.seance_id = p_seance and sj.joueur_id = public.app_my_joueur_id());
$$;
grant execute on function public.app_ma_seance(uuid) to authenticated;

drop policy if exists acl_app_seances_r on public.app_seances;
create policy acl_app_seances_r on public.app_seances as restrictive for select to authenticated
  using (public.app_perm('programme','voir') and (public.app_perim('programme') <> 'perso' or public.app_ma_seance(id)));

drop policy if exists acl_app_seance_joueurs_r on public.app_seance_joueurs;
create policy acl_app_seance_joueurs_r on public.app_seance_joueurs as restrictive for select to authenticated
  using (public.app_perm('programme','voir') and (public.app_perim('programme') <> 'perso' or public.app_ma_seance(seance_id)));

drop policy if exists acl_app_programmes_r on public.app_programmes;
create policy acl_app_programmes_r on public.app_programmes as restrictive for select to authenticated
  using (public.app_perm('programme','voir') and (public.app_perim('programme') <> 'perso' or statut = 'publie'));
