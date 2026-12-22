import "server-only";
import { v3NomComplet } from "./format";

import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3EstProprietaire } from "./admins";
import { V3_MODULES, type V3Permission } from "./modules";
import type { V3CompteAdmin, V3LogLigne, V3PermAdminLoad, V3PermMap, V3ProfilAdmin, V3RoleBase } from "./permissions-types";

type Row = V3Permission & { module: string };
const toMap = (rows: Row[]): V3PermMap => {
  const m: V3PermMap = {};
  for (const { module, ...p } of rows) m[module] = p;
  return m;
};

/** Toute rubrique du registre est inscrite en base (refusée à tous tant qu'elle n'est pas accordée). */
export async function v3SyncModules() {
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin.from("app_modules").upsert(
    V3_MODULES.map((m, i) => ({
      code: m.code, parent: m.parent, libelle: m.libelle, description: m.description, emoji: m.emoji,
      actions: m.actions, perimetre: m.perimetre, sensible: m.sensible, bientot: Boolean(m.bientot), ordre: i * 10,
      updated_at: new Date().toISOString(),
    })),
    { onConflict: "code" }
  );
}

export async function loadPermissionsAdmin(): Promise<V3PermAdminLoad> {
  const admin = createSupabaseAdminClient();
  const vide: V3PermAdminLoad = { ready: false, error: null, comptes: [], profils: [], journal: [], categories: [], joueurs: [] };
  if (!admin) return { ...vide, error: "Clé serveur Supabase absente (SUPABASE_SERVICE_ROLE_KEY)." };
  try {
    await v3SyncModules();
    const [users, prof, acc, up, pr, pp, log, subs, cfg, jou, act] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("profiles").select("id, email, full_name, prenom, nom, avatar_url, actif"),
      admin.from("app_user_access").select("user_id, profil_id, fonction, categories, joueurs, personnalise"),
      admin.from("app_user_permissions").select("user_id, module, acces, voir, ajouter, modifier, supprimer, exporter, perimetre"),
      admin.from("app_profils").select("id, code, libelle, description, role_base, systeme").order("created_at"),
      admin.from("app_profil_permissions").select("profil_id, module, acces, voir, ajouter, modifier, supprimer, exporter, perimetre"),
      admin.from("app_permission_log").select("id, at, par_email, cible_email, action, detail").order("at", { ascending: false }).limit(150),
      admin.from("app_push_subscriptions").select("user_id"),
      admin.from("app_push_config").select("digest_emails").limit(1).maybeSingle(),
      admin.from("joueurs").select("id, prenom, nom, email, categorie_age").order("nom"),
      admin.from("app_user_activity").select("user_id, last_seen_at"),
    ]);
    // Activité réelle (table absente tant que la migration 084 n'est pas appliquée : on retombe sur last_sign_in_at)
    const vu = new Map<string, string>();
    for (const a of (act.error ? [] : (act.data ?? [])) as { user_id: string; last_seen_at: string }[]) vu.set(a.user_id, a.last_seen_at);
    if (users.error) throw users.error;
    const profils = new Map(((prof.data ?? []) as { id: string; full_name: string | null; prenom: string | null; nom: string | null; avatar_url: string | null; actif: boolean | null }[]).map((p) => [p.id, p]));
    const acces = new Map(((acc.data ?? []) as { user_id: string; profil_id: string | null; fonction: string | null; categories: string[]; joueurs: string[]; personnalise: boolean }[]).map((a) => [a.user_id, a]));
    const permsParUser = new Map<string, Row[]>();
    for (const r of (up.data ?? []) as (Row & { user_id: string })[]) {
      const { user_id, ...rest } = r;
      permsParUser.set(user_id, [...(permsParUser.get(user_id) ?? []), rest]);
    }
    const permsParProfil = new Map<string, Row[]>();
    for (const r of (pp.data ?? []) as (Row & { profil_id: string })[]) {
      const { profil_id, ...rest } = r;
      permsParProfil.set(profil_id, [...(permsParProfil.get(profil_id) ?? []), rest]);
    }
    const nbSubs = new Map<string, number>();
    for (const s of (subs.data ?? []) as { user_id: string }[]) nbSubs.set(s.user_id, (nbSubs.get(s.user_id) ?? 0) + 1);
    const digest = new Set(((cfg.data?.digest_emails as string[] | null) ?? []).map((e) => e.toLowerCase()));
    const joueursRows = (jou.data ?? []) as { id: string; prenom: string | null; nom: string | null; email: string | null; categorie_age: string | null }[];
    const joueurParEmail = new Map(joueursRows.filter((j) => j.email).map((j) => [j.email!.trim().toLowerCase(), v3NomComplet(j.prenom, j.nom)]));

    const comptes: V3CompteAdmin[] = users.data.users.map((u) => {
      const p = profils.get(u.id);
      const a = acces.get(u.id);
      const email = (u.email ?? "").toLowerCase();
      const banni = Boolean((u as { banned_until?: string | null }).banned_until && new Date((u as { banned_until?: string }).banned_until!) > new Date());
      return {
        id: u.id,
        email,
        nom: p?.full_name || [p?.prenom, p?.nom].filter(Boolean).join(" ") || (u.user_metadata?.full_name as string | undefined) || null,
        photo: p?.avatar_url ?? null,
        fonction: a?.fonction ?? null,
        profilId: a?.profil_id ?? null,
        personnalise: Boolean(a?.personnalise),
        categories: a?.categories ?? [],
        joueurs: a?.joueurs ?? [],
        perms: toMap(permsParUser.get(u.id) ?? []),
        actif: !banni && p?.actif !== false,
        derniereConnexion: [vu.get(u.id), u.last_sign_in_at].filter(Boolean).sort().pop() ?? null,
        creeLe: u.created_at ?? null,
        notif20h: digest.has(email),
        telephonesPush: nbSubs.get(u.id) ?? 0,
        proprietaire: v3EstProprietaire(email),
        joueurLie: joueurParEmail.get(email) ?? null,
      };
    });
    comptes.sort((a, b) => Number(b.proprietaire) - Number(a.proprietaire) || Number(b.actif) - Number(a.actif) || (a.nom ?? a.email).localeCompare(b.nom ?? b.email, "fr"));

    const profilsOut: V3ProfilAdmin[] = ((pr.data ?? []) as { id: string; code: string | null; libelle: string; description: string | null; role_base: V3RoleBase; systeme: boolean }[]).map((x) => ({
      id: x.id, code: x.code, libelle: x.libelle, description: x.description, roleBase: x.role_base, systeme: x.systeme,
      perms: toMap(permsParProfil.get(x.id) ?? []),
      nbComptes: comptes.filter((c) => c.profilId === x.id).length,
    }));

    const journal: V3LogLigne[] = ((log.data ?? []) as { id: number; at: string; par_email: string | null; cible_email: string | null; action: string; detail: Record<string, unknown> | null }[]).map((l) => ({
      id: l.id, at: l.at, par: l.par_email, cible: l.cible_email, action: l.action, detail: l.detail,
    }));

    return {
      ready: true,
      error: null,
      comptes,
      profils: profilsOut,
      journal,
      categories: [...new Set(joueursRows.map((j) => j.categorie_age).filter(Boolean) as string[])].sort(),
      joueurs: joueursRows.map((j) => ({ id: j.id, nom: v3NomComplet(j.prenom, j.nom), prenom: j.prenom ?? "", nomFamille: j.nom ?? "", categorie: j.categorie_age, email: j.email?.trim() || null })),
    };
  } catch (e) {
    return { ...vide, error: e instanceof Error ? e.message : String(e) };
  }
}
