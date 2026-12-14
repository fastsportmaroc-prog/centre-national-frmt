-- 070_app_heb_factures_reglements.sql
-- Factures FOS Agri : suivi des règlements (gestion interne FRMT). Table app_heb_factures uniquement.
-- Aucun montant de séjour modifié, aucune donnée supprimée.

alter table public.app_heb_factures
  add column if not exists periode_debut date,
  add column if not exists periode_fin date,
  add column if not exists montant_regle numeric(12,2) not null default 0 check (montant_regle >= 0),
  add column if not exists date_reglement date,
  add column if not exists justificatif_path text;

alter table public.app_heb_factures drop constraint if exists app_heb_factures_statut_check;
alter table public.app_heb_factures add constraint app_heb_factures_statut_check
  check (statut in ('reglee', 'partielle', 'a_regler', 'non_renseigne'));

-- Reprise : factures déjà « réglées » => montant réglé = montant
update public.app_heb_factures set montant_regle = montant
where statut = 'reglee' and montant_regle = 0;

-- Reprise : période de facturation déduite des séjours liés
update public.app_heb_factures f
set periode_debut = s.debut, periode_fin = s.fin
from (
  select facture_id, min(date_arrivee) as debut, max(date_depart) as fin
  from public.app_heb_sejours where facture_id is not null group by facture_id
) s
where s.facture_id = f.id and f.periode_debut is null;

-- Factures et justificatifs : réservés à la gestion interne (admin)
drop policy if exists "app_heb_factures_select" on public.app_heb_factures;
create policy "app_heb_factures_select" on public.app_heb_factures for select to authenticated
  using (public.app_is_admin());

drop policy if exists "fosagri_factures_select" on storage.objects;
create policy "fosagri_factures_select" on storage.objects for select to authenticated
  using (bucket_id = 'fosagri-factures' and public.app_is_admin());

notify pgrst, 'reload schema';
