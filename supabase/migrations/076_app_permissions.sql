-- 076 — Utilisateurs et permissions (rubriques, profils, permissions individuelles, journal)
-- Additif : aucune table existante modifiée. Ajoute des tables app_*, des fonctions et des politiques.

create table if not exists public.app_modules (
  code text primary key,
  parent text references public.app_modules(code) on delete cascade,
  libelle text not null,
  description text,
  emoji text,
  actions text[] not null default '{voir}',
  perimetre boolean not null default false,
  sensible text check (sensible in ('medical','financier')),
  bientot boolean not null default false,
  ordre int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_profils (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  libelle text not null,
  description text,
  role_base text not null check (role_base in ('admin','coach','consultation','joueur')),
  systeme boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_profil_permissions (
  profil_id uuid not null references public.app_profils(id) on delete cascade,
  module text not null references public.app_modules(code) on delete cascade,
  acces boolean not null default false,
  voir boolean not null default false,
  ajouter boolean not null default false,
  modifier boolean not null default false,
  supprimer boolean not null default false,
  exporter boolean not null default false,
  perimetre text not null default 'tout' check (perimetre in ('perso','attribues','categorie','tout')),
  primary key (profil_id, module)
);

create table if not exists public.app_user_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profil_id uuid references public.app_profils(id) on delete set null,
  fonction text,
  categories text[] not null default '{}',
  joueurs uuid[] not null default '{}',
  personnalise boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.app_user_permissions (
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null references public.app_modules(code) on delete cascade,
  acces boolean not null default false,
  voir boolean not null default false,
  ajouter boolean not null default false,
  modifier boolean not null default false,
  supprimer boolean not null default false,
  exporter boolean not null default false,
  perimetre text not null default 'tout' check (perimetre in ('perso','attribues','categorie','tout')),
  primary key (user_id, module)
);

create table if not exists public.app_permission_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  par_email text,
  cible_user_id uuid,
  cible_email text,
  action text not null,
  detail jsonb
);
create index if not exists app_permission_log_at on public.app_permission_log (at desc);

alter table public.app_modules enable row level security;
alter table public.app_profils enable row level security;
alter table public.app_profil_permissions enable row level security;
alter table public.app_user_access enable row level security;
alter table public.app_user_permissions enable row level security;
alter table public.app_permission_log enable row level security;
-- Lecture : rubriques et profils pour les connectés, ses propres droits pour chacun. Écriture : serveur uniquement.
create policy app_modules_select on public.app_modules for select to authenticated using (true);
create policy app_profils_select on public.app_profils for select to authenticated using (true);
create policy app_profil_permissions_select on public.app_profil_permissions for select to authenticated using (true);
create policy app_user_access_select on public.app_user_access for select to authenticated using (user_id = auth.uid());
create policy app_user_permissions_select on public.app_user_permissions for select to authenticated using (user_id = auth.uid());

-- Administrateur principal : toujours tous les droits, non modifiable.
create or replace function public.app_proprietaire() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email::text) = 's.abderrazzaq@frmt.ma');
$$;

