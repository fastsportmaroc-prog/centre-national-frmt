"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { v3LogError } from "./log";
import { v3GetUser } from "./session.server";
import { v3Peut } from "./acces.server";

/** Saisie Présence : admin ou compte désigné (table app_presence_editeurs). */
export async function v3CanEditPresence(): Promise<boolean> {
  return (await v3Peut("effectif", "ajouter")) || (await v3Peut("effectif", "modifier"));
}

export type V3PresenceResult = { ok: boolean; error: string | null };

export type V3PresenceInput = {
  id?: string;
  type: "joueur" | "staff";
  personneId: string;
  nomLibre: string;
  fonction: string;
  dateArrivee: string;
  dateDepart: string;
  note: string;
};

const iso = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function savePresenceAction(input: V3PresenceInput): Promise<V3PresenceResult> {
  if (!(await v3CanEditPresence())) return { ok: false, error: "Saisie non autorisée pour ce compte." };
  if (!iso(input.dateArrivee)) return { ok: false, error: "Date d’arrivée obligatoire." };
  if (input.dateDepart && !iso(input.dateDepart)) return { ok: false, error: "Date de départ invalide." };
  if (input.dateDepart && input.dateDepart < input.dateArrivee) return { ok: false, error: "Le départ est avant l’arrivée." };
  if (!input.personneId && !input.nomLibre.trim()) return { ok: false, error: "Choisis une personne ou saisis un nom." };
  const user = await v3GetUser();
  const row: Record<string, unknown> = {
    type: input.type,
    joueur_id: input.type === "joueur" && input.personneId ? input.personneId : null,
    entraineur_id: input.type === "staff" && input.personneId ? input.personneId : null,
    nom_libre: input.personneId ? null : input.nomLibre.trim(),
    fonction: input.fonction.trim() || null,
    date_arrivee: input.dateArrivee,
    date_depart: input.dateDepart || null,
    note: input.note.trim() || null,
    updated_at: new Date().toISOString(),
  };
  const sb = await getSupabaseServerDataClient();
  if (input.id) {
    const { data: cur } = await sb.from("app_presences").select("source").eq("id", input.id).maybeSingle();
    if (cur?.source && cur.source !== "manuel") return { ok: false, error: "Période issue de la Logistique (lettre ou billet) : modifiable uniquement depuis Logistique." };
  }
  const res = input.id
    ? await sb.from("app_presences").update(row).eq("id", input.id)
    : await sb.from("app_presences").insert({ ...row, created_by: user?.id ?? null });
  if (res.error) {
    v3LogError("app_presences save", res.error.message);
    return { ok: false, error: "Enregistrement impossible." };
  }
  revalidatePath("/v3/presence");
  return { ok: true, error: null };
}

export async function deletePresenceAction(id: string): Promise<V3PresenceResult> {
  if (!(await v3Peut("effectif", "supprimer"))) return { ok: false, error: "Saisie non autorisée pour ce compte." };
  const sb = await getSupabaseServerDataClient();
  const { data: cur } = await sb.from("app_presences").select("source").eq("id", id).maybeSingle();
  if (cur?.source && cur.source !== "manuel") return { ok: false, error: "Période issue de la Logistique (lettre ou billet) : modifiable uniquement depuis Logistique." };
  const res = await sb.from("app_presences").delete().eq("id", id);
  if (res.error) return { ok: false, error: "Suppression impossible." };
  revalidatePath("/v3/presence");
  return { ok: true, error: null };
}
