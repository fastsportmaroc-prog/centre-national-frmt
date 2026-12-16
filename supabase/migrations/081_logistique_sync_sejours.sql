-- 081 — Corrige la synchro lettre → hébergement.
-- app_heb_sejours.nb_nuitees et montant sont des colonnes générées (068) :
-- les écrire faisait échouer toute validation de lettre.
-- Un séjour déjà existant (même personne, mêmes dates) est relié, jamais dupliqué.
-- Aucune ligne historique n'est supprimée par cette migration.

create or replace function public.app_log_lettre_sync(p_lettre uuid)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  l record; g record; actif boolean; v_sejour uuid; n_sej int := 0; n_pres int := 0; n_ret int := 0;
  v_part numeric; v_nom text; v_cle text;
begin
  if not public.app_proprietaire() then raise exception 'ACCES_REFUSE'; end if;
  select * into l from public.app_log_lettres where id = p_lettre for update;
  if not found then raise exception 'LETTRE_INTROUVABLE'; end if;

  for g in select * from public.app_log_lettre_lignes where lettre_id = p_lettre order by ordre loop
    actif := l.statut in ('validee','envoyee','confirmee') and g.statut = 'active';
    if actif then
      v_part := case when g.type_chambre = 'double' then 0.5 else 1 end;
      v_nom := case when g.joueur_id is null and g.entraineur_id is null then g.nom_libre else null end;
      v_cle := coalesce(g.joueur_id::text, g.entraineur_id::text, lower(trim(coalesce(v_nom, ''))));

      if g.sejour_id is not null and exists (select 1 from public.app_heb_sejours where id = g.sejour_id) then
        v_sejour := g.sejour_id;
      else
        select s.id into v_sejour
        from public.app_heb_sejours s
        where s.date_arrivee = g.date_arrivee
          and s.date_depart = g.date_depart
          and coalesce(s.joueur_id::text, s.entraineur_id::text, lower(trim(coalesce(s.nom_libre, '')))) = v_cle
          and (s.lettre_ligne_id is null or s.lettre_ligne_id = g.id)
        limit 1;
      end if;

      if v_sejour is not null then
        update public.app_heb_sejours set
          beneficiaire_type = g.beneficiaire_type, joueur_id = g.joueur_id, entraineur_id = g.entraineur_id,
          nom_libre = v_nom,
          date_arrivee = g.date_arrivee, date_depart = g.date_depart, type_chambre = g.type_chambre,
          prix_nuit = g.prix_nuit, part_chambre = v_part, reference_lettre = l.reference,
          lettre_ligne_id = g.id, updated_at = now()
        where id = v_sejour
          and (beneficiaire_type, joueur_id, entraineur_id, date_arrivee, date_depart, type_chambre, prix_nuit, reference_lettre, lettre_ligne_id)
              is distinct from (g.beneficiaire_type, g.joueur_id, g.entraineur_id, g.date_arrivee, g.date_depart, g.type_chambre, g.prix_nuit, l.reference, g.id);
        if g.sejour_id is distinct from v_sejour then
          update public.app_log_lettre_lignes set sejour_id = v_sejour where id = g.id;
        end if;
      else
        insert into public.app_heb_sejours (beneficiaire_type, joueur_id, entraineur_id, nom_libre, date_arrivee, date_depart,
          type_chambre, prix_nuit, part_chambre, reference_lettre, notes, lettre_ligne_id)
        values (g.beneficiaire_type, g.joueur_id, g.entraineur_id, v_nom,
          g.date_arrivee, g.date_depart, g.type_chambre, g.prix_nuit, v_part, l.reference, g.observations, g.id)
        returning id into v_sejour;
        update public.app_log_lettre_lignes set sejour_id = v_sejour where id = g.id;
      end if;
      n_sej := n_sej + 1;

      insert into public.app_presences (type, joueur_id, entraineur_id, nom_libre, fonction, date_arrivee, date_depart, note, source, lettre_ligne_id)
      values (g.beneficiaire_type, g.joueur_id, g.entraineur_id, v_nom,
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
    v_sejour := null;
  end loop;

  insert into public.app_log_journal (lettre_id, action, detail)
  values (p_lettre, 'synchro', jsonb_build_object('statut', l.statut, 'sejours', n_sej, 'presences', n_pres, 'retires', n_ret));
  return jsonb_build_object('sejours', n_sej, 'presences', n_pres, 'retires', n_ret);
end $$;

grant execute on function public.app_log_lettre_sync(uuid) to authenticated;

-- Présences prévisionnelles pour les lettres déjà validées ou importées (080),
-- sans toucher aux périodes manuelles ni aux présences déjà liées.
insert into public.app_presences (type, joueur_id, entraineur_id, nom_libre, fonction, date_arrivee, date_depart, note, source, lettre_ligne_id)
select g.beneficiaire_type, g.joueur_id, g.entraineur_id,
  case when g.joueur_id is null and g.entraineur_id is null then g.nom_libre else null end,
  case when g.beneficiaire_type = 'staff' then coalesce(g.qualite, 'Staff') else null end,
  g.date_arrivee, g.date_depart, 'Lettre ' || l.reference, 'lettre', g.id
from public.app_log_lettre_lignes g
join public.app_log_lettres l on l.id = g.lettre_id
where l.statut in ('validee', 'envoyee', 'confirmee')
  and g.statut = 'active'
  and g.date_depart >= g.date_arrivee
  and (g.joueur_id is not null or g.entraineur_id is not null or nullif(trim(g.nom_libre), '') is not null)
  and not exists (select 1 from public.app_presences p where p.lettre_ligne_id = g.id);
