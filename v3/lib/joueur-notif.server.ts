import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3LogError } from "./log";
import { v3PushAbonnements, v3PushEnvoyer, v3PushVapid } from "./push.server";

/** Responsables qui reçoivent les demandes des joueurs (Logistique : propriétaire uniquement). */
export const JR_RESPONSABLES_EMAILS = ["s.abderrazzaq@frmt.ma"];

export type JrNotifInput = {
  userIds: string[];
  type: string;
  titre: string;
  /** Jamais de numéro de chambre ni de code d'accès : ce texte s'affiche sur l'écran verrouillé. */
  corps?: string | null;
  lien: string;
  demandeId?: string | null;
  /** Même clé = même notification : évite les doublons (double clic, nouvelle tentative). */
  dedupe: string;
};

export async function jrUserIdsParEmails(emails: string[]): Promise<string[]> {
  const admin = createSupabaseAdminClient();
  if (!admin || !emails.length) return [];
  const { data } = await admin.from("profiles").select("id, email");
  const set = new Set(emails.map((e) => e.trim().toLowerCase()));
  return ((data ?? []) as { id: string; email: string | null }[]).filter((p) => p.email && set.has(p.email.trim().toLowerCase())).map((p) => p.id);
}

/** Compte du joueur (par e-mail de sa fiche), s'il existe. */
export async function jrUserIdDuJoueur(joueurId: string): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const { data: j } = await admin.from("joueurs").select("email").eq("id", joueurId).maybeSingle();
  const email = String(j?.email ?? "").trim().toLowerCase();
  if (!email) return null;
  const ids = await jrUserIdsParEmails([email]);
  return ids[0] ?? null;
}

export async function jrNotifier(n: JrNotifInput): Promise<void> {
  const admin = createSupabaseAdminClient();
  if (!admin || !n.userIds.length) return;
  try {
    const rows = n.userIds.map((user_id) => ({
      user_id,
      type: n.type,
      titre: n.titre,
      corps: n.corps ?? null,
      lien: n.lien,
      demande_id: n.demandeId ?? null,
      dedupe_key: n.dedupe,
    }));
    // ignoreDuplicates : une notification déjà envoyée avec la même clé n'est ni recréée ni renvoyée en push
    const { data, error } = await admin.from("app_jr_notifications").upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }).select("user_id");
    if (error) {
      v3LogError("app_jr_notifications", error.message);
      return;
    }
    const nouveaux = [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))];
    if (!nouveaux.length) return;
    try {
      const vapid = await v3PushVapid();
      for (const userId of nouveaux) {
        const subs = await v3PushAbonnements({ userId });
        for (const sub of subs) await v3PushEnvoyer(sub, { title: n.titre, body: n.corps ?? "Ouvrez l'application pour voir le détail.", url: n.lien, tag: n.dedupe }, vapid);
      }
    } catch (e) {
      v3LogError("push joueur", e instanceof Error ? e.message : String(e));
    }
  } catch (e) {
    v3LogError("jrNotifier", e instanceof Error ? e.message : String(e));
  }
}
