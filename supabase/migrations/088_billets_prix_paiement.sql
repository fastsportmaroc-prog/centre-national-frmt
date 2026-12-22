-- 088 : prix, numéro de billet et suivi du paiement sur les billets d'avion.
-- Additif uniquement : colonnes nullables (ou avec valeur par défaut) sur app_log_billets.
-- Rien n'est modifié ni supprimé dans les tables existantes.

alter table public.app_log_billets
  add column if not exists prix_ttc numeric,
  add column if not exists prix_par_personne boolean default false,
  add column if not exists devise text,
  add column if not exists numero_billet text,
  add column if not exists billet_emis boolean default false,
  add column if not exists paiement_statut text default 'a_payer',
  add column if not exists paye_le date,
  add column if not exists montant_paye numeric;

comment on column public.app_log_billets.prix_ttc is 'Prix TTC lu sur le mail Zalagh Voyages (porté par le premier segment du dossier).';
comment on column public.app_log_billets.billet_emis is 'true = le mail contient la section BILLET (billet confirmé) ; false = simple réservation.';
comment on column public.app_log_billets.paiement_statut is 'a_payer | partiel | paye';
