import { getSupabaseServerDataClient } from "@/lib/supabase/data-client.server";

/** Rendez-vous de soins du joueur : date, heure, durée seulement (aucune donnée médicale). Séances sportives inchangées. */
export async function SoinsKineJoueur() {
  let rdvs: { id: string; date_rdv: string; heure_debut: string; duree_minutes: number; statut: string }[] = [];
  try {
    const supabase = await getSupabaseServerDataClient();
    const { data } = await supabase.rpc("app_jr_mes_rdv_kine");
    rdvs = (data ?? []) as typeof rdvs;
  } catch {
    return null;
  }
  if (!rdvs.length) return null;
  return (
    <section className="v3-card" style={{ margin: "12px 0", display: "grid", gap: 6 }}>
      <p><strong>🩺 Mes soins kiné</strong></p>
      {rdvs.map((r) => (
        <p key={r.id} className="v3-seance-meta">
          {new Date(`${r.date_rdv}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} · {String(r.heure_debut).slice(0, 5)} · {r.duree_minutes} min{r.statut === "effectue" ? " · effectué" : ""}
        </p>
      ))}
    </section>
  );
}
