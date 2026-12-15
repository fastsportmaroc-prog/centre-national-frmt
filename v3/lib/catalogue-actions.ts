"use server";

import { revalidatePath } from "next/cache";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { v3CanAddPersonnes } from "./admins";
import { v3GetRole } from "./session.server";
import { V3_CATEGORIES_AGE } from "./catalogue";
import { v3LogError } from "./log";
import type { V3Personne } from "./programme-types";

export type V3AjoutPersonneResult = {
  ok: boolean;
  error: string | null;
  personne: V3Personne | null;
};

function fail(error: string): V3AjoutPersonneResult {
  return { ok: false, error, personne: null };
}

async function requireAddPersonnes() {
  const user = await getAuthUserFromServer();
  if (!user) return { user: null, error: "Non authentifié." };
  if (!v3CanAddPersonnes(user.email) && (await v3GetRole()) !== "admin") {
    return { user: null, error: "Ajout réservé aux administrateurs." };
  }
  return { user, error: null };
}

async function insertRow(
  table: "joueurs" | "entraineurs",
  payload: Record<string, unknown>
): Promise<{ id: string; prenom: string; nom: string } | { error: string }> {
  const supabase = await getSupabaseServerDataClient();
  const first = await supabase.from(table).insert(payload).select("id, prenom, nom").single();
  if (!first.error && first.data) {
    return {
      id: first.data.id as string,
      prenom: (first.data.prenom as string) ?? "",
      nom: (first.data.nom as string) ?? "",
    };
  }
  if (first.error) v3LogError(`${table} insert`, first.error);

  const admin = createSupabaseAdminClient();
  if (!admin) return { error: first.error?.message ?? "Insertion impossible." };
  const retry = await admin.from(table).insert(payload).select("id, prenom, nom").single();
  if (retry.error || !retry.data) {
    v3LogError(`${table} insert admin`, retry.error ?? "vide");
    return { error: retry.error?.message ?? first.error?.message ?? "Insertion impossible." };
  }
  return {
    id: retry.data.id as string,
    prenom: (retry.data.prenom as string) ?? "",
    nom: (retry.data.nom as string) ?? "",
  };
}

export async function ajouterJoueurAction(input: {
  prenom: string;
  nom: string;
  email?: string | null;
  categorieAge: string;
  sexe: string;
}): Promise<V3AjoutPersonneResult> {
  const auth = await requireAddPersonnes();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if (!isSupabaseConfigured()) return fail("Supabase non configuré.");

  const prenom = input.prenom.trim();
  const nom = input.nom.trim();
  const sexe = input.sexe.trim().toUpperCase();
  const categorieAge = input.categorieAge.trim();
  if (!prenom || !nom) return fail("Prénom et nom sont obligatoires.");
  if (!V3_CATEGORIES_AGE.includes(categorieAge as (typeof V3_CATEGORIES_AGE)[number])) {
    return fail("Catégorie d’âge invalide.");
  }
  if (sexe !== "M" && sexe !== "F") return fail("Sexe obligatoire (M ou F).");

  const inserted = await insertRow("joueurs", {
    prenom,
    nom,
    email: input.email?.trim() || null,
    categorie_age: categorieAge,
    sexe,
    statut: "actif",
  });
  if ("error" in inserted) return fail(inserted.error);

  revalidatePath("/v3/programme");
  return { ok: true, error: null, personne: inserted };
}

export async function ajouterCoachAction(input: {
  prenom: string;
  nom: string;
  email?: string | null;
}): Promise<V3AjoutPersonneResult> {
  const auth = await requireAddPersonnes();
  if (!auth.user) return fail(auth.error ?? "Accès refusé.");
  if (!isSupabaseConfigured()) return fail("Supabase non configuré.");

  const prenom = input.prenom.trim();
  const nom = input.nom.trim();
  if (!prenom || !nom) return fail("Prénom et nom sont obligatoires.");

  const inserted = await insertRow("entraineurs", {
    prenom,
    nom,
    email: input.email?.trim() || null,
    statut: "actif",
    groupe_ids: [],
  });
  if ("error" in inserted) return fail(inserted.error);

  revalidatePath("/v3/programme");
  return { ok: true, error: null, personne: inserted };
}
