/** Emails autorisés à ajouter un joueur / coach depuis le formulaire séance. */
export const V3_ADMIN_EMAILS = ["s.abderrazzaq@frmt.ma"] as const;

export function v3CanAddPersonnes(email: string | null | undefined): boolean {
  const value = email?.trim().toLowerCase();
  if (!value) return false;
  return V3_ADMIN_EMAILS.some((allowed) => allowed.toLowerCase() === value);
}

export function v3CanAccessV2(email: string | null | undefined): boolean {
  return v3CanAddPersonnes(email);
}
