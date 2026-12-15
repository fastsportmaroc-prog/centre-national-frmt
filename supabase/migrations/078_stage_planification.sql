-- 078 — Stages ↔ Programme ↔ Terrains : source unique (app_seances) + protection contre les doubles réservations.
-- Additif : colonnes nullables sur des tables app_*, fonctions et déclencheur. Aucune donnée supprimée.

alter table public.app_stages add column if not exists planification jsonb;
alter table public.app_stages add column if not exists joueurs_par_terrain integer default 4;
alter table public.app_seances add column if not exists stage_planif boolean default false;
create index if not exists app_seances_stage_planif on public.app_seances (stage_id) where stage_planif;
create index if not exists app_seances_terrain_jour on public.app_seances (terrain_id, date_seance) where not annulee;

-- Terrains à usage exclusif (courts) : un seul créneau à la fois.
create or replace function public.app_terrain_exclusif(p_terrain uuid) returns boolean
language sql immutable as $$
  select p_terrain in (
    'ed8da259-78e7-4a02-afaa-0cdf20be06eb', 'a55bade7-b42a-49ef-8fef-d23c0010b69d', '5bfbc61a-9f11-4213-aabe-2f897b81632c',
    '3e417720-344d-4cf3-8fe1-4f549679bf36', '3ec73cc4-42cc-472c-bccc-673d80cc0536', '37ab7531-405e-460d-ba46-921d32774223',
    '7f0f4849-c2fe-4f68-87dc-d6de513cce33');
$$;

-- Double réservation impossible, y compris pour deux enregistrements simultanés (verrou par terrain et par jour).
create or replace function public.app_seances_anti_double() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  conflit record;
begin
  if new.annulee or new.terrain_id is null or not public.app_terrain_exclusif(new.terrain_id) then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.terrain_id is not distinct from new.terrain_id
     and old.date_seance = new.date_seance
     and old.heure_debut = new.heure_debut
     and old.duree_minutes = new.duree_minutes
     and old.annulee = new.annulee then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.terrain_id::text || '|' || new.date_seance::text, 78));
  select s.id, s.heure_debut, s.duree_minutes, s.stage_id into conflit
  from public.app_seances s
  where s.terrain_id = new.terrain_id
    and s.date_seance = new.date_seance
    and not s.annulee
    and s.id <> new.id
    and s.heure_debut < new.heure_debut + make_interval(mins => new.duree_minutes)
    and new.heure_debut < s.heure_debut + make_interval(mins => s.duree_minutes)
  limit 1;
  if found then
    raise exception 'CONFLIT_TERRAIN: terrain déjà réservé le % de % à %',
      to_char(new.date_seance, 'DD/MM'), to_char(conflit.heure_debut, 'HH24:MI'),
      to_char(conflit.heure_debut + make_interval(mins => conflit.duree_minutes), 'HH24:MI')
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists app_seances_anti_double on public.app_seances;
create trigger app_seances_anti_double before insert or update on public.app_seances
for each row execute function public.app_seances_anti_double();

-- Applique la planification d'un stage en une seule transaction : remplace les séances générées par le stage.
-- p_seances : [{date, debut "HH:MI", duree, axe, terrain, coach, coach2, note, joueurs:[uuid]}]
create or replace function public.app_stage_appliquer_planif(p_stage uuid, p_seances jsonb, p_planif jsonb, p_jpt integer)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  s jsonb;
  v_date date;
  v_lundi date;
  v_prog record;
  v_id uuid;
  v_annule boolean;
  n integer := 0;
begin
  if not public.app_perm('stages', 'modifier') then
    raise exception 'Action non autorisée pour ce compte.' using errcode = '42501';
  end if;
  select statut in ('annule', 'reporte') into v_annule from public.app_stages where id = p_stage;
  if not found then raise exception 'Stage introuvable.'; end if;

  delete from public.app_seances where stage_id = p_stage and stage_planif;

  for s in select * from jsonb_array_elements(coalesce(p_seances, '[]'::jsonb)) loop
    v_date := (s->>'date')::date;
    v_lundi := v_date - ((extract(isodow from v_date)::int) - 1);
    select id, statut into v_prog from public.app_programmes
      where date_debut = v_lundi and date_fin = v_lundi + 6 order by created_at limit 1;
    if not found then
      insert into public.app_programmes (date_debut, date_fin, titre, cree_par, statut)
      values (v_lundi, v_lundi + 6, 'Plan ' || to_char(v_lundi, 'DD/MM') || ' – ' || to_char(v_lundi + 6, 'DD/MM'), auth.uid(), 'brouillon')
      returning id, statut into v_prog;
    end if;
    insert into public.app_seances (programme_id, date_seance, heure_debut, duree_minutes, axe_id, terrain_id, coach_id, coach2_id,
                                    note, stage_id, stage_planif, annulee, modifiee)
    values (v_prog.id, v_date, (s->>'debut')::time, (s->>'duree')::int, (s->>'axe')::uuid, nullif(s->>'terrain', '')::uuid,
            nullif(s->>'coach', '')::uuid, nullif(s->>'coach2', '')::uuid, nullif(s->>'note', ''), p_stage, true,
            coalesce(v_annule, false), v_prog.statut = 'publie')
    returning id into v_id;
    insert into public.app_seance_joueurs (seance_id, joueur_id)
    select distinct v_id, j::uuid from jsonb_array_elements_text(coalesce(s->'joueurs', '[]'::jsonb)) j;
    n := n + 1;
  end loop;

  update public.app_stages set planification = p_planif, joueurs_par_terrain = coalesce(p_jpt, 4), updated_at = now() where id = p_stage;
  return jsonb_build_object('seances', n);
end;
$$;
grant execute on function public.app_stage_appliquer_planif(uuid, jsonb, jsonb, integer) to authenticated;

-- Annulation / reprise d'un stage : libère ou réoccupe les terrains de ses séances générées.
create or replace function public.app_stage_activer_seances(p_stage uuid, p_actif boolean) returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  if not public.app_perm('stages', 'modifier') then
    raise exception 'Action non autorisée pour ce compte.' using errcode = '42501';
  end if;
  update public.app_seances set annulee = not p_actif, updated_at = now()
  where stage_id = p_stage and stage_planif and annulee = p_actif;
  get diagnostics n = row_count;
  return n;
end;
$$;
grant execute on function public.app_stage_activer_seances(uuid, boolean) to authenticated;
