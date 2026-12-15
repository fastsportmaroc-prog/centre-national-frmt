import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3EstProprietaire } from "./admins";
import type { V3Compte, V3CompteRole, V3ComptesLoad } from "./comptes-types";

type Profil = { id: string; email: string | null; full_name: string | null; prenom: string | null; nom: string | null; role: string | null; actif: boolean | null };

/** Rôle effectif CNE Planning, calculé comme v3RoleFromSession. */
export function v3RoleEffectif(profilRole: string | null | undefined, consultation: boolean): V3CompteRole {
  if (consultation) return "consultation";
  const r = (profilRole ?? "").toLowerCase();
  if (r === "admin" || r === "direction" || r === "directeur") return "admin";
  if (r === "coach" || r === "entraineur") return "coach";
  return "joueur";
}

export async function loadComptes(monEmail: string | null): Promise<V3ComptesLoad> {
  const admin = createSupabaseAdminClient();
  if (!admin) return { ready: false, error: "Clé serveur Supabase absente (SUPABASE_SERVICE_ROLE_KEY).", comptes: [] };
  try {
    const [usersRes, profRes, urRes, subRes, cfgRes] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("profiles").select("id, email, full_name, prenom, nom, role, actif"),
      admin.from("app_user_roles").select("user_id, role"),
      admin.from("app_push_subscriptions").select("user_id"),
      admin.from("app_push_config").select("digest_emails").limit(1).maybeSingle(),
    ]);
    if (usersRes.error) throw usersRes.error;
    const profils = new Map(((profRes.data ?? []) as Profil[]).map((p) => [p.id, p]));
    const consult = new Set(((urRes.data ?? []) as { user_id: string; role: string }[]).filter((r) => r.role === "consultation").map((r) => r.user_id));
    const subs = new Map<string, number>();
    for (const s of (subRes.data ?? []) as { user_id: string }[]) subs.set(s.user_id, (subs.get(s.user_id) ?? 0) + 1);
    const digest = new Set(((cfgRes.data?.digest_emails as string[] | null) ?? []).map((e) => e.toLowerCase()));
    const moi = (monEmail ?? "").toLowerCase();

    const comptes: V3Compte[] = usersRes.data.users.map((u) => {
      const p = profils.get(u.id);
      const email = (u.email ?? p?.email ?? "").toLowerCase();
      const nomComplet = p?.full_name || [p?.prenom, p?.nom].filter(Boolean).join(" ") || (u.user_metadata?.full_name as string | undefined) || null;
      const banni = Boolean((u as { banned_until?: string | null }).banned_until && new Date((u as { banned_until?: string }).banned_until!) > new Date());
      const verrou = v3EstProprietaire(email);
      return {
        id: u.id,
        email,
        nom: nomComplet,
        role: verrou ? "admin" : v3RoleEffectif(p?.role, consult.has(u.id)),
        roleVerrouille: verrou,
        actif: !banni && p?.actif !== false,
        creeLe: u.created_at ?? null,
        derniereConnexion: u.last_sign_in_at ?? null,
        telephonesPush: subs.get(u.id) ?? 0,
        notif20h: digest.has(email),
        estMoi: email === moi,
      };
    });
    const ordre: Record<V3CompteRole, number> = { admin: 0, coach: 1, consultation: 2, joueur: 3 };
    comptes.sort((a, b) => Number(b.actif) - Number(a.actif) || ordre[a.role] - ordre[b.role] || a.email.localeCompare(b.email));
    return { ready: true, error: null, comptes };
  } catch (e) {
    return { ready: false, error: e instanceof Error ? e.message : String(e), comptes: [] };
  }
}
