import { v3ExigerModule } from "@/v3/lib/acces.server";
import { v3CoachScope } from "@/v3/lib/coach-scope.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { V3_MODULES, v3PeutClient } from "@/v3/lib/modules";

export const dynamic = "force-dynamic";

/** « Mon profil » : identité du compte et rubriques accessibles (lecture seule). */
export default async function V3ProfilPage() {
  const acces = await v3ExigerModule("profil");
  const scope = await v3CoachScope();
  let nom: string | null = null;
  if (scope.coachId) {
    const admin = createSupabaseAdminClient();
    const { data } = await admin?.from("entraineurs").select("prenom, nom, specialite").eq("id", scope.coachId).maybeSingle() ?? { data: null };
    if (data) nom = `${data.prenom ?? ""} ${String(data.nom ?? "").toUpperCase()}`.trim();
  }
  const rubriques = V3_MODULES.filter((m) => !m.parent && !m.bientot && v3PeutClient(acces, m.code, "acces"));
  return (
    <div>
      <h1 className="v3-h1">Mon profil</h1>
      <div className="v3-card" style={{ display: "grid", gap: 8 }}>
        {nom ? <p><strong>{nom}</strong></p> : null}
        <p className="v3-muted">{acces.email}</p>
        {!scope.coachId && (scope.restreintModif || scope.restreintSuppr) ? (
          <p className="v3-muted">Compte non relié à une fiche entraîneur : demandez à l'administrateur de renseigner votre e-mail sur votre fiche.</p>
        ) : null}
        <p><strong>Rubriques accessibles</strong></p>
        <p>{rubriques.map((m) => `${m.emoji} ${m.libelle}`).join(" · ") || "Aucune"}</p>
      </div>
    </div>
  );
}