-- Droit effectif : refus par défaut ; la rubrique parente doit aussi être accessible.
create or replace function public.app_perm(p_module text, p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then false
    when public.app_proprietaire() then true
    else coalesce((
      select p.acces
        and (m.parent is null or exists (select 1 from public.app_user_permissions pp where pp.user_id = p.user_id and pp.module = m.parent and pp.acces))
        and case p_action
          when 'acces' then true
          when 'voir' then (p.voir or p.ajouter or p.modifier or p.supprimer)
          when 'ajouter' then p.ajouter
          when 'modifier' then p.modifier
          when 'supprimer' then p.supprimer
          when 'exporter' then p.exporter
          else false end
      from public.app_user_permissions p join public.app_modules m on m.code = p.module
      where p.user_id = auth.uid() and p.module = p_module), false)
  end;
$$;

create or replace function public.app_perim(p_module text) returns text
language sql stable security definer set search_path = public as $$
  select case when public.app_proprietaire() then 'tout'
    else (select p.perimetre from public.app_user_permissions p where p.user_id = auth.uid() and p.module = p_module and p.acces) end;
$$;

-- Joueur dans le périmètre de la rubrique (ses données / joueurs attribués / catégories / tout).
create or replace function public.app_joueur_ok(p_module text, p_joueur uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case coalesce(public.app_perim(p_module), '')
    when 'tout' then true
    when 'perso' then p_joueur is not null and p_joueur = public.app_my_joueur_id()
    when 'attribues' then exists (select 1 from public.app_user_access a where a.user_id = auth.uid() and p_joueur = any(a.joueurs))
    when 'categorie' then exists (select 1 from public.app_user_access a join public.joueurs j on j.id = p_joueur
                                  where a.user_id = auth.uid() and j.categorie_age = any(a.categories))
    else false end;
$$;

grant execute on function public.app_proprietaire() to authenticated;
grant execute on function public.app_perm(text, text) to authenticated;
grant execute on function public.app_perim(text) to authenticated;
grant execute on function public.app_joueur_ok(text, uuid) to authenticated;

insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('effectif',null,'Effectif','Joueurs et staff présents au Centre','👥','{voir,ajouter,modifier,supprimer,exporter}',true,null,false,0) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('programme',null,'Programme','Séances d''entraînement de la semaine','📋','{voir,ajouter,modifier,supprimer,exporter}',true,null,false,10) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('terrains',null,'Terrains & Infra','Occupation des terrains et salles','🎾','{voir}',false,null,false,20) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('stages',null,'Stages nationaux','Stages, participants et encadrement','🏆','{voir,ajouter,modifier,supprimer,exporter}',false,null,false,30) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('stages.vue','stages','Vue d''ensemble','Indicateurs et graphiques','📊','{voir}',false,null,false,40) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('stages.liste','stages','Liste et calendrier','Fiches de stage','🗓️','{voir}',false,null,false,50) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('stages.categories','stages','Catégories','Analyse par catégorie','🏷️','{voir}',false,null,false,60) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('stages.clubs','stages','Clubs','Représentation des clubs','🏟️','{voir}',false,null,false,70) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('stages.entraineurs','stages','Entraîneurs','Encadrement des stages','🧑‍🏫','{voir}',false,null,false,80) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('stages.participants','stages','Participants','Parcours des joueurs en stage','🎽','{voir}',false,null,false,90) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('performance',null,'Performance','Suivi quotidien et données WHOOP','⚡','{voir,ajouter,modifier,supprimer,exporter}',true,null,false,100) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('performance.whoop','performance','Connexions WHOOP','Consentements, liaison et synchronisation','⌚','{voir,modifier}',false,null,false,110) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('hebergement',null,'Hébergement','Séjours et nuitées','🛏️','{voir,ajouter,modifier,supprimer,exporter}',false,null,false,120) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('hebergement.factures','hebergement','Factures et règlements','Factures d''hébergement et paiements','🧾','{voir,ajouter,modifier,supprimer,exporter}',false,'financier',false,130) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('restauration',null,'Restauration','Repas et QR repas','🍽️','{voir,ajouter,modifier,supprimer,exporter}',true,null,false,140) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('restauration.scan','restauration','Scan repas','Validation des repas par le traiteur','📷','{voir,ajouter}',false,null,false,150) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('restauration.factures','restauration','Factures restauration','Factures du traiteur','🧾','{voir,ajouter,modifier,supprimer,exporter}',false,'financier',true,160) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('personnes',null,'Fiches joueurs et coachs','Ajout de joueurs et d''entraîneurs','🪪','{voir,ajouter}',false,null,false,170) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('kine',null,'Kinésithérapie','Module kiné','🩺','{voir,ajouter,modifier,supprimer,exporter}',true,'medical',true,180) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('kine.planning','kine','Planning des séances','Séances de kiné','📅','{voir,ajouter,modifier,supprimer,exporter}',true,null,true,190) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('kine.dossiers','kine','Dossiers et suivi individuel','Informations médicales des joueurs','🔒','{voir,ajouter,modifier,supprimer,exporter}',true,'medical',true,200) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('kine.historique','kine','Historique des interventions','Interventions passées','🗂️','{voir,exporter}',true,'medical',true,210) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('prepa',null,'Préparation physique','Module préparateur physique','🏋️','{voir,ajouter,modifier,supprimer,exporter}',true,null,true,220) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('prepa.programme','prepa','Programme physique','Séances physiques','📋','{voir,ajouter,modifier,supprimer,exporter}',true,null,true,230) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();
insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre) values ('prepa.evaluations','prepa','Évaluations physiques','Tests et mesures','📏','{voir,ajouter,modifier,supprimer,exporter}',true,null,true,240) on conflict (code) do update set parent=excluded.parent,libelle=excluded.libelle,description=excluded.description,emoji=excluded.emoji,actions=excluded.actions,perimetre=excluded.perimetre,sensible=excluded.sensible,bientot=excluded.bientot,ordre=excluded.ordre,updated_at=now();

insert into public.app_profils (code,libelle,description,role_base,systeme) values ('administrateur','Administrateur','Accès complet à toutes les rubriques (hors gestion des comptes).','admin',true) on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'effectif',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'programme',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'terrains',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'stages',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'stages.vue',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'stages.liste',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'stages.categories',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'stages.clubs',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'stages.entraineurs',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'stages.participants',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'performance',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'performance.whoop',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'hebergement',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'hebergement.factures',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'restauration',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'restauration.scan',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'restauration.factures',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'personnes',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine.planning',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine.dossiers',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine.historique',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'prepa',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'prepa.programme',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'prepa.evaluations',true,true,true,true,true,true,'tout' from public.app_profils where code='administrateur' on conflict do nothing;
insert into public.app_profils (code,libelle,description,role_base,systeme) values ('direction','Direction','Consultation de l’activité du Centre, sans modification.','consultation',true) on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'effectif',true,true,false,false,false,true,'tout' from public.app_profils where code='direction' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'programme',true,true,false,false,false,true,'tout' from public.app_profils where code='direction' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'terrains',true,true,false,false,false,false,'tout' from public.app_profils where code='direction' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'performance',true,true,false,false,false,true,'tout' from public.app_profils where code='direction' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'hebergement',true,true,false,false,false,true,'tout' from public.app_profils where code='direction' on conflict do nothing;
insert into public.app_profils (code,libelle,description,role_base,systeme) values ('responsable_financier','Responsable financier','Hébergement, restauration, factures et règlements.','consultation',true) on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'hebergement',true,true,true,true,true,true,'tout' from public.app_profils where code='responsable_financier' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'hebergement.factures',true,true,true,true,true,true,'tout' from public.app_profils where code='responsable_financier' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'restauration',true,true,true,true,true,true,'tout' from public.app_profils where code='responsable_financier' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'restauration.factures',true,true,true,true,true,true,'tout' from public.app_profils where code='responsable_financier' on conflict do nothing;
insert into public.app_profils (code,libelle,description,role_base,systeme) values ('coach','Coach','Programme, terrains et performance de ses catégories.','coach',true) on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'programme',true,true,true,true,true,true,'tout' from public.app_profils where code='coach' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'terrains',true,true,false,false,false,false,'tout' from public.app_profils where code='coach' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'performance',true,true,true,true,false,true,'categorie' from public.app_profils where code='coach' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'personnes',true,true,false,false,false,false,'tout' from public.app_profils where code='coach' on conflict do nothing;
insert into public.app_profils (code,libelle,description,role_base,systeme) values ('kinesitherapeute','Kinésithérapeute','Planning et suivi des joueurs pris en charge. Données médicales confidentielles.','coach',true) on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine',true,true,true,true,true,true,'perso' from public.app_profils where code='kinesitherapeute' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine.planning',true,true,true,true,true,false,'perso' from public.app_profils where code='kinesitherapeute' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine.dossiers',true,true,true,true,false,false,'perso' from public.app_profils where code='kinesitherapeute' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'kine.historique',true,true,false,false,false,true,'perso' from public.app_profils where code='kinesitherapeute' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'programme',true,true,false,false,false,false,'tout' from public.app_profils where code='kinesitherapeute' on conflict do nothing;
insert into public.app_profils (code,libelle,description,role_base,systeme) values ('preparateur_physique','Préparateur physique','Programme physique, évaluations et performance des joueurs attribués.','coach',true) on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'prepa',true,true,true,true,true,true,'attribues' from public.app_profils where code='preparateur_physique' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'prepa.programme',true,true,true,true,true,false,'attribues' from public.app_profils where code='preparateur_physique' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'prepa.evaluations',true,true,true,true,true,false,'attribues' from public.app_profils where code='preparateur_physique' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'performance',true,true,true,true,false,false,'attribues' from public.app_profils where code='preparateur_physique' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'programme',true,true,true,true,false,false,'tout' from public.app_profils where code='preparateur_physique' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'terrains',true,true,false,false,false,false,'tout' from public.app_profils where code='preparateur_physique' on conflict do nothing;
insert into public.app_profils (code,libelle,description,role_base,systeme) values ('joueur','Joueur','Uniquement ses propres informations : programme, performances, repas.','joueur',true) on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'programme',true,true,false,false,false,false,'perso' from public.app_profils where code='joueur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'performance',true,true,false,false,false,false,'perso' from public.app_profils where code='joueur' on conflict do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre) select id,'restauration',true,true,false,false,false,false,'perso' from public.app_profils where code='joueur' on conflict do nothing;

-- Comptes existants : aucun droit perdu.
insert into public.app_user_access (user_id, profil_id, fonction, updated_by)
select u.id, pr.id,
  case pr.code when 'administrateur' then 'Administration' when 'direction' then 'Direction' else null end,
  'migration 076'
from auth.users u
join public.app_profils pr on pr.code = case
  when lower(u.email::text) in ('s.abderrazzaq@frmt.ma','m.aitbarhouch@frmt.ma','abdou@frmt.ma') then 'administrateur'
  when exists (select 1 from public.app_user_roles r where r.user_id = u.id and r.role = 'consultation') then 'direction'
  when exists (select 1 from public.profiles p where p.id = u.id and p.role in ('admin','direction')) then 'administrateur'
  when exists (select 1 from public.profiles p where p.id = u.id and p.role in ('coach','entraineur')) then 'coach'
  else 'joueur' end
on conflict (user_id) do nothing;

insert into public.app_user_permissions (user_id, module, acces, voir, ajouter, modifier, supprimer, exporter, perimetre)
select a.user_id, pp.module, pp.acces, pp.voir, pp.ajouter, pp.modifier, pp.supprimer, pp.exporter, pp.perimetre
from public.app_user_access a join public.app_profil_permissions pp on pp.profil_id = a.profil_id
on conflict do nothing;

-- Éditeurs de l'Effectif déjà désignés : conservent la saisie.
update public.app_user_permissions p set ajouter = true, modifier = true, supprimer = true
where p.module = 'effectif' and p.user_id in (select user_id from public.app_presence_editeurs);

insert into public.app_permission_log (par_email, action, detail)
values ('migration 076', 'initialisation', jsonb_build_object('comptes', (select count(*) from public.app_user_access)));

-- Contrôle en base : chaque accès aux données exige la permission de la rubrique (politiques restrictives),
-- et la permission suffit à elle seule (politiques permissives), quel que soit l'ancien rôle.
create policy acl_app_programmes_r on public.app_programmes as restrictive for select to authenticated using (public.app_perm('programme','voir'));
create policy acl_app_programmes_ri on public.app_programmes as restrictive for insert to authenticated with check ((public.app_perm('programme','ajouter') or public.app_perm('programme','modifier')));
create policy acl_app_programmes_ru on public.app_programmes as restrictive for update to authenticated using ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter'))) with check ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')));
create policy acl_app_programmes_rd on public.app_programmes as restrictive for delete to authenticated using (public.app_perm('programme','supprimer'));
create policy acl_app_programmes_pi on public.app_programmes for insert to authenticated with check ((public.app_perm('programme','ajouter') or public.app_perm('programme','modifier')) and public.app_perim('programme') <> 'perso');
create policy acl_app_programmes_pu on public.app_programmes for update to authenticated using ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')) and public.app_perim('programme') <> 'perso') with check ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')));
create policy acl_app_programmes_pd on public.app_programmes for delete to authenticated using (public.app_perm('programme','supprimer') and public.app_perim('programme') <> 'perso');
create policy acl_app_programmes_ps on public.app_programmes for select to authenticated using (public.app_perm('programme','voir') and public.app_perim('programme') <> 'perso');
create policy acl_app_seances_r on public.app_seances as restrictive for select to authenticated using (public.app_perm('programme','voir'));
create policy acl_app_seances_ri on public.app_seances as restrictive for insert to authenticated with check ((public.app_perm('programme','ajouter') or public.app_perm('programme','modifier')));
create policy acl_app_seances_ru on public.app_seances as restrictive for update to authenticated using ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter'))) with check ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')));
create policy acl_app_seances_rd on public.app_seances as restrictive for delete to authenticated using (public.app_perm('programme','supprimer'));
create policy acl_app_seances_pi on public.app_seances for insert to authenticated with check ((public.app_perm('programme','ajouter') or public.app_perm('programme','modifier')) and public.app_perim('programme') <> 'perso');
create policy acl_app_seances_pu on public.app_seances for update to authenticated using ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')) and public.app_perim('programme') <> 'perso') with check ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')));
create policy acl_app_seances_pd on public.app_seances for delete to authenticated using (public.app_perm('programme','supprimer') and public.app_perim('programme') <> 'perso');
create policy acl_app_seances_ps on public.app_seances for select to authenticated using (public.app_perm('programme','voir') and public.app_perim('programme') <> 'perso');
create policy acl_app_seance_joueurs_r on public.app_seance_joueurs as restrictive for select to authenticated using (public.app_perm('programme','voir'));
create policy acl_app_seance_joueurs_ri on public.app_seance_joueurs as restrictive for insert to authenticated with check ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')));
create policy acl_app_seance_joueurs_ru on public.app_seance_joueurs as restrictive for update to authenticated using ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter'))) with check ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')));
create policy acl_app_seance_joueurs_rd on public.app_seance_joueurs as restrictive for delete to authenticated using ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')));
create policy acl_app_seance_joueurs_pw on public.app_seance_joueurs for all to authenticated using ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')) and public.app_perim('programme') <> 'perso') with check ((public.app_perm('programme','modifier') or public.app_perm('programme','ajouter')) and public.app_perim('programme') <> 'perso');
create policy acl_app_seance_joueurs_ps on public.app_seance_joueurs for select to authenticated using (public.app_perm('programme','voir') and public.app_perim('programme') <> 'perso');
create policy acl_app_presences_r on public.app_presences as restrictive for select to authenticated using (public.app_perm('effectif','voir') and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)));
create policy acl_app_presences_ri on public.app_presences as restrictive for insert to authenticated with check ((public.app_perm('effectif','ajouter') or public.app_perm('effectif','modifier')) and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)));
create policy acl_app_presences_ru on public.app_presences as restrictive for update to authenticated using ((public.app_perm('effectif','modifier') or public.app_perm('effectif','ajouter')) and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id))) with check ((public.app_perm('effectif','modifier') or public.app_perm('effectif','ajouter')) and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)));
create policy acl_app_presences_rd on public.app_presences as restrictive for delete to authenticated using (public.app_perm('effectif','supprimer') and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)));
create policy acl_app_presences_pi on public.app_presences for insert to authenticated with check ((public.app_perm('effectif','ajouter') or public.app_perm('effectif','modifier')) and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)) and public.app_perim('effectif') <> 'perso');
create policy acl_app_presences_pu on public.app_presences for update to authenticated using ((public.app_perm('effectif','modifier') or public.app_perm('effectif','ajouter')) and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)) and public.app_perim('effectif') <> 'perso') with check ((public.app_perm('effectif','modifier') or public.app_perm('effectif','ajouter')) and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)));
create policy acl_app_presences_pd on public.app_presences for delete to authenticated using (public.app_perm('effectif','supprimer') and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)) and public.app_perim('effectif') <> 'perso');
create policy acl_app_presences_ps on public.app_presences for select to authenticated using (public.app_perm('effectif','voir') and public.app_perim('effectif') <> 'perso' and (joueur_id is null or public.app_joueur_ok('effectif', joueur_id)));
create policy acl_app_perf_suivi_r on public.app_perf_suivi as restrictive for select to authenticated using (public.app_perm('performance','voir') and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)));
create policy acl_app_perf_suivi_ri on public.app_perf_suivi as restrictive for insert to authenticated with check ((public.app_perm('performance','ajouter') or public.app_perm('performance','modifier')) and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)));
create policy acl_app_perf_suivi_ru on public.app_perf_suivi as restrictive for update to authenticated using ((public.app_perm('performance','modifier') or public.app_perm('performance','ajouter')) and (joueur_id is null or public.app_joueur_ok('performance', joueur_id))) with check ((public.app_perm('performance','modifier') or public.app_perm('performance','ajouter')) and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)));
create policy acl_app_perf_suivi_rd on public.app_perf_suivi as restrictive for delete to authenticated using (public.app_perm('performance','supprimer') and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)));
create policy acl_app_perf_suivi_pi on public.app_perf_suivi for insert to authenticated with check ((public.app_perm('performance','ajouter') or public.app_perm('performance','modifier')) and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)) and public.app_perim('performance') <> 'perso');
create policy acl_app_perf_suivi_pu on public.app_perf_suivi for update to authenticated using ((public.app_perm('performance','modifier') or public.app_perm('performance','ajouter')) and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)) and public.app_perim('performance') <> 'perso') with check ((public.app_perm('performance','modifier') or public.app_perm('performance','ajouter')) and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)));
create policy acl_app_perf_suivi_pd on public.app_perf_suivi for delete to authenticated using (public.app_perm('performance','supprimer') and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)) and public.app_perim('performance') <> 'perso');
create policy acl_app_perf_suivi_ps on public.app_perf_suivi for select to authenticated using (public.app_perm('performance','voir') and public.app_perim('performance') <> 'perso' and (joueur_id is null or public.app_joueur_ok('performance', joueur_id)));
create policy acl_app_heb_sejours_r on public.app_heb_sejours as restrictive for select to authenticated using (public.app_perm('hebergement','voir'));
create policy acl_app_heb_sejours_ri on public.app_heb_sejours as restrictive for insert to authenticated with check ((public.app_perm('hebergement','ajouter') or public.app_perm('hebergement','modifier')));
create policy acl_app_heb_sejours_ru on public.app_heb_sejours as restrictive for update to authenticated using ((public.app_perm('hebergement','modifier') or public.app_perm('hebergement','ajouter'))) with check ((public.app_perm('hebergement','modifier') or public.app_perm('hebergement','ajouter')));
create policy acl_app_heb_sejours_rd on public.app_heb_sejours as restrictive for delete to authenticated using (public.app_perm('hebergement','supprimer'));
create policy acl_app_heb_sejours_pi on public.app_heb_sejours for insert to authenticated with check ((public.app_perm('hebergement','ajouter') or public.app_perm('hebergement','modifier')) and public.app_perim('hebergement') <> 'perso');
create policy acl_app_heb_sejours_pu on public.app_heb_sejours for update to authenticated using ((public.app_perm('hebergement','modifier') or public.app_perm('hebergement','ajouter')) and public.app_perim('hebergement') <> 'perso') with check ((public.app_perm('hebergement','modifier') or public.app_perm('hebergement','ajouter')));
create policy acl_app_heb_sejours_pd on public.app_heb_sejours for delete to authenticated using (public.app_perm('hebergement','supprimer') and public.app_perim('hebergement') <> 'perso');
create policy acl_app_heb_sejours_ps on public.app_heb_sejours for select to authenticated using (public.app_perm('hebergement','voir') and public.app_perim('hebergement') <> 'perso');
create policy acl_app_heb_factures_r on public.app_heb_factures as restrictive for select to authenticated using (public.app_perm('hebergement.factures','voir'));
create policy acl_app_heb_factures_ri on public.app_heb_factures as restrictive for insert to authenticated with check ((public.app_perm('hebergement.factures','ajouter') or public.app_perm('hebergement.factures','modifier')));
create policy acl_app_heb_factures_ru on public.app_heb_factures as restrictive for update to authenticated using ((public.app_perm('hebergement.factures','modifier') or public.app_perm('hebergement.factures','ajouter'))) with check ((public.app_perm('hebergement.factures','modifier') or public.app_perm('hebergement.factures','ajouter')));
create policy acl_app_heb_factures_rd on public.app_heb_factures as restrictive for delete to authenticated using (public.app_perm('hebergement.factures','supprimer'));
create policy acl_app_heb_factures_pi on public.app_heb_factures for insert to authenticated with check ((public.app_perm('hebergement.factures','ajouter') or public.app_perm('hebergement.factures','modifier')) and public.app_perim('hebergement.factures') <> 'perso');
create policy acl_app_heb_factures_pu on public.app_heb_factures for update to authenticated using ((public.app_perm('hebergement.factures','modifier') or public.app_perm('hebergement.factures','ajouter')) and public.app_perim('hebergement.factures') <> 'perso') with check ((public.app_perm('hebergement.factures','modifier') or public.app_perm('hebergement.factures','ajouter')));
create policy acl_app_heb_factures_pd on public.app_heb_factures for delete to authenticated using (public.app_perm('hebergement.factures','supprimer') and public.app_perim('hebergement.factures') <> 'perso');
create policy acl_app_heb_factures_ps on public.app_heb_factures for select to authenticated using (public.app_perm('hebergement.factures','voir') and public.app_perim('hebergement.factures') <> 'perso');
create policy acl_app_stages_r on public.app_stages as restrictive for select to authenticated using (public.app_perm('stages','voir'));
create policy acl_app_stages_ri on public.app_stages as restrictive for insert to authenticated with check ((public.app_perm('stages','ajouter') or public.app_perm('stages','modifier')));
create policy acl_app_stages_ru on public.app_stages as restrictive for update to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter'))) with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stages_rd on public.app_stages as restrictive for delete to authenticated using (public.app_perm('stages','supprimer'));
create policy acl_app_stages_pi on public.app_stages for insert to authenticated with check ((public.app_perm('stages','ajouter') or public.app_perm('stages','modifier')) and public.app_perim('stages') <> 'perso');
create policy acl_app_stages_pu on public.app_stages for update to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')) and public.app_perim('stages') <> 'perso') with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stages_pd on public.app_stages for delete to authenticated using (public.app_perm('stages','supprimer') and public.app_perim('stages') <> 'perso');
create policy acl_app_stages_ps on public.app_stages for select to authenticated using (public.app_perm('stages','voir') and public.app_perim('stages') <> 'perso');
create policy acl_app_stage_participants_r on public.app_stage_participants as restrictive for select to authenticated using (public.app_perm('stages','voir'));
create policy acl_app_stage_participants_ri on public.app_stage_participants as restrictive for insert to authenticated with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stage_participants_ru on public.app_stage_participants as restrictive for update to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter'))) with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stage_participants_rd on public.app_stage_participants as restrictive for delete to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stage_participants_pw on public.app_stage_participants for all to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')) and public.app_perim('stages') <> 'perso') with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')) and public.app_perim('stages') <> 'perso');
create policy acl_app_stage_participants_ps on public.app_stage_participants for select to authenticated using (public.app_perm('stages','voir') and public.app_perim('stages') <> 'perso');
create policy acl_app_stage_staff_r on public.app_stage_staff as restrictive for select to authenticated using (public.app_perm('stages','voir'));
create policy acl_app_stage_staff_ri on public.app_stage_staff as restrictive for insert to authenticated with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stage_staff_ru on public.app_stage_staff as restrictive for update to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter'))) with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stage_staff_rd on public.app_stage_staff as restrictive for delete to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')));
create policy acl_app_stage_staff_pw on public.app_stage_staff for all to authenticated using ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')) and public.app_perim('stages') <> 'perso') with check ((public.app_perm('stages','modifier') or public.app_perm('stages','ajouter')) and public.app_perim('stages') <> 'perso');
create policy acl_app_stage_staff_ps on public.app_stage_staff for select to authenticated using (public.app_perm('stages','voir') and public.app_perim('stages') <> 'perso');
create policy acl_app_perf_jours_r on public.app_perf_jours as restrictive for select to authenticated using (public.app_perm('performance','voir') and public.app_joueur_ok('performance', joueur_id));
create policy acl_app_perf_jours_ps on public.app_perf_jours for select to authenticated using (public.app_perm('performance','voir') and public.app_perim('performance') <> 'perso' and public.app_joueur_ok('performance', joueur_id));
create policy acl_app_perf_activites_r on public.app_perf_activites as restrictive for select to authenticated using (public.app_perm('performance','voir') and public.app_joueur_ok('performance', joueur_id));
create policy acl_app_perf_activites_ps on public.app_perf_activites for select to authenticated using (public.app_perm('performance','voir') and public.app_perim('performance') <> 'perso' and public.app_joueur_ok('performance', joueur_id));
create policy acl_app_perf_connexions_r on public.app_perf_connexions as restrictive for select to authenticated using (public.app_perm('performance','voir') and public.app_joueur_ok('performance', joueur_id));
create policy acl_app_perf_connexions_ps on public.app_perf_connexions for select to authenticated using (public.app_perm('performance','voir') and public.app_perim('performance') <> 'perso' and public.app_joueur_ok('performance', joueur_id));
create policy acl_app_perf_connexions_ri on public.app_perf_connexions as restrictive for insert to authenticated with check (public.app_perm('performance.whoop','modifier'));
create policy acl_app_perf_connexions_ru on public.app_perf_connexions as restrictive for update to authenticated using (public.app_perm('performance.whoop','modifier')) with check (public.app_perm('performance.whoop','modifier'));
create policy acl_app_perf_connexions_rd on public.app_perf_connexions as restrictive for delete to authenticated using (public.app_perm('performance.whoop','modifier'));
create policy acl_app_perf_connexions_pi on public.app_perf_connexions for insert to authenticated with check (public.app_perm('performance.whoop','modifier'));
create policy acl_app_perf_connexions_pu on public.app_perf_connexions for update to authenticated using (public.app_perm('performance.whoop','modifier')) with check (public.app_perm('performance.whoop','modifier'));
create policy acl_app_perf_connexions_pd on public.app_perf_connexions for delete to authenticated using (public.app_perm('performance.whoop','modifier'));
