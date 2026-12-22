-- 085 · Espace joueur V1 (étape 1) — additif uniquement.
-- Nouvelles tables app_jr_* ; aucune table existante n'est modifiée ; aucune donnée supprimée.
-- Réversible : drop table app_jr_* / drop function app_jr_* (aucune dépendance entrante).

insert into public.app_modules (code,parent,libelle,description,emoji,actions,perimetre,sensible,bientot,ordre)
values ('espace_joueur',null,'Espace joueur','Espace personnel du joueur : demandes, hébergement, notifications, profil','🎾','{voir,ajouter,modifier}',true,null,false,57)
on conflict (code) do update set libelle=excluded.libelle, description=excluded.description, emoji=excluded.emoji, actions=excluded.actions, perimetre=excluded.perimetre, updated_at=now();

-- ============================================================ Demandes
create table if not exists public.app_jr_demandes (
  id uuid primary key default gen_random_uuid(),
  joueur_id uuid not null references public.joueurs(id),
  type text not null check (type in ('hebergement','prolongation','modification_heb','annulation_heb','billet','modification_deplacement','profil')),
  statut text not null default 'en_attente'
    check (statut in ('en_attente','en_cours','info_requise','validee','confirmee','refusee','annulee')),
  date_arrivee date,
  date_depart date,
  nuitees int generated always as (case when date_arrivee is not null and date_depart is not null and date_depart > date_arrivee then date_depart - date_arrivee end) stored,
  motif text,
  observations text,
  details jsonb not null default '{}'::jsonb,      -- billet (étape 2), profil, séjour concerné…
  sejour_id uuid references public.app_heb_sejours(id) on delete set null,   -- séjour concerné (prolongation / modification / annulation)
  lettre_ligne_id uuid references public.app_log_lettre_lignes(id) on delete set null,  -- alimente les lettres d'hébergement
  commentaire_logistique text,                      -- dernier commentaire du responsable (visible du joueur)
  traite_par uuid,
  traite_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_jr_dem_dates check (date_arrivee is null or date_depart is null or date_depart >= date_arrivee)
);
create index if not exists app_jr_dem_joueur_idx on public.app_jr_demandes (joueur_id, created_at desc);
create index if not exists app_jr_dem_statut_idx on public.app_jr_demandes (statut, type);

create table if not exists public.app_jr_demande_messages (
  id uuid primary key default gen_random_uuid(),
  demande_id uuid not null references public.app_jr_demandes(id) on delete cascade,
  auteur text not null check (auteur in ('joueur','logistique')),
  auteur_id uuid default auth.uid(),
  texte text not null,
  created_at timestamptz not null default now()
);
create index if not exists app_jr_msg_dem_idx on public.app_jr_demande_messages (demande_id, created_at);

create table if not exists public.app_jr_demande_historique (
  id bigint generated always as identity primary key,
  demande_id uuid not null references public.app_jr_demandes(id) on delete cascade,
  ancien_statut text,
  nouveau_statut text,
  par uuid default auth.uid(),
  par_email text,
  detail text,
  at timestamptz not null default now()
);
create index if not exists app_jr_hist_dem_idx on public.app_jr_demande_historique (demande_id, at);

-- Historique automatique (impossible à contourner : déclencheur en base)
create or replace function public.app_jr_demande_trace() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.app_jr_demande_historique (demande_id, ancien_statut, nouveau_statut, par, par_email, detail)
    values (new.id, null, new.statut, auth.uid(), (select email from auth.users where id = auth.uid()), 'Demande créée');
  elsif new.statut is distinct from old.statut or new.commentaire_logistique is distinct from old.commentaire_logistique then
    insert into public.app_jr_demande_historique (demande_id, ancien_statut, nouveau_statut, par, par_email, detail)
    values (new.id, old.statut, new.statut, auth.uid(), (select email from auth.users where id = auth.uid()), new.commentaire_logistique);
  end if;
  return new;
end $$;
drop trigger if exists app_jr_demande_trace_t on public.app_jr_demandes;
create trigger app_jr_demande_trace_t after insert or update on public.app_jr_demandes
  for each row execute function public.app_jr_demande_trace();

