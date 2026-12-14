-- 068_app_heb_fosagri.sql
-- Hébergement FOS Agri (V3). Nouvelles tables app_heb_* uniquement.
-- Aucune table existante modifiée. Tarif : 500 DH / chambre / nuit.

create table if not exists public.app_heb_factures (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  date_facture date,
  montant numeric(12,2) not null default 0 check (montant >= 0),
  statut text not null default 'non_renseigne'
    check (statut in ('reglee', 'a_regler', 'non_renseigne')),
  pdf_path text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_heb_sejours (
  id uuid primary key default gen_random_uuid(),
  beneficiaire_type text not null check (beneficiaire_type in ('joueur', 'staff')),
  joueur_id uuid references public.joueurs (id) on delete set null,
  entraineur_id uuid references public.entraineurs (id) on delete set null,
  nom_libre text,
  date_arrivee date not null,
  date_depart date not null,
  type_chambre text not null default 'individuelle'
    check (type_chambre in ('individuelle', 'double')),
  prix_nuit numeric(10,2) not null default 500 check (prix_nuit >= 0),
  -- Chambre double partagée : chaque occupant porte la moitié (pas de double comptage).
  part_chambre numeric(4,3) not null default 1 check (part_chambre > 0 and part_chambre <= 1),
  nb_nuitees integer generated always as (date_depart - date_arrivee) stored,
  montant numeric(12,2) generated always as ((date_depart - date_arrivee) * prix_nuit * part_chambre) stored,
  facture_id uuid references public.app_heb_factures (id) on delete set null,
  reference_lettre text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_heb_sejours_dates check (date_depart > date_arrivee),
  constraint app_heb_sejours_beneficiaire check (
    joueur_id is not null or entraineur_id is not null or nullif(trim(nom_libre), '') is not null
  )
);

-- Anti-doublon : un même bénéficiaire ne peut pas avoir deux fois le même séjour.
create unique index if not exists app_heb_sejours_unique_idx on public.app_heb_sejours (
  coalesce(joueur_id::text, entraineur_id::text, lower(trim(nom_libre))),
  date_arrivee,
  date_depart
);

create index if not exists app_heb_sejours_arrivee_idx on public.app_heb_sejours (date_arrivee);
create index if not exists app_heb_sejours_facture_idx on public.app_heb_sejours (facture_id);

alter table public.app_heb_factures enable row level security;
alter table public.app_heb_sejours enable row level security;

drop policy if exists "app_heb_factures_select" on public.app_heb_factures;
drop policy if exists "app_heb_factures_write" on public.app_heb_factures;
create policy "app_heb_factures_select" on public.app_heb_factures for select to authenticated
  using (public.app_is_admin() or public.app_is_lecteur());
create policy "app_heb_factures_write" on public.app_heb_factures for all to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

drop policy if exists "app_heb_sejours_select" on public.app_heb_sejours;
drop policy if exists "app_heb_sejours_write" on public.app_heb_sejours;
create policy "app_heb_sejours_select" on public.app_heb_sejours for select to authenticated
  using (public.app_is_admin() or public.app_is_lecteur());
create policy "app_heb_sejours_write" on public.app_heb_sejours for all to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

grant select, insert, update, delete on public.app_heb_factures to authenticated;
grant select, insert, update, delete on public.app_heb_sejours to authenticated;

-- Bucket privé pour les factures PDF (lecture via URL signée côté serveur).
insert into storage.buckets (id, name, public)
values ('fosagri-factures', 'fosagri-factures', false)
on conflict (id) do nothing;

drop policy if exists "fosagri_factures_insert" on storage.objects;
drop policy if exists "fosagri_factures_select" on storage.objects;
drop policy if exists "fosagri_factures_delete" on storage.objects;
create policy "fosagri_factures_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'fosagri-factures' and public.app_is_admin());
create policy "fosagri_factures_select" on storage.objects for select to authenticated
  using (bucket_id = 'fosagri-factures' and (public.app_is_admin() or public.app_is_lecteur()));
create policy "fosagri_factures_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'fosagri-factures' and public.app_is_admin());

notify pgrst, 'reload schema';
