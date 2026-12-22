-- 082 — Rubrique « En compétition » (V3)
-- Additif uniquement : nouvelles tables app_comp_*, rubriques de permissions, politiques RLS.
-- Aucune table existante modifiée, aucune donnée supprimée. Les statuts sont calculés à la lecture
-- (aucune donnée redondante à synchroniser) ; l'Effectif lit directement app_comp_deplacements.

-- ============================================================ Rubriques de permissions
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values
 ('competition',null,'En compétition','Joueurs en déplacement pour une compétition','🌍','{voir,ajouter,modifier,supprimer,exporter}',true,null,false,55),
 ('competition.interne','competition','Observations internes','Notes internes sur les déplacements','🔒','{voir,modifier}',false,null,false,56)
on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,
 emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();

-- ============================================================ Tournois (saisis une seule fois, partagés)
create table if not exists public.app_comp_tournois (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  circuit text not null default 'Autre',            -- ATP, WTA, ITF, Tennis Europe, National, Autre
  categorie_tournoi text,                            -- M15, M25, W35, Challenger, J100, J200…
  ville text,
  pays_code text,                                    -- ISO 3166-1 alpha-2 (drapeau)
  pays_nom text,
  lat numeric(8,4),
  lng numeric(8,4),
  date_debut date not null,
  date_fin date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_comp_tournois_dates check (date_fin >= date_debut)
);
create index if not exists app_comp_tournois_dates_idx on public.app_comp_tournois (date_debut, date_fin);

-- ============================================================ Déplacements (un joueur = une ligne)
create table if not exists public.app_comp_deplacements (
  id uuid primary key default gen_random_uuid(),
  tournoi_id uuid not null references public.app_comp_tournois(id) on delete cascade,
  joueur_id uuid not null references public.joueurs(id),
  coach_id uuid references public.entraineurs(id),
  date_depart date not null,
  date_retour_prevue date not null,
  date_retour_confirmee date,                        -- renseignée par la logistique : seule preuve du retour
  stade text,                                        -- tour atteint
  dernier_resultat text,
  annule boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_comp_depl_dates check (date_retour_prevue >= date_depart),
  constraint app_comp_depl_conf check (date_retour_confirmee is null or date_retour_confirmee >= date_depart)
);
create unique index if not exists app_comp_depl_unique on public.app_comp_deplacements (tournoi_id, joueur_id);
create index if not exists app_comp_depl_joueur_idx on public.app_comp_deplacements (joueur_id, date_depart);

-- ============================================================ Observations internes (table séparée = confidentialité en base)
create table if not exists public.app_comp_notes (
  deplacement_id uuid primary key references public.app_comp_deplacements(id) on delete cascade,
  texte text,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

alter table public.app_comp_tournois enable row level security;
alter table public.app_comp_deplacements enable row level security;
alter table public.app_comp_notes enable row level security;

-- Tournois
drop policy if exists app_comp_tournois_s on public.app_comp_tournois;
create policy app_comp_tournois_s on public.app_comp_tournois for select to authenticated
  using (public.app_perm('competition','voir') or public.app_perm('effectif','voir'));
drop policy if exists app_comp_tournois_i on public.app_comp_tournois;
create policy app_comp_tournois_i on public.app_comp_tournois for insert to authenticated
  with check (public.app_perm('competition','ajouter') and public.app_perim('competition') <> 'perso');
drop policy if exists app_comp_tournois_u on public.app_comp_tournois;
create policy app_comp_tournois_u on public.app_comp_tournois for update to authenticated
  using (public.app_perm('competition','modifier') and public.app_perim('competition') <> 'perso')
  with check (public.app_perm('competition','modifier'));
drop policy if exists app_comp_tournois_d on public.app_comp_tournois;
create policy app_comp_tournois_d on public.app_comp_tournois for delete to authenticated
  using (public.app_perm('competition','supprimer'));

-- Déplacements (périmètre : ses données / joueurs attribués / catégories / tout)
drop policy if exists app_comp_depl_s on public.app_comp_deplacements;
create policy app_comp_depl_s on public.app_comp_deplacements for select to authenticated
  using ((public.app_perm('competition','voir') and public.app_joueur_ok('competition', joueur_id))
      or (public.app_perm('effectif','voir') and public.app_joueur_ok('effectif', joueur_id)));  -- l'Effectif justifie les absences
drop policy if exists app_comp_depl_i on public.app_comp_deplacements;
create policy app_comp_depl_i on public.app_comp_deplacements for insert to authenticated
  with check (public.app_perm('competition','ajouter') and public.app_perim('competition') <> 'perso' and public.app_joueur_ok('competition', joueur_id));
drop policy if exists app_comp_depl_u on public.app_comp_deplacements;
create policy app_comp_depl_u on public.app_comp_deplacements for update to authenticated
  using (public.app_perm('competition','modifier') and public.app_perim('competition') <> 'perso' and public.app_joueur_ok('competition', joueur_id))
  with check (public.app_perm('competition','modifier') and public.app_joueur_ok('competition', joueur_id));
drop policy if exists app_comp_depl_d on public.app_comp_deplacements;
create policy app_comp_depl_d on public.app_comp_deplacements for delete to authenticated
  using (public.app_perm('competition','supprimer') and public.app_perim('competition') <> 'perso' and public.app_joueur_ok('competition', joueur_id));

-- Observations internes : rubrique dédiée
drop policy if exists app_comp_notes_s on public.app_comp_notes;
create policy app_comp_notes_s on public.app_comp_notes for select to authenticated
  using (public.app_perm('competition.interne','voir'));
drop policy if exists app_comp_notes_w on public.app_comp_notes;
create policy app_comp_notes_w on public.app_comp_notes for all to authenticated
  using (public.app_perm('competition.interne','modifier'))
  with check (public.app_perm('competition.interne','modifier'));

grant select, insert, update, delete on public.app_comp_tournois, public.app_comp_deplacements, public.app_comp_notes to authenticated;

notify pgrst, 'reload schema';
