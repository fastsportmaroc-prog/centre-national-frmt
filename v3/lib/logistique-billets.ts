/**
 * Lecture d'un e-mail / e-billet collé (aucune connexion à la messagerie).
 * Heuristiques robustes aux formats courants (Royal Air Maroc, Air France, Transavia, Ryanair, agences).
 * Le résultat est toujours soumis à validation manuelle.
 */

import type { LogPersonne } from "./logistique-types";

export type LogSegmentLu = {
  nomPassager: string;
  numeroVol: string;
  compagnie: string;
  dateVol: string; // ISO ou ""
  heureDepart: string;
  heureArrivee: string;
  origine: string;
  destination: string;
  pnr: string;
  sens: "aller" | "retour" | "autre";
  confiance: number; // 0..1
};

const MOIS: Record<string, number> = {
  jan: 1, janv: 1, january: 1, janvier: 1,
  feb: 2, fev: 2, fév: 2, fevr: 2, févr: 2, february: 2, fevrier: 2, février: 2,
  mar: 3, march: 3, mars: 3,
  apr: 4, avr: 4, april: 4, avril: 4,
  may: 5, mai: 5,
  jun: 6, june: 6, juin: 6,
  jul: 7, july: 7, juil: 7, juillet: 7,
  aug: 8, august: 8, aou: 8, aoû: 8, aout: 8, août: 8,
  sep: 9, sept: 9, september: 9, septembre: 9,
  oct: 10, october: 10, octobre: 10,
  nov: 11, november: 11, novembre: 11,
  dec: 12, déc: 12, december: 12, decembre: 12, décembre: 12,
};

const COMPAGNIES: Record<string, string> = {
  AT: "Royal Air Maroc", AF: "Air France", TO: "Transavia France", HV: "Transavia", FR: "Ryanair", U2: "easyJet",
  IB: "Iberia", VY: "Vueling", TK: "Turkish Airlines", EK: "Emirates", QR: "Qatar Airways", LH: "Lufthansa",
  BA: "British Airways", SN: "Brussels Airlines", TU: "Tunisair", AH: "Air Algérie", MS: "EgyptAir", ET: "Ethiopian Airlines",
  TS: "Air Transat", AC: "Air Canada", LX: "Swiss", OS: "Austrian Airlines", AZ: "ITA Airways", UA: "United Airlines", DL: "Delta", AA: "American Airlines", WS: "WestJet",
  KL: "KLM", TP: "TAP Air Portugal", UX: "Air Europa", "3O": "Air Arabia Maroc", W6: "Wizz Air", SV: "Saudia", EY: "Etihad",
};

/** Aéroports marocains : un vol qui y arrive est un « aller » (arrivée au Centre), qui en part un « retour ». */
const MAROC = new Set(["CMN", "RBA", "RAK", "FEZ", "TNG", "AGA", "OUD", "NDR", "ESU", "TTU", "VIL", "ERH", "OZZ", "EUN", "AHU"]);
const IATA_CONNUS = new Set([...MAROC, "CDG", "ORY", "LYS", "MRS", "NCE", "TLS", "BOD", "NTE", "MAD", "BCN", "AGP", "LIS", "OPO", "FCO", "MXP",
  "BRU", "AMS", "FRA", "MUC", "LHR", "LGW", "IST", "DXB", "DOH", "JFK", "YUL", "GVA", "ZRH", "TUN", "ALG", "CAI", "ADD", "DKR", "ABJ", "LOS", "JNB", "BER"]);

function iso(y: number, m: number, d: number): string {
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function datesDans(t: string, anneeParDefaut: number): string[] {
  const out: string[] = [];
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push(iso(+m[1]!, +m[2]!, +m[3]!));
  for (const m of t.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/g)) out.push(iso(+m[3]!, +m[2]!, +m[1]!));
  for (const m of t.matchAll(/\b(\d{1,2})\s*(?:er)?\s*([A-Za-zéûÉÛ]{3,9})\.?\s*(\d{2,4})?\b/g)) {
    const mois = MOIS[m[2]!.toLowerCase()];
    if (mois) out.push(iso(m[3] ? +m[3] : anneeParDefaut, mois, +m[1]!));
  }
  return out.filter(Boolean);
}

