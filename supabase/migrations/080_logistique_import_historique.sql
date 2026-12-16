-- 080 — Reconstitution des lettres existantes à partir de l'Hébergement (sans doublon, sans suppression).
-- Chaque référence de lettre déjà saisie dans app_heb_sejours devient une lettre « envoyée » importée,
-- dont les lignes pointent vers les séjours existants (sejour_importe = true : jamais supprimés).
-- Rejouable : une référence déjà importée est ignorée.

do $$
declare r record; v_lettre uuid; v_etab uuid;
begin
  select id into v_etab from public.app_log_etablissements order by created_at limit 1;
  for r in
    select reference_lettre as ref, min(date_arrivee) as d0, min(created_at)::date as c0
    from public.app_heb_sejours
    where coalesce(trim(reference_lettre), '') <> ''
      and not exists (select 1 from public.app_log_lettres x where x.reference = app_heb_sejours.reference_lettre)
    group by reference_lettre
  loop
    insert into public.app_log_lettres (reference, etablissement_id, date_lettre, objet, statut, importee, observations, created_by)
    values (r.ref, v_etab, least(r.d0, r.c0), 'Réservation d''hébergement', 'envoyee', true, null, null)
    returning id into v_lettre;

    insert into public.app_log_lettre_lignes (lettre_id, ordre, beneficiaire_type, joueur_id, entraineur_id, nom_libre, qualite,
      date_arrivee, date_depart, type_chambre, prix_nuit, observations, statut, sejour_id, sejour_importe)
    select v_lettre, row_number() over (order by s.date_arrivee, s.created_at), s.beneficiaire_type, s.joueur_id, s.entraineur_id,
      s.nom_libre, case when s.beneficiaire_type = 'joueur' then 'Joueur' else 'Staff' end,
      s.date_arrivee, s.date_depart, coalesce(s.type_chambre, 'individuelle'), coalesce(s.prix_nuit, 500), s.notes, 'active', s.id, true
    from public.app_heb_sejours s
    where s.reference_lettre = r.ref and s.date_depart > s.date_arrivee;

    update public.app_heb_sejours s set lettre_ligne_id = g.id
    from public.app_log_lettre_lignes g where g.lettre_id = v_lettre and g.sejour_id = s.id;

    insert into public.app_log_journal (lettre_id, action, detail)
    values (v_lettre, 'import_historique', jsonb_build_object('reference', r.ref));
  end loop;
end $$;
