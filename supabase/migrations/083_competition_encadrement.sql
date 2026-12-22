-- 083 · En compétition : encadrement multiple (coachs, préparateur, kiné, responsable, autres personnes)
-- Additif uniquement : aucune table existante n'est modifiée. coach_id (082) reste en place, non utilisé par le formulaire.
create table if not exists public.app_comp_encadrement (
  id uuid primary key default gen_random_uuid(),
  deplacement_id uuid not null references public.app_comp_deplacements(id) on delete cascade,
  entraineur_id uuid references public.entraineurs(id),
  nom_libre text,                                   -- personne hors annuaire (kiné extérieur, parent accompagnateur…)
  role text not null default 'Coach',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint app_comp_enc_qui check (entraineur_id is not null or nullif(btrim(nom_libre), '') is not null)
);
create index if not exists app_comp_enc_depl_idx on public.app_comp_encadrement (deplacement_id);
create unique index if not exists app_comp_enc_unique on public.app_comp_encadrement (deplacement_id, entraineur_id) where entraineur_id is not null;

alter table public.app_comp_encadrement enable row level security;

-- Lecture : suit l'accès au déplacement (la RLS de app_comp_deplacements s'applique à la sous-requête)
drop policy if exists app_comp_enc_s on public.app_comp_encadrement;
create policy app_comp_enc_s on public.app_comp_encadrement for select to authenticated
  using (exists (select 1 from public.app_comp_deplacements d where d.id = deplacement_id));
drop policy if exists app_comp_enc_i on public.app_comp_encadrement;
create policy app_comp_enc_i on public.app_comp_encadrement for insert to authenticated
  with check (public.app_perm('competition','ajouter') and public.app_perim('competition') <> 'perso'
    and exists (select 1 from public.app_comp_deplacements d where d.id = deplacement_id));
drop policy if exists app_comp_enc_u on public.app_comp_encadrement;
create policy app_comp_enc_u on public.app_comp_encadrement for update to authenticated
  using (public.app_perm('competition','modifier') and public.app_perim('competition') <> 'perso'
    and exists (select 1 from public.app_comp_deplacements d where d.id = deplacement_id))
  with check (public.app_perm('competition','modifier'));
drop policy if exists app_comp_enc_d on public.app_comp_encadrement;
create policy app_comp_enc_d on public.app_comp_encadrement for delete to authenticated
  using ((public.app_perm('competition','modifier') or public.app_perm('competition','supprimer'))
    and public.app_perim('competition') <> 'perso'
    and exists (select 1 from public.app_comp_deplacements d where d.id = deplacement_id));

grant select, insert, update, delete on public.app_comp_encadrement to authenticated;
notify pgrst, 'reload schema';
