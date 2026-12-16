-- 079 — Espace Logistique (réservé au propriétaire s.abderrazzaq)
-- Additif uniquement : nouvelles tables app_log_*, colonnes nullables sur app_presences / app_heb_sejours,
-- fonctions de synchronisation. Aucune table existante n'est modifiée dans sa structure d'origine,
-- aucune donnée historique n'est supprimée.

-- ============================================================ Établissements
create table if not exists public.app_log_etablissements (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  ville text,
  adresse text,
  destinataire text,              -- ligne destinataire de la lettre (ex. « CLUB DE L'AGRICULTURE »)
  email text,
  telephone text,
  contact text,
  tarif_defaut numeric(10,2) not null default 500,
  types_chambre text[] not null default '{individuelle,double}',
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================ Lettres d'hébergement
create table if not exists public.app_log_lettres (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,             -- HEB-AAAA-MM-n
  etablissement_id uuid references public.app_log_etablissements(id),
  date_lettre date not null default current_date,
  objet text,
  statut text not null default 'brouillon'
    check (statut in ('brouillon','validee','envoyee','confirmee','annulee')),
  afficher_tarifs boolean not null default false,  -- infos financières sur la lettre officielle
  observations text,                                -- observations imprimées sur la lettre
  notes_internes text,                              -- jamais imprimées
  email_destinataire text,
  envoyee_le timestamptz,
  validee_le timestamptz,
  importee boolean not null default false,          -- reconstituée depuis l'historique Hébergement
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_log_lettre_lignes (
  id uuid primary key default gen_random_uuid(),
  lettre_id uuid not null references public.app_log_lettres(id) on delete cascade,
  ordre int not null default 0,
  beneficiaire_type text not null check (beneficiaire_type in ('joueur','staff')),
  joueur_id uuid references public.joueurs(id),
  entraineur_id uuid references public.entraineurs(id),
  nom_libre text,
  qualite text,                                     -- Joueur, Coach, Kiné, Préparateur physique…
  date_arrivee date not null,
  date_depart date not null,
  type_chambre text not null default 'individuelle' check (type_chambre in ('individuelle','double')),
  prix_nuit numeric(10,2) not null default 500,
  observations text,
  statut text not null default 'active' check (statut in ('active','annulee')),
  sejour_id uuid references public.app_heb_sejours(id) on delete set null,
  sejour_importe boolean not null default false,    -- séjour préexistant : jamais supprimé par la synchro
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_log_ligne_dates check (date_depart > date_arrivee),
  constraint app_log_ligne_personne check (joueur_id is not null or entraineur_id is not null or coalesce(trim(nom_libre),'') <> '')
);
create index if not exists app_log_lignes_lettre on public.app_log_lettre_lignes(lettre_id);

-- ============================================================ Billets d'avion (préparé, messagerie non connectée)
create table if not exists public.app_log_billets (
  id uuid primary key default gen_random_uuid(),
  beneficiaire_type text not null default 'staff' check (beneficiaire_type in ('joueur','staff')),
  joueur_id uuid references public.joueurs(id),
  entraineur_id uuid references public.entraineurs(id),
  nom_libre text,
  nom_passager text,                     -- nom tel que lu sur le billet
  sens text not null default 'aller' check (sens in ('aller','retour','autre')),
  date_vol date,
  heure_depart time,
  heure_arrivee time,
  numero_vol text,
  compagnie text,
  origine text,
  destination text,
  pnr text,
  source text not null default 'manuel' check (source in ('manuel','email','import')),
  email_sujet text,
  email_recu_le timestamptz,
  extrait jsonb,                          -- données brutes extraites, pour contrôle
  statut text not null default 'a_valider' check (statut in ('a_valider','valide','rejete')),
  utiliser_pour_presence boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================ Paramètres (connexion messagerie : préparée, inactive)
create table if not exists public.app_log_parametres (
  cle text primary key,
  valeur jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ============================================================ Journal
create table if not exists public.app_log_journal (
  id bigint generated always as identity primary key,
  lettre_id uuid references public.app_log_lettres(id) on delete set null,
  action text not null,
  detail jsonb,
  auteur uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- ============================================================ Liens additifs sur tables app_* existantes
alter table public.app_presences add column if not exists source text not null default 'manuel';
alter table public.app_presences add column if not exists lettre_ligne_id uuid references public.app_log_lettre_lignes(id) on delete set null;
alter table public.app_presences add column if not exists billet_id uuid references public.app_log_billets(id) on delete set null;
create unique index if not exists app_presences_lettre_ligne_uniq on public.app_presences(lettre_ligne_id) where lettre_ligne_id is not null;
create unique index if not exists app_presences_billet_uniq on public.app_presences(billet_id) where billet_id is not null;

alter table public.app_heb_sejours add column if not exists lettre_ligne_id uuid references public.app_log_lettre_lignes(id) on delete set null;

-- ============================================================ RLS : propriétaire uniquement
do $$
declare t text;
begin
  foreach t in array array['app_log_etablissements','app_log_lettres','app_log_lettre_lignes','app_log_billets','app_log_parametres','app_log_journal']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_proprietaire', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.app_proprietaire()) with check (public.app_proprietaire())', t || '_proprietaire', t);
  end loop;
end $$;

-- ============================================================ Référence suivante HEB-AAAA-MM-n
create or replace function public.app_log_prochaine_reference(p_date date default current_date)
returns text language plpgsql security invoker set search_path = public as $$
declare prefix text := 'HEB-' || to_char(p_date, 'YYYY-MM') || '-'; n int;
begin
  if not public.app_proprietaire() then raise exception 'ACCES_REFUSE'; end if;
  select coalesce(max(nullif(regexp_replace(reference, '^' || prefix, ''), '')::int), 0) + 1 into n
  from public.app_log_lettres where reference ~ ('^' || prefix || '[0-9]+$');
  -- tient compte des références déjà utilisées dans l'Hébergement
  select greatest(n, coalesce(max(nullif(regexp_replace(reference_lettre, '^' || prefix, ''), '')::int), 0) + 1) into n
  from public.app_heb_sejours where reference_lettre ~ ('^' || prefix || '[0-9]+$');
  return prefix || n;
end $$;

-- ============================================================ Synchronisation lettre → Hébergement + Effectif
-- Brouillon : n'alimente rien. Validée / envoyée / confirmée : séjours + présences prévisionnelles.
-- Annulée (lettre ou ligne) : retire les présences ; retire le séjour créé par la lettre s'il n'est ni
-- facturé ni importé de l'historique (sinon il est conservé et annoté).
create or replace function public.app_log_lettre_sync(p_lettre uuid)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  l record; g record; actif boolean; v_sejour uuid; n_sej int := 0; n_pres int := 0; n_ret int := 0;
  v_nuits int; v_part numeric;
begin
  if not public.app_proprietaire() then raise exception 'ACCES_REFUSE'; end if;
  select * into l from public.app_log_lettres where id = p_lettre for update;
  if not found then raise exception 'LETTRE_INTROUVABLE'; end if;

  for g in select * from public.app_log_lettre_lignes where lettre_id = p_lettre order by ordre loop
    actif := l.statut in ('validee','envoyee','confirmee') and g.statut = 'active';
    if actif then
      v_nuits := (g.date_depart - g.date_arrivee);
      v_part := case when g.type_chambre = 'double' then 0.5 else 1 end;
      if g.sejour_id is not null and exists (select 1 from public.app_heb_sejours where id = g.sejour_id) then
        update public.app_heb_sejours set
          beneficiaire_type = g.beneficiaire_type, joueur_id = g.joueur_id, entraineur_id = g.entraineur_id,
          nom_libre = case when g.joueur_id is null and g.entraineur_id is null then g.nom_libre else null end,
          date_arrivee = g.date_arrivee, date_depart = g.date_depart, type_chambre = g.type_chambre,
          prix_nuit = g.prix_nuit, part_chambre = v_part, nb_nuitees = v_nuits,
          montant = round(v_nuits * g.prix_nuit * v_part, 2), reference_lettre = l.reference,
          lettre_ligne_id = g.id, updated_at = now()
        where id = g.sejour_id
          -- un séjour identique n'est pas réécrit (montants historiques préservés)
          and (beneficiaire_type, joueur_id, entraineur_id, date_arrivee, date_depart, type_chambre, prix_nuit, reference_lettre)
              is distinct from (g.beneficiaire_type, g.joueur_id, g.entraineur_id, g.date_arrivee, g.date_depart, g.type_chambre, g.prix_nuit, l.reference);
        v_sejour := g.sejour_id;
      else
        insert into public.app_heb_sejours (beneficiaire_type, joueur_id, entraineur_id, nom_libre, date_arrivee, date_depart,
          type_chambre, prix_nuit, part_chambre, nb_nuitees, montant, reference_lettre, notes, lettre_ligne_id)
        values (g.beneficiaire_type, g.joueur_id, g.entraineur_id,
          case when g.joueur_id is null and g.entraineur_id is null then g.nom_libre else null end,
          g.date_arrivee, g.date_depart, g.type_chambre, g.prix_nuit, v_part, v_nuits,
          round(v_nuits * g.prix_nuit * v_part, 2), l.reference, g.observations, g.id)
        returning id into v_sejour;
        update public.app_log_lettre_lignes set sejour_id = v_sejour where id = g.id;
      end if;
      n_sej := n_sej + 1;

      -- présence prévisionnelle : du jour d'arrivée au dernier jour (départ le matin = présent ce jour-là)
      insert into public.app_presences (type, joueur_id, entraineur_id, nom_libre, fonction, date_arrivee, date_depart, note, source, lettre_ligne_id)
      values (g.beneficiaire_type, g.joueur_id, g.entraineur_id,
        case when g.joueur_id is null and g.entraineur_id is null then g.nom_libre else null end,
        case when g.beneficiaire_type = 'staff' then coalesce(g.qualite, 'Staff') else null end,
        g.date_arrivee, g.date_depart, 'Lettre ' || l.reference, 'lettre', g.id)
      on conflict (lettre_ligne_id) where lettre_ligne_id is not null do update set
        type = excluded.type, joueur_id = excluded.joueur_id, entraineur_id = excluded.entraineur_id,
        nom_libre = excluded.nom_libre, fonction = excluded.fonction,
        date_arrivee = excluded.date_arrivee, date_depart = excluded.date_depart, note = excluded.note, updated_at = now();
      n_pres := n_pres + 1;
    else
      delete from public.app_presences where lettre_ligne_id = g.id;
      if g.sejour_id is not null then
        if g.sejour_importe or exists (select 1 from public.app_heb_sejours where id = g.sejour_id and facture_id is not null) then
          update public.app_heb_sejours
             set notes = trim(both ' ' from coalesce(notes, '') || ' [Annulé dans la lettre ' || l.reference || ']'), updated_at = now()
           where id = g.sejour_id and coalesce(notes, '') not like '%[Annulé dans la lettre ' || l.reference || ']%'
             and (l.statut = 'annulee' or g.statut = 'annulee');
        else
          delete from public.app_heb_sejours where id = g.sejour_id;
          update public.app_log_lettre_lignes set sejour_id = null where id = g.id;
          n_ret := n_ret + 1;
        end if;
      end if;
    end if;
  end loop;

  insert into public.app_log_journal (lettre_id, action, detail)
  values (p_lettre, 'synchro', jsonb_build_object('statut', l.statut, 'sejours', n_sej, 'presences', n_pres, 'retires', n_ret));
  return jsonb_build_object('sejours', n_sej, 'presences', n_pres, 'retires', n_ret);
end $$;

grant execute on function public.app_log_prochaine_reference(date) to authenticated;
grant execute on function public.app_log_lettre_sync(uuid) to authenticated;

-- ============================================================ Données de départ
insert into public.app_log_etablissements (nom, ville, destinataire, tarif_defaut)
select 'Club de l''Agriculture (FOS Agri)', 'Rabat', 'CLUB DE L''AGRICULTURE', 500
where not exists (select 1 from public.app_log_etablissements);

insert into public.app_log_parametres (cle, valeur) values
  ('messagerie', '{"connectee": false, "fournisseur": null, "adresse": null, "filtre": "billet OR e-ticket OR itinéraire", "note": "Préparé — non connecté"}'::jsonb),
  ('signature', '{"nom": "HAMALI Ayoub", "titre": "Le Directeur Général de la FRMT"}'::jsonb)
on conflict (cle) do nothing;
