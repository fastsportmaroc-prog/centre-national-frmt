-- Module « Stages nationaux » (admin uniquement). Tables additionnelles + liens nullable
-- vers les séances (Programme) et les séjours (Hébergement) existants : aucune double saisie.

create table if not exists public.app_stages (
  id uuid primary key default gen_random_uuid(),
  intitule text not null,
  categorie text,
  sexe text not null default 'mixte' check (sexe in ('garcons','filles','mixte')),
  type_stage text not null default 'autre' check (type_stage in
    ('detection','perfectionnement','regroupement','preparation_internationale','preparation_physique','tests','selection','formation','autre')),
  date_debut date not null,
  date_fin date not null,
  lieu text default 'CNE – Club de l''Agriculture FOS Agri, Rabat',
  objectif text,
  responsable_id uuid references public.entraineurs (id) on delete set null,
  responsable_libre text,
  statut text not null default 'programme' check (statut in ('programme','realise','annule','reporte')),
  effectif_annonce integer check (effectif_annonce is null or effectif_annonce >= 0),
  hebergement text, restauration text, transport text, materiel text, autres_besoins text,
  source text,
  donnees_estimees boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_stages_dates check (date_fin >= date_debut)
);

create table if not exists public.app_stage_participants (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references public.app_stages (id) on delete cascade,
  joueur_id uuid not null references public.joueurs (id) on delete cascade,
  statut_participation text not null default 'convoque' check (statut_participation in ('convoque','confirme','present','absent')),
  observations text,
  created_at timestamptz not null default now(),
  unique (stage_id, joueur_id)
);

create table if not exists public.app_stage_staff (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references public.app_stages (id) on delete cascade,
  entraineur_id uuid references public.entraineurs (id) on delete cascade,
  nom_libre text,
  role text not null default 'entraineur' check (role in ('entraineur','preparateur_physique','kine','administratif')),
  created_at timestamptz not null default now(),
  constraint app_stage_staff_personne check (entraineur_id is not null or nom_libre is not null)
);
create unique index if not exists app_stage_staff_uniq on public.app_stage_staff (stage_id, coalesce(entraineur_id::text, lower(nom_libre)), role);

alter table public.app_seances add column if not exists stage_id uuid references public.app_stages (id) on delete set null;
alter table public.app_heb_sejours add column if not exists stage_id uuid references public.app_stages (id) on delete set null;
create index if not exists app_seances_stage_idx on public.app_seances (stage_id);
create index if not exists app_heb_sejours_stage_idx on public.app_heb_sejours (stage_id);

alter table public.app_stages enable row level security;
alter table public.app_stage_participants enable row level security;
alter table public.app_stage_staff enable row level security;
do $$ declare t text; begin
  foreach t in array array['app_stages','app_stage_participants','app_stage_staff'] loop
    execute format('drop policy if exists %I on public.%I', t||'_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.app_is_admin()) with check (public.app_is_admin())', t||'_admin', t);
  end loop;
end $$;

-- ===================== Intégration de l'historique =====================
create temp table t_st (code text primary key, intitule text, categorie text, sexe text, type_stage text,
  d0 date, d1 date, objectif text, resp uuid, resp_libre text, effectif int, source text, link_sql text);
