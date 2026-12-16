import "server-only";

import { jsPDF } from "jspdf";
import { LETTER_FOOTER_LINES } from "@/lib/letters/letter-content";
import {
  drawLettreCachet,
  drawLettreLogoHeader,
  drawLettrePageFrame,
  LETTER_FOOTER_ZONE_MM,
  LETTER_SIGNATURE_BLOCK_MM,
} from "@/lib/letters/letter-layout";
import { loadLettrePrintAssets } from "@/lib/letters/load-letter-assets.server";
import {
  logDateLongue,
  logDH,
  logMontantLigne,
  logNuits,
  type LogEtablissement,
  type LogLettre,
} from "./logistique-types";

/**
 * Lettre officielle d'hébergement — modèle FRMT (logo, double filet vert/rouge, pied de page Casablanca/Rabat,
 * signature et cachet). Plusieurs personnes avec des dates différentes dans une seule lettre.
 * Les informations financières ne sont imprimées que si la lettre le demande (afficherTarifs).
 */

const MARGIN = 20;
const LINE = 5.5;
const BODY_TOP = 40;

function frDateTexte(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const mois = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  return `${d === 1 ? "1er" : d} ${mois[(m ?? 1) - 1]} ${y}`;
}

function frDateTableau(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function bodyBottom(pageH: number): number {
  return pageH - LETTER_FOOTER_ZONE_MM - 6;
}

function nouvellePage(doc: jsPDF, pageW: number, pageH: number): number {
  doc.addPage();
  drawLettrePageFrame(doc, pageW, pageH);
  return BODY_TOP;
}

function paragraphe(doc: jsPDF, text: string, y: number, maxW: number, pageW: number, pageH: number): number {
  const lines = doc.splitTextToSize(text, maxW) as string[];
  for (const line of lines) {
    if (y + LINE > bodyBottom(pageH)) y = nouvellePage(doc, pageW, pageH);
    doc.text(line, MARGIN, y);
    y += LINE;
  }
  return y + 2.5;
}

function piedDePage(doc: jsPDF, pageW: number, pageH: number) {
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    const y0 = pageH - LETTER_FOOTER_ZONE_MM + 2;
    const colW = (pageW - MARGIN * 2) / 2 - 4;
    const bloc = (x: number, label: string, lines: string[]) => {
      doc.setFontSize(6.5);
      doc.setFont("times", "bold");
      doc.setTextColor(0, 98, 51);
      doc.text(label, x, y0);
      doc.setFont("times", "normal");
      doc.setTextColor(40, 40, 40);
      let y = y0 + 3.2;
      for (const line of lines) {
        doc.text(line, x, y, { maxWidth: colW });
        y += 3.1;
      }
    };
    bloc(MARGIN, LETTER_FOOTER_LINES.casablanca.label, LETTER_FOOTER_LINES.casablanca.lines);
    bloc(pageW / 2 + 2, LETTER_FOOTER_LINES.rabat.label, LETTER_FOOTER_LINES.rabat.lines);
    doc.setDrawColor(0, 98, 51);
    doc.setLineWidth(0.3);
    doc.line(pageW / 2, y0 - 2, pageW / 2, pageH - 10);
    if (total > 1) {
      doc.setFontSize(7);
      doc.setTextColor(110, 110, 110);
      doc.text(`${p}/${total}`, pageW - 13, pageH - 11, { align: "right" });
    }
  }
}

export type LogPdfOptions = { signatureNom: string; signatureTitre: string };

