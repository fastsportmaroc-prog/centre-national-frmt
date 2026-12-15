/** Emails autorisés à ajouter un joueur / coach depuis le formulaire séance. */
export const V3_ADMIN_EMAILS = ["s.abderrazzaq@frmt.ma", "m.aitbarhouch@frmt.ma"] as const;

/** Accès à l'ancienne V2 : réservé à s.abderrazzaq. */
const V3_V2_EMAILS = ["s.abderrazzaq@frmt.ma"] as const;

const norm = (email: string | null | undefined) => email?.trim().toLowerCase() ?? "";

export function v3CanAddPersonnes(email: string | null | undefined): boolean {
  const value = norm(email);
  if (!value) return false;
  return V3_ADMIN_EMAILS.some((allowed) => allowed.toLowerCase() === value);
}

export function v3CanAccessV2(email: string | null | undefined): boolean {
  const value = norm(email);
  if (!value) return false;
  return V3_V2_EMAILS.some((allowed) => allowed.toLowerCase() === value);
}

/** Page Paramètres (comptes et autorisations) : réservée à s.abderrazzaq. */
export function v3EstProprietaire(email: string | null | undefined): boolean {
  return v3CanAccessV2(email);
}
