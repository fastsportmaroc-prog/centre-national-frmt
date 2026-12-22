import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3EstProprietaire } from "./admins";
import { V3_MODULES, v3PerimetreClient, v3PeutClient, type V3AccesClient, type V3Action, type V3Perimetre, type V3Permission } from "./modules";
import { v3GetUser } from "./session.server";

export type V3Acces = V3AccesClient & {
  userId: string | null;
  email: string | null;
  categories: string[];
  joueurs: string[];
};

/** Dernière activité réelle : une écriture au plus toutes les 2 min par compte et par instance, hors du chemin de la requête. */
const dernierTouch = new Map<string, number>();
function noterActivite(userId: string) {
  const now = Date.now();
  if (now - (dernierTouch.get(userId) ?? 0) < 120_000) return;
  dernierTouch.set(userId, now);
  try {
    after(async () => {
      try {
        const admin = createSupabaseAdminClient();
        if (!admin) return;
        await admin.from("app_user_activity").upsert({ user_id: userId, last_seen_at: new Date(now).toISOString() }, { onConflict: "user_id" });
      } catch {
        /* l'activité est indicative : jamais bloquante */
      }
    });
  } catch {
    /* hors contexte de requête */
  }
}

const VIDE: V3Acces = { proprietaire: false, perms: {}, userId: null, email: null, categories: [], joueurs: [] };

/** Permissions effectives du compte connecté — relues à chaque requête (application immédiate). */
export const v3GetAcces = cache(async (): Promise<V3Acces> => {
  const user = await v3GetUser();
  if (!user) return VIDE;
  noterActivite(user.id);
  if (v3EstProprietaire(user.email)) {
    return { proprietaire: true, perms: {}, userId: user.id, email: user.email, categories: [], joueurs: [] };
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return { ...VIDE, userId: user.id, email: user.email };
  const [permRes, accRes] = await Promise.all([
    admin.from("app_user_permissions").select("module, acces, voir, ajouter, modifier, supprimer, exporter, perimetre").eq("user_id", user.id),
    admin.from("app_user_access").select("categories, joueurs").eq("user_id", user.id).maybeSingle(),
  ]);
  const perms: Record<string, V3Permission> = {};
  for (const r of (permRes.data ?? []) as (V3Permission & { module: string })[]) {
    const { module, ...p } = r;
    perms[module] = p;
  }
  return {
    proprietaire: false,
    perms,
    userId: user.id,
    email: user.email,
    categories: (accRes.data?.categories as string[] | null) ?? [],
    joueurs: (accRes.data?.joueurs as string[] | null) ?? [],
  };
});

export async function v3Peut(code: string, action: V3Action | "acces" = "voir"): Promise<boolean> {
  return v3PeutClient(await v3GetAcces(), code, action);
}

export async function v3Perimetre(code: string): Promise<V3Perimetre | null> {
  return v3PerimetreClient(await v3GetAcces(), code);
}

/** Pages d'accueil possibles, dans l'ordre du menu. */
export function v3HomeFromAcces(acces: V3AccesClient): string {
  const peut = (c: string, a: V3Action | "acces" = "acces") => v3PeutClient(acces, c, a);
  const perso = (c: string) => v3PerimetreClient(acces, c) === "perso";
  if (peut("espace_joueur") && perso("espace_joueur")) return "/v3/joueur";
  const editeProgramme = !perso("programme") && (peut("programme", "ajouter") || peut("programme", "modifier"));
  if (editeProgramme) return "/v3/programme";
  if (peut("effectif")) return "/v3/presence";
  if (peut("kine.planning") && !perso("programme")) return "/v3/kine";
  if (peut("programme")) return perso("programme") ? "/v3/aujourdhui" : "/v3/programme";
  if (peut("terrains")) return "/v3/terrains";
  if (peut("stages")) return "/v3/stages";
  if (peut("competition")) return "/v3/competition";
  if (peut("performance")) return "/v3/performance";
  if (peut("hebergement")) return "/v3/hebergement";
  if (peut("restauration.scan")) return "/v3/scan";
  if (peut("restauration")) return perso("restauration") ? "/v3/qr" : "/v3/restauration";
  return "/v3/acces";
}

/** Garde de page : refuse l'accès direct par URL à une rubrique non autorisée. */
export async function v3ExigerModule(code: string, action: V3Action | "acces" = "voir"): Promise<V3Acces> {
  const acces = await v3GetAcces();
  if (!v3PeutClient(acces, code, action)) redirect(v3HomeFromAcces(acces));
  return acces;
}

/** Refus standard pour les actions serveur. */
export async function v3RefusSi(code: string, action: V3Action | "acces"): Promise<string | null> {
  return (await v3Peut(code, action)) ? null : "Action non autorisée pour ce compte.";
}

/** Rubriques visibles (hors « bientôt »), pour l'aperçu et le comptage. */
export function v3RubriquesVisibles(acces: V3AccesClient): string[] {
  return V3_MODULES.filter((m) => !m.parent && !m.bientot && v3PeutClient(acces, m.code, "acces")).map((m) => m.code);
}
