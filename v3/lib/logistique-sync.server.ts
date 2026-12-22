import "server-only";

import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";

type Lettre = { id: string; reference: string; statut: string };
type Ligne = {
  id: string;
  statut: string;
  beneficiaire_type: "joueur" | "staff";
  joueur_id: string | null;
  entraineur_id: string | null;
  nom_libre: string | null;
  qualite: string | null;
  date_arrivee: string;
  date_depart: string;
  type_chambre: "individuelle" | "double";
  prix_nuit: number | string;
  observations: string | null;
  sejour_id: string | null;
  sejour_importe: boolean;
};
type Sejour = {
  id: string;
  joueur_id: string | null;
  entraineur_id: string | null;
  nom_libre: string | null;
  date_arrivee: string;
  date_depart: string;
  facture_id: string | null;
  lettre_ligne_id: string | null;
  notes: string | null;
};

function clePersonne(joueurId: string | null, entraineurId: string | null, nomLibre: string | null): string {
  return joueurId || entraineurId || (nomLibre ?? "").trim().toLowerCase();
}

function nomLibreLigne(g: Ligne): string | null {
  return g.joueur_id || g.entraineur_id ? null : (g.nom_libre ?? "").trim() || null;
}

/**
 * Alimente l'Hébergement et l'Effectif depuis une lettre validée ou envoyée.
 * Un séjour déjà présent (même personne, mêmes dates) est relié, jamais dupliqué.
 * Les colonnes générées nb_nuitees et montant ne sont pas écrites.
 */
export async function synchroniserLettreHebergement(lettreId: string): Promise<string | null> {
  const sb = await getSupabaseServerDataClient();
  const { data: lettre, error: errLettre } = await sb.from("app_log_lettres").select("id, reference, statut").eq("id", lettreId).single();
  if (errLettre || !lettre) return errLettre?.message ?? "Lettre introuvable.";
  const l = lettre as Lettre;
  const { data: lignes, error: errLignes } = await sb
    .from("app_log_lettre_lignes")
    .select("id, statut, beneficiaire_type, joueur_id, entraineur_id, nom_libre, qualite, date_arrivee, date_depart, type_chambre, prix_nuit, observations, sejour_id, sejour_importe")
    .eq("lettre_id", lettreId)
    .order("ordre");
  if (errLignes) return errLignes.message;

  const active = ["validee", "envoyee", "confirmee"].includes(l.statut);
  let sejours = 0;
  let presences = 0;
  let retires = 0;

  for (const brut of (lignes ?? []) as Ligne[]) {
    const g = brut;
    const alimente = active && g.statut === "active";
    if (alimente) {
      const nom = nomLibreLigne(g);
      const cle = clePersonne(g.joueur_id, g.entraineur_id, nom);
      const part = g.type_chambre === "double" ? 0.5 : 1;
      let sejourId = g.sejour_id;

      if (sejourId) {
        const { data: existant } = await sb.from("app_heb_sejours").select("id").eq("id", sejourId).maybeSingle();
        if (!existant) sejourId = null;
      }
      if (!sejourId) {
        const { data: candidats, error: errCand } = await sb
          .from("app_heb_sejours")
          .select("id, joueur_id, entraineur_id, nom_libre, date_arrivee, date_depart, facture_id, lettre_ligne_id, notes")
          .eq("date_arrivee", g.date_arrivee)
          .eq("date_depart", g.date_depart);
        if (errCand) return errCand.message;
        const hit = ((candidats ?? []) as Sejour[]).find(
          (s) => clePersonne(s.joueur_id, s.entraineur_id, s.nom_libre) === cle && (!s.lettre_ligne_id || s.lettre_ligne_id === g.id),
        );
        sejourId = hit?.id ?? null;
      }

      const champs = {
        beneficiaire_type: g.beneficiaire_type,
        joueur_id: g.joueur_id,
        entraineur_id: g.entraineur_id,
        nom_libre: nom,
        date_arrivee: g.date_arrivee,
        date_depart: g.date_depart,
        type_chambre: g.type_chambre,
        prix_nuit: Number(g.prix_nuit) || 0,
        part_chambre: part,
        reference_lettre: l.reference,
        lettre_ligne_id: g.id,
        updated_at: new Date().toISOString(),
      };

      if (sejourId) {
        const up = await sb.from("app_heb_sejours").update(champs).eq("id", sejourId);
        if (up.error) return up.error.code === "23505" ? "Ce séjour existe déjà (même bénéficiaire, mêmes dates)." : up.error.message;
      } else {
        const ins = await sb
          .from("app_heb_sejours")
          .insert({ ...champs, notes: g.observations })
          .select("id")
          .single();
        if (ins.error || !ins.data) {
          return ins.error?.code === "23505" ? "Ce séjour existe déjà (même bénéficiaire, mêmes dates)." : (ins.error?.message ?? "Séjour impossible.");
        }
        sejourId = ins.data.id as string;
      }
      if (g.sejour_id !== sejourId) {
        const lien = await sb.from("app_log_lettre_lignes").update({ sejour_id: sejourId }).eq("id", g.id);
        if (lien.error) return lien.error.message;
      }
      sejours += 1;

      const presence = {
        type: g.beneficiaire_type,
        joueur_id: g.joueur_id,
        entraineur_id: g.entraineur_id,
        nom_libre: nom,
        fonction: g.beneficiaire_type === "staff" ? g.qualite || "Staff" : null,
        date_arrivee: g.date_arrivee,
        date_depart: g.date_depart,
        note: `Lettre ${l.reference}`,
        source: "lettre",
        lettre_ligne_id: g.id,
        updated_at: new Date().toISOString(),
      };
      const { data: deja } = await sb.from("app_presences").select("id").eq("lettre_ligne_id", g.id).maybeSingle();
      const pres = deja
        ? await sb.from("app_presences").update(presence).eq("id", deja.id)
        : await sb.from("app_presences").insert(presence);
      if (pres.error) return pres.error.message;
      presences += 1;
    } else {
      await sb.from("app_presences").delete().eq("lettre_ligne_id", g.id);
      if (g.sejour_id) {
        const { data: sejour } = await sb.from("app_heb_sejours").select("id, facture_id, notes").eq("id", g.sejour_id).maybeSingle();
        const protege = g.sejour_importe || Boolean(sejour?.facture_id);
        if (sejour && protege) {
          if (l.statut === "annulee" || g.statut === "annulee") {
            const marque = `[Annulé dans la lettre ${l.reference}]`;
            if (!String(sejour.notes ?? "").includes(marque)) {
              await sb
                .from("app_heb_sejours")
                .update({ notes: `${sejour.notes ?? ""} ${marque}`.trim(), updated_at: new Date().toISOString() })
                .eq("id", sejour.id);
            }
          }
        } else if (sejour) {
          const del = await sb.from("app_heb_sejours").delete().eq("id", sejour.id);
          if (del.error) return del.error.message;
          await sb.from("app_log_lettre_lignes").update({ sejour_id: null }).eq("id", g.id);
          retires += 1;
        }
      }
    }
  }

  await sb.from("app_log_journal").insert({
    lettre_id: lettreId,
    action: "synchro",
    detail: { statut: l.statut, sejours, presences, retires, via: "application" },
  });
  return null;
}