insert into t_st values
('m24','Stage national U10','U10','mixte','perfectionnement','2026-05-24','2026-05-24',null,'9e83ce39-2ecb-41ed-a80d-0d915a4ad75b',null,9,'Groupe WhatsApp Stage CNE (confirmation 18/05)', $q$s.date_seance='2026-05-24'$q$),
('j03','Stage national U16 garçons – Préparation Championnat d''Afrique','U16','garcons','preparation_internationale','2026-06-03','2026-06-05','Préparation Championnat d''Afrique (South Africa)','4b957acd-44ee-4c0e-8af8-ba371713bffd',null,null,'Lettre FRMT de réservation', $q$s.note like 'Stage national U16 garçons%'$q$),
('j05a','Stage national U14 – Préparation Championnat du Monde','U14','mixte','preparation_internationale','2026-06-05','2026-06-07','Préparation Championnat du Monde U14','c3dd7026-c40f-45bf-b9c3-84e8bfde56f9',null,null,'Lettre FRMT + groupe WhatsApp', $q$s.note like 'Stage national U14 (garçons et filles) (05/06%'$q$),
('j05b','Stage national U16 filles – Préparation Championnat d''Afrique','U16','filles','preparation_internationale','2026-06-05','2026-06-07','Préparation Championnat d''Afrique (South Africa)',null,null,null,'Lettre FRMT de réservation', $q$s.note like 'Stage national U16 filles%'$q$),
('j13','Stage national 2014 (U12)','U12','mixte','perfectionnement','2026-06-13','2026-06-14',null,'c3dd7026-c40f-45bf-b9c3-84e8bfde56f9',null,12,'Groupe WhatsApp Stage CNE', $q$s.note like 'Stage national 2014%'$q$),
('j14','Stage technique U10 – nés en 2017','U10','mixte','perfectionnement','2026-06-14','2026-06-14',null,'9e83ce39-2ecb-41ed-a80d-0d915a4ad75b',null,null,'Groupe WhatsApp Stage CNE', $q$s.note like 'Stage technique U10%'$q$),
('j20','Stage national filles nées en 2015/2016','U12','filles','perfectionnement','2026-06-20','2026-06-20',null,'c3dd7026-c40f-45bf-b9c3-84e8bfde56f9',null,null,'Liste FRMT + groupe WhatsApp', $q$s.date_seance='2026-06-20'$q$),
('j21a','Stage national U9 – nés en 2018','U9','mixte','perfectionnement','2026-06-21','2026-06-21',null,'9e83ce39-2ecb-41ed-a80d-0d915a4ad75b',null,null,'Liste FRMT + groupe WhatsApp', $q$s.date_seance='2026-06-21' and s.note like 'Stage national U9%'$q$),
('j21b','Stage national garçons nés en 2015/2016','U12','garcons','perfectionnement','2026-06-21','2026-06-21',null,'c3dd7026-c40f-45bf-b9c3-84e8bfde56f9',null,6,'Groupe WhatsApp Stage CNE', $q$s.note like 'Stage national 2015/2016 garçons%'$q$),
('j26','Stage national U14 – Préparation Championnat du Monde','U14','mixte','preparation_internationale','2026-06-26','2026-06-28','Préparation Championnat du Monde U14','c3dd7026-c40f-45bf-b9c3-84e8bfde56f9',null,null,'Lettre FRMT + groupe WhatsApp', $q$s.note like 'Stage national U14 (garçons et filles) (26/06%'$q$),
('o03','Stage national de détection U10 garçons','U10','garcons','detection','2026-10-03','2026-10-03',null,'9e83ce39-2ecb-41ed-a80d-0d915a4ad75b',null,null,'Convocation FRMT + groupe WhatsApp', $q$s.date_seance='2026-10-03'$q$),
('o09','Stage national U14 – Préparation aux Petits As','U14','mixte','preparation_internationale','2026-10-09','2026-10-11','Préparation aux Petits As','c3dd7026-c40f-45bf-b9c3-84e8bfde56f9',null,null,'Convocation FRMT + groupe WhatsApp', $q$s.note like 'Stage national U14 – Préparation aux Petits As%'$q$),
('o10','Stage de détection U9 filles','U9','filles','detection','2026-10-10','2026-10-10',null,null,null,8,'Groupe WhatsApp Stage CNE', $q$s.note like 'Stage de détection U9 filles%'$q$),
('o17','Stage national des joueurs nés en 2015 – Tests et tennis','U12','mixte','tests','2026-10-17','2026-10-17','Tests physiques et tennis','c3dd7026-c40f-45bf-b9c3-84e8bfde56f9',null,null,'Convocation FRMT + groupe WhatsApp', $q$s.date_seance='2026-10-17'$q$),
('o25','Stage national U9','U9','mixte','perfectionnement','2026-10-25','2026-10-25',null,'9e83ce39-2ecb-41ed-a80d-0d915a4ad75b',null,null,'Convocation FRMT + groupe WhatsApp', $q$s.date_seance='2026-10-25'$q$);

insert into public.app_stages (intitule, categorie, sexe, type_stage, date_debut, date_fin, objectif, responsable_id, responsable_libre, statut, effectif_annonce, source, donnees_estimees, notes)
select t.intitule, t.categorie, t.sexe, t.type_stage, t.d0, t.d1, t.objectif, t.resp, t.resp_libre, 'realise', t.effectif, t.source, true,
  'Historique reconstitué le 14/12/2026 : horaires et terrains estimés ; participants = liste de convocation (présence individuelle non confirmée).'