export function genererLettreHebergementPdf(
  lettre: LogLettre,
  etablissement: LogEtablissement | null,
  opts: LogPdfOptions
): Uint8Array {
  const assets = loadLettrePrintAssets();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const maxW = pageW - MARGIN * 2;
  const lignes = lettre.lignes.filter((l) => l.statut === "active");

  drawLettrePageFrame(doc, pageW, pageH);
  let y = drawLettreLogoHeader(doc, pageW, assets.logo?.base64 ?? null, assets.logo?.format ?? "PNG");

  doc.setFont("times", "normal");
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(`Rabat, le ${frDateTexte(lettre.dateLettre)}`, pageW - MARGIN, 18, { align: "right" });
  doc.setFontSize(9.5);
  doc.setTextColor(70, 70, 70);
  doc.text(`Réf. : ${lettre.reference}`, pageW - MARGIN, 24, { align: "right" });
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(11);
  y = Math.max(y, 30) + 6;

  // Destinataire
  const dest = (etablissement?.destinataire || etablissement?.nom || "CLUB DE L'AGRICULTURE").toUpperCase();
  doc.setFont("times", "bold");
  const destLines = doc.splitTextToSize(`A L'ATTENTION DE LA DIRECTION DU ${dest}`, maxW - 8) as string[];
  doc.text(destLines, pageW / 2, y, { align: "center" });
  y += destLines.length * LINE + 7;

  // Objet souligné
  const objet = `Objet : ${lettre.objet?.trim() || "Réservation d'hébergement – Centre National de Tennis"}`;
  doc.setDrawColor(0, 0, 0);
  for (const line of doc.splitTextToSize(objet, maxW) as string[]) {
    doc.text(line, MARGIN, y);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, y + 0.8, MARGIN + doc.getTextWidth(line), y + 0.8);
    y += LINE;
  }
  y += 4;

  doc.setFont("times", "normal");
  doc.text("Monsieur,", MARGIN, y);
  y += LINE + 2;
  y = paragraphe(
    doc,
    lignes.length > 1
      ? "Dans le cadre des activités du Centre National de Tennis, la Fédération Royale Marocaine de Tennis a l'honneur de vous demander de bien vouloir réserver l'hébergement des personnes ci-après désignées, aux dates indiquées pour chacune d'elles :"
      : "Dans le cadre des activités du Centre National de Tennis, la Fédération Royale Marocaine de Tennis a l'honneur de vous demander de bien vouloir réserver l'hébergement de la personne ci-après désignée, aux dates indiquées :",
    y,
    maxW,
    pageW,
    pageH
  );

  // Tableau
  const tarifs = lettre.afficherTarifs;
  const cols = tarifs
    ? [
        { t: "N°", w: 7 },
        { t: "Nom et prénom", w: 40 },
        { t: "Qualité", w: 25 },
        { t: "Arrivée", w: 18 },
        { t: "Départ", w: 18 },
        { t: "Nuitées", w: 13 },
        { t: "Chambre", w: 21 },
        { t: "Montant", w: maxW - 142 },
      ]
    : [
        { t: "N°", w: 9 },
        { t: "Nom et prénom", w: 55 },
        { t: "Qualité", w: 30 },
        { t: "Arrivée", w: 21 },
        { t: "Départ", w: 21 },
        { t: "Nuitées", w: 15 },
        { t: "Chambre", w: maxW - 151 },
      ];
  const taille = tarifs ? 9 : 9.5;
  const enTete = (yy: number) => {
    doc.setFillColor(232, 243, 236);
    doc.setDrawColor(0, 98, 51);
    doc.setLineWidth(0.2);
    doc.rect(MARGIN, yy, maxW, 7, "FD");
    doc.setFont("times", "bold");
    doc.setFontSize(taille);
    doc.setTextColor(0, 70, 36);
    let x = MARGIN;
    for (const c of cols) {
      doc.text(c.t, x + 1.5, yy + 4.8);
      x += c.w;
    }
    doc.setTextColor(0, 0, 0);
    return yy + 7;
  };
  if (y + 20 > bodyBottom(pageH)) y = nouvellePage(doc, pageW, pageH);
  y = enTete(y);
  doc.setFont("times", "normal");
  doc.setFontSize(taille);
  let totalNuits = 0;
  let totalMontant = 0;
  lignes.forEach((l, i) => {
    const nuits = logNuits(l.dateArrivee, l.dateDepart);
    const montant = logMontantLigne(l);
    totalNuits += nuits;
    totalMontant += montant;
    const nom = `${l.nomFamille.toUpperCase()} ${l.prenom}`.trim() || l.nom;
    const nomLines = doc.splitTextToSize(nom, cols[1]!.w - 3) as string[];
    const qualLines = doc.splitTextToSize(l.qualite || (l.beneficiaireType === "joueur" ? "Joueur" : "Staff"), cols[2]!.w - 3) as string[];
    const h = Math.max(nomLines.length, qualLines.length) * 4.4 + 3;
    if (y + h > bodyBottom(pageH)) {
      y = nouvellePage(doc, pageW, pageH);
      y = enTete(y);
      doc.setFont("times", "normal");
      doc.setFontSize(taille);
    }
    if (i % 2 === 1) {
      doc.setFillColor(248, 250, 249);
      doc.rect(MARGIN, y, maxW, h, "F");
    }
    const cells = [
      [String(i + 1)],
      nomLines,
      qualLines,
      [frDateTableau(l.dateArrivee)],
      [frDateTableau(l.dateDepart)],
      [String(nuits)],
      [l.typeChambre === "double" ? "Double" : "Individuelle"],
      ...(tarifs ? [[logDH(montant)]] : []),
    ];
    let x = MARGIN;
    cells.forEach((c, ci) => {
      doc.setFont("times", ci === 1 ? "bold" : "normal");
      if (tarifs && ci === 7) doc.text(c, x + cols[ci]!.w - 1.5, y + 4.6, { align: "right" });
      else doc.text(c, x + 1.5, y + 4.6);
      x += cols[ci]!.w;
    });
    doc.setDrawColor(210, 220, 214);
    doc.setLineWidth(0.15);
    doc.line(MARGIN, y + h, MARGIN + maxW, y + h);
    y += h;
  });
  doc.setDrawColor(0, 98, 51);
  doc.setLineWidth(0.2);
  doc.line(MARGIN, y, MARGIN + maxW, y);
  y += 6;

  doc.setFontSize(11);
  doc.setFont("times", "normal");
  const nbInd = lignes.filter((l) => l.typeChambre === "individuelle").length;
  const nbDbl = lignes.filter((l) => l.typeChambre === "double").length;
  const chambres = [
    nbInd ? `${nbInd} chambre${nbInd > 1 ? "s" : ""} individuelle${nbInd > 1 ? "s" : ""}` : "",
    nbDbl ? `${nbDbl} place${nbDbl > 1 ? "s" : ""} en chambre double` : "",
  ]
    .filter(Boolean)
    .join(" et ");
  y = paragraphe(
    doc,
    `Soit un total de ${totalNuits} nuitée${totalNuits > 1 ? "s" : ""} (${chambres})${tarifs ? `, pour un montant prévisionnel de ${logDH(totalMontant)}` : ""}.`,
    y,
    maxW,
    pageW,
    pageH
  );

  if (lettre.observations?.trim()) {
    doc.setFont("times", "bold");
    y = paragraphe(doc, "Observations :", y, maxW, pageW, pageH) - 2.5;
    doc.setFont("times", "normal");
    y = paragraphe(doc, lettre.observations.trim(), y, maxW, pageW, pageH);
  }

  y = paragraphe(
    doc,
    "Nous vous saurions gré de bien vouloir nous adresser la facture correspondante, établie sur la base de la présente lettre.",
    y,
    maxW,
    pageW,
    pageH
  );
  y = paragraphe(
    doc,
    "En restant à votre disposition, veuillez agréer, Monsieur, l'expression de nos salutations distinguées.",
    y,
    maxW,
    pageW,
    pageH
  );

  // Signature + cachet
  const footerTop = pageH - LETTER_FOOTER_ZONE_MM;
  const blockH = LETTER_SIGNATURE_BLOCK_MM;
  let top = y + 4;
  if (top + blockH > footerTop - 2) {
    nouvellePage(doc, pageW, pageH);
    top = BODY_TOP + 10;
  }
  const sigX = pageW - MARGIN;
  drawLettreCachet(doc, sigX - 64, top + blockH * 0.48, 22, assets.cachet?.base64 ?? null, assets.cachet?.format ?? "JPEG", { w: 56, h: 44 });
  doc.setFont("times", "normal");
  doc.setFontSize(11);
  doc.text(opts.signatureTitre, sigX, top + blockH - 14, { align: "right" });
  doc.setFont("times", "bold");
  doc.text(opts.signatureNom, sigX, top + blockH - 8, { align: "right" });

  piedDePage(doc, pageW, pageH);
  return new Uint8Array(doc.output("arraybuffer"));
}

export function logNomFichierLettre(lettre: LogLettre): string {
  return `Lettre_hebergement_${lettre.reference}_${logDateLongue(lettre.dateLettre).replace(/\s+/g, "_")}.pdf`
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]/g, "_");
}
