import { V3Empty } from "@/v3/components/V3Empty";

export default function V3AucunAccesPage() {
  return (
    <div>
      <h1 className="v3-h1">Bienvenue</h1>
      <V3Empty title="Aucune rubrique attribuée" text="Votre compte est actif, mais aucun accès ne lui a encore été donné. Contactez l'administrateur du Centre National." />
    </div>
  );
}
