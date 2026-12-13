/** Chevauchement de créneaux (minutes depuis minuit). */

export function timeToMinutes(heure: string): number {
  const [h, m] = heure.slice(0, 5).split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function seanceRange(dateIso: string, heure: string, dureeMinutes: number): { debut: Date; fin: Date } {
  const debut = new Date(`${dateIso}T00:00:00`);
  const mins = timeToMinutes(heure);
  debut.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  const fin = new Date(debut.getTime() + Math.max(1, dureeMinutes) * 60_000);
  return { debut, fin };
}

export function rangesOverlap(a0: Date, a1: Date, b0: Date, b1: Date): boolean {
  return a0 < b1 && b0 < a1;
}

export function addDaysISO(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y!, (m ?? 1) - 1, (d ?? 1) + delta);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}