function heuresDans(t: string): string[] {
  return [...t.matchAll(/\b([01]?\d|2[0-3])[:hH]([0-5]\d)\b/g)].map((m) => `${m[1]!.padStart(2, "0")}:${m[2]}`);
}

function aeroportsDans(t: string): string[] {
  const res: string[] = [];
  for (const m of t.matchAll(/\(([A-Z]{3})\)|\b([A-Z]{3})\b/g)) {
    const code = (m[1] ?? m[2])!;
    if (IATA_CONNUS.has(code)) res.push(code);
  }
  return res;
}

function nomsPassagers(texte: string): string[] {
  const noms = new Set<string>();
  const motifs = [
    /(?:[Pp]assagers?|PASSAGERS?|[Pp]assengers?|PASSENGERS?|[Vv]oyageurs?|[Tt]ravell?ers?|[Nn]om du passager|[Pp]assenger [Nn]ame)[ \t]*[:\-]?[ \t]*((?:M(?:R|RS|S|ISS|LLE|ME)\.?\s+)?[A-ZÀ-Ü][A-ZÀ-Ü' -]{2,}(?:\/[A-ZÀ-Ü' -]{2,})?)/g,
    /\b([A-Z][A-Z' -]{1,30}\/[A-Z][A-Z' -]{1,30})(?:\s+(?:MR|MRS|MS|MISS|M|MME|MLLE))?\b/g, // NOM/PRENOM MR
    /\b(?:MR|MRS|MS|M\.|MME|MLLE)[ \t]+([A-Z][A-Za-zÀ-ÿ' -]{2,40})/g,
  ];
  for (const re of motifs) for (const m of texte.matchAll(re)) noms.add(m[1]!.replace(/\s+/g, " ").trim());
  return [...noms]
    .map((n) => {
      const nom = n.replace(/^(MR|MRS|MS|MISS|MLLE|MME|M)\.?\s+/i, "").replace(/\s+(MR|MRS|MS|MISS|M|MME|MLLE)$/i, "");
      if (nom.includes("/")) {
        const [famille, prenom] = nom.split("/");
        return `${prenom!.trim()} ${famille!.trim()}`;
      }
      return nom;
    })
    .filter((n) => n.length >= 4 && !/^(BOOKING|RESERVATION|REFERENCE|TICKET|FLIGHT|VOL)\b/i.test(n));
}

export function logAnalyserEmailBillet(texte: string, anneeParDefaut = new Date().getFullYear()): LogSegmentLu[] {
  const brut = texte.replace(/\r/g, "");
  const pnr =
    brut.match(/(?:PNR|booking (?:reference|ref)|r[ée]f[ée]rence (?:de )?(?:r[ée]servation|dossier)|record locator|code de r[ée]servation|confirmation)\s*(?:no\.?|n°|number)?\s*[:#]?\s*([A-Z0-9]{6})\b/i)?.[1]?.toUpperCase() ?? "";
  const passagers = nomsPassagers(brut);
  const segments: LogSegmentLu[] = [];
  const lignes = brut.split("\n");
  const vus = new Set<string>();

  lignes.forEach((ligne, i) => {
    for (const m of ligne.matchAll(/\b([A-Z][A-Z0-9]|[A-Z0-9][A-Z])\s?(\d{2,4})\b/g)) {
      const code = m[1]!.toUpperCase();
      if (!COMPAGNIES[code]) continue;
      const vol = `${code}${m[2]}`;
      // contexte : la ligne du vol et les 3 suivantes (format « tableau » des e-billets)
      // contexte : la ligne du vol et les 2 suivantes (jusqu'au vol suivant) ; à défaut, la ligne précédente
      let finCtx = i + 1;
      while (finCtx < Math.min(lignes.length, i + 3) && !/\b([A-Z][A-Z0-9]|[A-Z0-9][A-Z])\s?\d{2,4}\b/.test(lignes[finCtx]!.replace(/\b\d{1,2}\s*[A-Za-z]{3}\b/g, ""))) finCtx++;
      const ctx = lignes.slice(i, finCtx).join(" ");
      const avant = lignes[i - 1] ?? "";
      const dates = datesDans(ctx, anneeParDefaut).concat(datesDans(avant, anneeParDefaut));
      const heures = heuresDans(ctx);
      const aero = aeroportsDans(ctx).concat(aeroportsDans(avant));
      const cle = `${vol}|${dates[0] ?? ""}`;
      if (vus.has(cle)) continue;
      vus.add(cle);
      const origine = aero[0] ?? "";
      const destination = aero.find((a) => a !== origine) ?? "";
      const sens: LogSegmentLu["sens"] = MAROC.has(destination) && !MAROC.has(origine) ? "aller" : MAROC.has(origine) && !MAROC.has(destination) ? "retour" : "autre";
      let confiance = 0.3;
      if (dates[0]) confiance += 0.25;
      if (origine && destination) confiance += 0.2;
      if (heures[0]) confiance += 0.1;
      if (passagers[0]) confiance += 0.1;
      if (pnr) confiance += 0.05;
      segments.push({
        nomPassager: passagers[0] ?? "",
        numeroVol: vol,
        compagnie: COMPAGNIES[code] ?? "",
        dateVol: dates[0] ?? "",
        heureDepart: heures[0] ?? "",
        heureArrivee: heures[1] ?? "",
        origine,
        destination,
        pnr,
        sens,
        confiance: Math.min(1, confiance),
      });
    }
  });

  // plusieurs passagers sur un même dossier : un segment par passager
  if (passagers.length > 1) {
    return passagers.flatMap((p) => segments.map((s) => ({ ...s, nomPassager: p })));
  }
  return segments;
}

function normaliser(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Rapproche le nom lu sur le billet d'une fiche joueur / coach (tous les mots du nom de famille + prénom). */
export function logRapprocherPersonne(nomLu: string, personnes: LogPersonne[]): LogPersonne | null {
  const mots = normaliser(nomLu).split(" ").filter((m) => m.length > 1);
  if (!mots.length) return null;
  let meilleur: { p: LogPersonne; score: number } | null = null;
  for (const p of personnes) {
    const cible = normaliser(`${p.prenom} ${p.nomFamille}`).split(" ");
    const communs = mots.filter((m) => cible.includes(m)).length;
    const score = communs / Math.max(mots.length, cible.length);
    if (communs >= 2 && (!meilleur || score > meilleur.score)) meilleur = { p, score };
  }
  return meilleur?.p ?? null;
}


// ---------------------------------------------------------------------------
// Mails Zalagh Voyages (transferts + « Travel Document » Amadeus)
// ---------------------------------------------------------------------------

export type LogInfosBillet = {
  /** Prix TTC lu en haut du mail (« Prix TTC : 22440.00 dhs »). */
  prixTtc: number | null;
  prixParPersonne: boolean;
  devise: string | null;
  /** Billets émis : section « BILLET D'AVION » (BILLET: AT/ETKT 147 9255848092 POUR NOM/PRENOM). */
  billets: { compagnie: string; numero: string; passager: string }[];
  emis: boolean;
};

export function logExtraireInfosBillet(texte: string): LogInfosBillet {
  const brut = texte.replace(/\r/g, "");
  const px = brut.match(/Prix\s+(?:TTC|TC)(\s+par\s+personne)?\s*:?\s*(\d[\d ]*(?:[.,]\d{1,2})?)\s*(dhs?|mad|eur|€|chf|usd)?/i);
  let prixTtc: number | null = null;
  if (px?.[2]) {
    const v = Number(px[2].replace(/\s/g, "").replace(",", "."));
    prixTtc = Number.isFinite(v) && v > 0 ? v : null;
  }
  const devRaw = (px?.[3] ?? "").toLowerCase();
  const devise = prixTtc == null ? null : devRaw.startsWith("dh") || devRaw === "mad" || !devRaw ? "MAD" : devRaw === "€" ? "EUR" : devRaw.toUpperCase();

  const billets: LogInfosBillet["billets"] = [];
  for (const m of brut.matchAll(/BILLET\s*:\s*([A-Z0-9]{2})\/ETKT\s+(\d{3})\s+(\d{10})[^\n]*?POUR\s+([^\n]+)/gi)) {
    billets.push({ compagnie: m[1]!.toUpperCase(), numero: `${m[2]} ${m[3]}`, passager: m[4]!.replace(/\s+/g, " ").trim() });
  }
  return { prixTtc, prixParPersonne: Boolean(px?.[1]), devise, billets, emis: billets.length > 0 };
}

/** Passager réellement concerné par le mail : ligne « POUR NOM/PRENOM » du billet, sinon début de l'objet. Retourne « PRÉNOM NOM ». */
export function logPassagerCible(sujet: string, infos: LogInfosBillet): string {
  const brut = infos.billets[0]?.passager ?? sujet.replace(/^\s*(?:(?:fwd|tr|re|siege)\s*:\s*)+/i, "");
  const m = brut.match(/^([A-Z][A-Z' -]{1,30})\/([A-Z][A-Z' -]{1,30}?)(?:\s+(?:MR|MRS|MS|MISS|MME|MLLE|M))?(?=\s|$)/);
  if (!m) return "";
  return `${m[2]!.trim()} ${m[1]!.trim()}`;
}

const PAYS_MAROC = "MA";
const VILLES_IATA: Record<string, string> = {
  CASABLANCA: "CMN", RABAT: "RBA", MARRAKECH: "RAK", FES: "FEZ", FEZ: "FEZ", TANGER: "TNG", TANGIER: "TNG", AGADIR: "AGA", OUJDA: "OUD",
  GENEVA: "GVA", GENEVE: "GVA", ZURICH: "ZRH", PARIS: "CDG", LYON: "LYS", MARSEILLE: "MRS", NICE: "NCE", MADRID: "MAD", BARCELONA: "BCN",
  MONTREAL: "YUL", "PUNTA CANA": "PUJ", MIAMI: "MIA", "LOS ANGELES": "LAX", "SAN FRANCISCO": "SFO", BRUSSELS: "BRU", AMSTERDAM: "AMS",
  ISTANBUL: "IST", DUBAI: "DXB", DOHA: "DOH", LONDON: "LHR", LISBON: "LIS", ROME: "FCO", MILAN: "MXP", NANTES: "NTE", LEIPZIG: "LEI",
};

/** Complète origine / destination / sens à partir des lignes « DEPART: VILLE, CC (…) » et « ARRIVEE: VILLE, CC (…) » du format Amadeus. */
export function logCompleterSegmentAmadeus(texte: string, seg: LogSegmentLu): LogSegmentLu {
  const lignes = texte.replace(/\r/g, "").split("\n");
  const idx = lignes.findIndex((l) => new RegExp(`VOL\\s+${seg.numeroVol.slice(0, 2)}\\s*${seg.numeroVol.slice(2)}\\b`).test(l));
  if (idx < 0) return seg;
  const bloc = lignes.slice(idx, idx + 8).join("\n");
  const dep = bloc.match(/DEPART\s*:\s*([^,\n]+),\s*([A-Z]{2})\b/);
  const arr = bloc.match(/ARRIVEE\s*:\s*([^,\n]+),\s*([A-Z]{2})\b/);
  if (!dep || !arr) return seg;
  const origine = seg.origine || VILLES_IATA[dep[1]!.trim()] || "";
  const destination = seg.destination || VILLES_IATA[arr[1]!.trim()] || "";
  const depMa = dep[2] === PAYS_MAROC;
  const arrMa = arr[2] === PAYS_MAROC;
  const sens: LogSegmentLu["sens"] = arrMa && !depMa ? "aller" : depMa && !arrMa ? "retour" : seg.sens;
  const hDep = bloc.match(/DEPART\s*:[^\n]*?\b(\d{2}:\d{2})\s*$/m)?.[1] ?? "";
  const hArr = bloc.match(/ARRIVEE\s*:[^\n]*?\b(\d{2}:\d{2})\s*$/m)?.[1] ?? "";
  return {
    ...seg,
    origine,
    destination,
    sens,
    heureDepart: hDep || seg.heureDepart,
    heureArrivee: hArr || seg.heureArrivee,
    confiance: Math.min(1, seg.confiance + (origine && destination ? 0.1 : 0)),
  };
}

/** Référence de dossier des mails Zalagh / Amadeus : « REF. DE DOSSIER: 7DS25K ». */
export function logDossierZalagh(texte: string): string {
  return texte.match(/REF\.?\s+DE\s+DOSSIER\s*:\s*([A-Z0-9]{6})\b/i)?.[1]?.toUpperCase() ?? "";
}