from t_st t
where not exists (select 1 from public.app_stages x where x.date_debut=t.d0 and x.intitule=t.intitule);

-- Liens séances → stage (historique uniquement)
do $$ declare r record; begin
  for r in select t.*, st.id sid from t_st t join public.app_stages st on st.date_debut=t.d0 and st.intitule=t.intitule loop
    execute format('update public.app_seances s set stage_id=%L where s.stage_id is null and s.note like %L and (%s)',
      r.sid, '%reconstitution historique%', r.link_sql);
  end loop;
end $$;

-- Participants = joueurs des séances liées (convoqués)
insert into public.app_stage_participants (stage_id, joueur_id, statut_participation)
select distinct s.stage_id, l.joueur_id, 'convoque'
from public.app_seances s join public.app_seance_joueurs l on l.seance_id=s.id
where s.stage_id is not null
on conflict (stage_id, joueur_id) do nothing;

-- Staff = coachs des séances liées + encadrement cité
insert into public.app_stage_staff (stage_id, entraineur_id, role)
select distinct s.stage_id, c.cid, case when c.cid='c408ce65-4e9e-4ab2-98e1-7d2ba4ff8251' then 'preparateur_physique'
  when c.cid='de1eb3d6-bed3-47ac-bbdb-cbabdf99eb62' then 'preparateur_physique' else 'entraineur' end
from public.app_seances s cross join lateral (values (s.coach_id),(s.coach2_id)) c(cid)
where s.stage_id is not null and c.cid is not null
on conflict do nothing;
insert into public.app_stage_staff (stage_id, nom_libre, role)
select st.id, v.nom, v.role from public.app_stages st join (values
  ('2026-06-05','Stage national U16 filles – Préparation Championnat d''Afrique','Saad ABDERRAZZAQ','administratif'),
  ('2026-06-13','Stage national 2014 (U12)','Alaska','preparateur_physique'),
  ('2026-10-17','Stage national des joueurs nés en 2015 – Tests et tennis','Alaska','preparateur_physique')
) v(d, intitule, nom, role) on st.date_debut=v.d::date and st.intitule=v.intitule
on conflict do nothing;

-- Hébergement existant rattaché (aucune nouvelle nuitée)
update public.app_heb_sejours h set stage_id = st.id from public.app_stages st
where h.stage_id is null and st.date_debut='2026-06-03' and st.intitule like 'Stage national U16 garçons%' and h.reference_lettre ilike '%SOUTH AFRICA GARCONS%';
update public.app_heb_sejours h set stage_id = st.id from public.app_stages st
where h.stage_id is null and st.date_debut='2026-06-05' and st.intitule like 'Stage national U16 filles%' and h.reference_lettre ilike '%SOUTH AFRICA FILLES%';
update public.app_heb_sejours h set stage_id = st.id from public.app_stages st
where h.stage_id is null and st.date_debut='2026-06-05' and st.intitule like 'Stage national U14%' and h.reference_lettre ilike '%CH DU MONDE U14%' and h.date_arrivee='2026-06-05';
update public.app_heb_sejours h set stage_id = st.id from public.app_stages st
where h.stage_id is null and st.date_debut='2026-06-26' and h.reference_lettre ilike '%Prepa Championnat du Monde U14%';
update public.app_heb_sejours h set stage_id = st.id from public.app_stages st
where h.stage_id is null and st.date_debut='2026-10-09' and h.entraineur_id='c3dd7026-c40f-45bf-b9c3-84e8bfde56f9' and h.date_arrivee='2026-10-09' and h.date_depart='2026-10-11';

select (select count(*) from public.app_stages) stages,
  (select count(*) from public.app_seances where stage_id is not null) seances_liees,
  (select count(*) from public.app_seances where note like '%reconstitution historique%' and stage_id is null) seances_non_liees,
  (select count(*) from public.app_stage_participants) participations,
  (select count(*) from public.app_stage_staff) staff,
  (select count(*) from public.app_heb_sejours where stage_id is not null) sejours_lies;