-- ============================================================ Chambre et code d'accès (confidentiels)
create table if not exists public.app_jr_acces_heb (
  id uuid primary key default gen_random_uuid(),
  joueur_id uuid not null references public.joueurs(id),
  demande_id uuid references public.app_jr_demandes(id) on delete set null,
  sejour_id uuid references public.app_heb_sejours(id) on delete set null,
  etablissement text,
  chambre text,
  code_acces text,                                  -- code réel de l'établissement, saisi par le responsable : jamais généré
  consignes text,
  date_arrivee date not null,
  date_depart date not null,
  version int not null default 1,                   -- incrémentée à chaque changement de chambre / code (dédoublonnage des notifications)
  updated_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_jr_acces_dates check (date_depart > date_arrivee)
);
create unique index if not exists app_jr_acces_demande_uq on public.app_jr_acces_heb (demande_id) where demande_id is not null;
create unique index if not exists app_jr_acces_sejour_uq on public.app_jr_acces_heb (sejour_id) where sejour_id is not null;
create index if not exists app_jr_acces_joueur_idx on public.app_jr_acces_heb (joueur_id, date_depart);

-- ============================================================ Notifications du joueur (centre unifié, étendu)
create table if not exists public.app_jr_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  titre text not null,
  corps text,                                       -- jamais de chambre ni de code ici (visible sur l'écran verrouillé)
  lien text,
  demande_id uuid references public.app_jr_demandes(id) on delete set null,
  dedupe_key text,
  lu boolean not null default false,
  lu_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists app_jr_notif_dedupe_uq on public.app_jr_notifications (user_id, dedupe_key);  -- NULL multiples autorisés
create index if not exists app_jr_notif_user_idx on public.app_jr_notifications (user_id, lu, created_at desc);

-- ============================================================ RLS
alter table public.app_jr_demandes enable row level security;
alter table public.app_jr_demande_messages enable row level security;
alter table public.app_jr_demande_historique enable row level security;
alter table public.app_jr_acces_heb enable row level security;
alter table public.app_jr_notifications enable row level security;

drop policy if exists app_jr_dem_s on public.app_jr_demandes;
create policy app_jr_dem_s on public.app_jr_demandes for select to authenticated
  using (public.app_proprietaire() or (joueur_id = public.app_my_joueur_id() and public.app_perm('espace_joueur','voir')));
drop policy if exists app_jr_dem_i on public.app_jr_demandes;
create policy app_jr_dem_i on public.app_jr_demandes for insert to authenticated
  with check (public.app_proprietaire()
    or (joueur_id = public.app_my_joueur_id() and statut = 'en_attente' and public.app_perm('espace_joueur','ajouter')
        and sejour_id is null and lettre_ligne_id is null and commentaire_logistique is null and traite_par is null));
drop policy if exists app_jr_dem_u on public.app_jr_demandes;
create policy app_jr_dem_u on public.app_jr_demandes for update to authenticated
  using (public.app_proprietaire()) with check (public.app_proprietaire());

drop policy if exists app_jr_msg_s on public.app_jr_demande_messages;
create policy app_jr_msg_s on public.app_jr_demande_messages for select to authenticated
  using (exists (select 1 from public.app_jr_demandes d where d.id = demande_id));
drop policy if exists app_jr_msg_w on public.app_jr_demande_messages;
create policy app_jr_msg_w on public.app_jr_demande_messages for insert to authenticated
  with check (public.app_proprietaire());

drop policy if exists app_jr_hist_s on public.app_jr_demande_historique;
create policy app_jr_hist_s on public.app_jr_demande_historique for select to authenticated
  using (exists (select 1 from public.app_jr_demandes d where d.id = demande_id));

drop policy if exists app_jr_acces_s on public.app_jr_acces_heb;
create policy app_jr_acces_s on public.app_jr_acces_heb for select to authenticated
  using (public.app_proprietaire()
    or (joueur_id = public.app_my_joueur_id() and public.app_perm('espace_joueur','voir') and current_date <= date_depart));  -- code masqué après la fin du séjour
drop policy if exists app_jr_acces_w on public.app_jr_acces_heb;
create policy app_jr_acces_w on public.app_jr_acces_heb for all to authenticated
  using (public.app_proprietaire()) with check (public.app_proprietaire());

drop policy if exists app_jr_notif_s on public.app_jr_notifications;
create policy app_jr_notif_s on public.app_jr_notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists app_jr_notif_u on public.app_jr_notifications;
create policy app_jr_notif_u on public.app_jr_notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- insertion : service role uniquement (aucune policy d'insert)

-- ============================================================ Fonctions du joueur (contrôlées côté base)
create or replace function public.app_jr_annuler(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.app_jr_demandes
     set statut = 'annulee', updated_at = now()
   where id = p_id and joueur_id = public.app_my_joueur_id()
     and statut in ('en_attente','en_cours','info_requise','validee');
  if not found then raise exception 'DEMANDE_NON_ANNULABLE'; end if;
end $$;

create or replace function public.app_jr_repondre(p_id uuid, p_texte text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(p_texte), '') = '' then raise exception 'MESSAGE_VIDE'; end if;
  if not exists (select 1 from public.app_jr_demandes where id = p_id and joueur_id = public.app_my_joueur_id()
                 and statut in ('info_requise','en_cours','en_attente')) then
    raise exception 'DEMANDE_INTROUVABLE';
  end if;
  insert into public.app_jr_demande_messages (demande_id, auteur, auteur_id, texte) values (p_id, 'joueur', auth.uid(), btrim(p_texte));
  update public.app_jr_demandes set statut = 'en_cours', updated_at = now() where id = p_id and statut = 'info_requise';
end $$;

-- Séjours du joueur connecté, sans aucune donnée financière
create or replace function public.app_jr_mes_sejours()
returns table (sejour_id uuid, date_arrivee date, date_depart date, nuitees int, type_chambre text, reference_lettre text)
language sql stable security definer set search_path = public as $$
  select s.id, s.date_arrivee, s.date_depart, s.nb_nuitees, s.type_chambre, s.reference_lettre
  from public.app_heb_sejours s
  where s.joueur_id = public.app_my_joueur_id() and public.app_perm('espace_joueur','voir')
  order by s.date_arrivee desc;
$$;

grant execute on function public.app_jr_annuler(uuid) to authenticated;
grant execute on function public.app_jr_repondre(uuid, text) to authenticated;
-- Déplacements (compétitions) du joueur connecté : lecture seule, sans note interne
create or replace function public.app_jr_mes_deplacements()
returns table (id uuid, tournoi text, ville text, pays_nom text, date_depart date, date_retour_prevue date, date_debut date, date_fin date, annule boolean)
language sql stable security definer set search_path = public as $$
  select d.id, t.nom, t.ville, t.pays_nom, d.date_depart, d.date_retour_prevue, t.date_debut, t.date_fin, d.annule
  from public.app_comp_deplacements d join public.app_comp_tournois t on t.id = d.tournoi_id
  where d.joueur_id = public.app_my_joueur_id() and public.app_perm('espace_joueur','voir') and d.annule = false
  order by d.date_depart;
$$;

grant execute on function public.app_jr_mes_sejours() to authenticated;
grant execute on function public.app_jr_mes_deplacements() to authenticated;
grant select, insert on public.app_jr_demandes to authenticated;
grant update on public.app_jr_demandes to authenticated;
grant select, insert on public.app_jr_demande_messages to authenticated;
grant select on public.app_jr_demande_historique to authenticated;
grant select, insert, update, delete on public.app_jr_acces_heb to authenticated;
grant select, update on public.app_jr_notifications to authenticated;

-- ============================================================ Profil « Joueur » (à attribuer aux comptes joueurs)
insert into public.app_profils (code, libelle, description, role_base, systeme)
values ('joueur','Joueur','Espace joueur : programme, demandes, hébergement, profil (ses données uniquement).','joueur',true)
on conflict (code) do nothing;
insert into public.app_profil_permissions (profil_id,module,acces,voir,ajouter,modifier,supprimer,exporter,perimetre)
  select id,'espace_joueur',true,true,true,true,false,false,'perso' from public.app_profils where code='joueur' on conflict do nothing;

notify pgrst, 'reload schema';
