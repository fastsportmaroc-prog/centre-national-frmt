import "@/v3/joueur.css";

/** Écran de chargement instantané : la navigation répond tout de suite, les données arrivent ensuite. */
export function JrSkeleton() {
  return (
    <div className="jr-page" aria-busy="true" aria-label="Chargement">
      <div className="jr-skel" style={{ height: 92, borderRadius: 22 }} />
      <div className="jr-grid">
        <div className="jr-skel" style={{ height: 64 }} />
        <div className="jr-skel" style={{ height: 64 }} />
      </div>
      <div className="jr-skel" style={{ height: 150 }} />
      <div className="jr-skel" style={{ height: 110 }} />
    </div>
  );
}
