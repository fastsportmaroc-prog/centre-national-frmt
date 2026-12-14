-- CNE Planning : possibilité d'un 2e coach sur une séance (optionnel).
alter table public.app_seances
  add column if not exists coach2_id uuid references public.entraineurs (id) on delete set null;

create index if not exists app_seances_coach2_idx on public.app_seances (coach2_id);
