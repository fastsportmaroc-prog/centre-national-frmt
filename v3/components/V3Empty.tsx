export function V3Empty({
  title,
  text,
}: {
  title: string;
  text: string;
}) {
  return (
    <div className="v3-card v3-empty">
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

export function V3SchemaNotice() {
  return (
    <p className="v3-notice">
      Les tables <code>app_*</code> ne sont pas encore créées. L’affichage lit seulement les
      données existantes (terrains / réservations). Aucune table FRMT n’est modifiée.
    </p>
  );
}
