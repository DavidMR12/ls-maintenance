// Exports PDF de la Caisse (cahier SAF du 12/10/2026, point 4) : fiche d'une demande, liste filtrée,
// opérations journalières, récapitulatif d'un solde. Le PDF est fabriqué sur le téléphone ou l'ordinateur
// (jsPDF, chargé seulement au premier export) à partir des données déjà affichées : chacun n'exporte que
// ce qu'il a le droit de voir.
import {
  formatF, formatDate, typeDe, libelleEtat, etatDe, ETATS, COMPTES, compteDe, libelleMouvement, listeCamions,
  proformaRetenue, alerteAchatMaintenance, texteRepetition, TEXTE_ALERTE_MAINTENANCE, justificatifsManquants, enginDeLigne, doublonsRations, chauffeursDemande, libelleConcernes,
} from "../../functions/shared/caisse/index.js";
import { formatDateHeure } from "./ui";
import { NATURES_JUSTIFICATIF } from "../../functions/shared/caisse/transitions.js";

const BLEU = [30, 77, 139];
const ORANGE = [233, 122, 40];

/** Texte compatible avec la police standard du PDF (espaces insécables, emoji…) */
export const t = (s) => String(s ?? "")
  .replace(/[\u202F\u00A0]/g, " ")
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
  .replace(/[\u2013\u2014\u2212]/g, "-").replace(/\u2026/g, "...")
  .replace(/\u0152/g, "OE").replace(/\u0153/g, "oe")
  .replace(/[^\x20-\x7E\u00A1-\u00FF\n]/g, "");

// v365 (demande de David du 23/11/2026) : le petit pingouin de Wave (même dessin que src/IconeWave.jsx)
// devant toute cellule de tableau qui parle de Wave ou de mobile money.
export const estTexteWave = (s) => /\bwave\b|mobile\s*money/i.test(String(s ?? ""));
const BLEU_WAVE = [29, 196, 245];
const ORANGE_WAVE = [247, 162, 27];
/** Pingouin de Wave dessiné en vecteurs, centré sur (cx, cy), haut de `h` mm, dans une pastille blanche */
export function dessinerPingouin(doc, cx, cy, h = 3.2) {
  const k = h / 24;
  const X = (v) => cx + (v - 12) * k;
  const Y = (v) => cy + (v - 11.6) * k;
  doc.setFillColor(255, 255, 255);
  doc.circle(cx, cy, h * 0.56, "F");
  doc.setFillColor(...BLEU_WAVE);
  doc.ellipse(X(12), Y(14.2), 6.6 * k, 6.5 * k, "F");
  doc.circle(X(12), Y(7.4), 5.4 * k, "F");
  doc.setFillColor(255, 255, 255);
  doc.ellipse(X(12), Y(14.3), 3.6 * k, 5 * k, "F");
  doc.circle(X(10.2), Y(6.55), 0.95 * k, "F");
  doc.circle(X(13.8), Y(6.55), 0.95 * k, "F");
  doc.setFillColor(...ORANGE_WAVE);
  doc.triangle(X(10.9), Y(7.9), X(13.1), Y(7.9), X(12), Y(9.3), "F");
  doc.ellipse(X(9.6), Y(21.4), 1.6 * k, 0.75 * k, "F");
  doc.ellipse(X(14.4), Y(21.4), 1.6 * k, 0.75 * k, "F");
}
const PLACE_PINGOUIN = 5;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Document A4 avec en-tête (titre, date d'édition, auteur) et pieds de page numérotés */
export async function nouveauDocument(titre, sousTitre, auteur, paysage = false, rubrique = "CAISSE · DÉPENSES") {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: paysage ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const largeur = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BLEU);
  doc.rect(0, 0, largeur, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("LS LOGISTIC & TRANSPORT", 12, 9);
  doc.setFontSize(9);
  doc.setTextColor(...ORANGE);
  doc.text(t(rubrique), 12, 15);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "normal");
  doc.text(t(`Édité le ${formatDateHeure(Date.now())}${auteur ? ` par ${auteur}` : ""}`), largeur - 12, 9, { align: "right" });
  doc.setTextColor(...BLEU);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(t(titre), 12, 32);
  let y = 32;
  if (sousTitre) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(80, 80, 80);
    const lignes = doc.splitTextToSize(t(sousTitre), largeur - 24);
    doc.text(lignes, 12, 38);
    y = 38 + lignes.length * 4;
  }
  // v360 (demande de David : « vérifie les noms coupés dans les PDF ») : jamais un mot coupé en deux dans un tableau.
  // Chaque colonne reçoit au moins la largeur de son mot le plus long ; si le tableau ne tient plus dans la page,
  // la police descend par demi-points (jusqu'à 6,5) au lieu de couper les noms.
  const largeursMots = (head, body, taille, styleCols) => {
    const min = [];
    const mesurer = (ligne, gras) => {
      let col = 0;
      for (const c of ligne) {
        const span = (c && typeof c === "object" && c.colSpan) || 1;
        if (span === 1) {
          const txt = String(c && typeof c === "object" ? c.content ?? "" : c ?? "");
          const g = gras || (c && typeof c === "object" && c.styles?.fontStyle === "bold") || styleCols?.[col]?.fontStyle === "bold";
          doc.setFont("helvetica", g ? "bold" : "normal");
          doc.setFontSize(taille);
          const mot = Math.max(0, ...txt.split(/\s+/).map((m) => doc.getTextWidth(m)));
          min[col] = Math.max(min[col] || 0, mot + 1.6 * 2 + 0.6 + (estTexteWave(txt) ? PLACE_PINGOUIN : 0));
        }
        col += span;
      }
    };
    (head || []).forEach((l) => mesurer(l, true));
    body.forEach((l) => mesurer(l, false));
    return min;
  };
  const tableau = (options) => {
    const head = options.head?.map((l) => l.map(t));
    const body = options.body.map((l) => l.map((c) => (c && typeof c === "object" ? { ...c, content: t(c.content) } : t(c))));
    const marge = options.margin || { left: 12, right: 12 };
    const dispo = typeof options.tableWidth === "number" ? options.tableWidth : largeur - (marge.left ?? 12) - (marge.right ?? 12);
    const base = options.styles?.fontSize || 8.5;
    let taille = base;
    let min = largeursMots(head, body, taille, options.columnStyles);
    while (min.reduce((a, b) => a + (b || 0), 0) > dispo && taille > 6.5) {
      taille -= 0.5;
      min = largeursMots(head, body, taille, options.columnStyles);
    }
    const colonnes = { ...(options.columnStyles || {}) };
    min.forEach((m, i) => {
      if (!m) return;
      const c = { ...(colonnes[i] || {}) };
      if (typeof c.cellWidth === "number") c.cellWidth = Math.max(c.cellWidth, m);
      else c.minCellWidth = Math.max(c.minCellWidth || 0, m);
      colonnes[i] = c;
    });
    autoTable(doc, {
      startY: (doc.lastAutoTable?.finalY ?? y) + 5, margin: { left: 12, right: 12 },
      ...options,
      styles: { font: "helvetica", cellPadding: 1.6, textColor: [30, 30, 30], ...(options.styles || {}), fontSize: taille },
      headStyles: { fillColor: BLEU, textColor: 255, fontStyle: "bold", ...(options.headStyles || {}) },
      alternateRowStyles: { fillColor: [244, 247, 251], ...(options.alternateRowStyles || {}) },
      columnStyles: colonnes,
      head, body,
      didParseCell: (d) => {
        if (estTexteWave(d.cell.raw && typeof d.cell.raw === "object" ? d.cell.raw.content : d.cell.raw)) {
          const pad = d.cell.styles.cellPadding;
          const o = typeof pad === "number" ? { top: pad, right: pad, bottom: pad, left: pad } : { ...pad };
          o.left = (o.left ?? 1.6) + PLACE_PINGOUIN;
          d.cell.styles.cellPadding = o;
          d.cell.wave = true;
        }
        options.didParseCell?.(d);
      },
      didDrawCell: (d) => {
        if (d.cell.wave) {
          const ligne = d.cell.styles.fontSize * 0.3528 * (doc.getLineHeightFactor?.() || 1.15);
          const h = Math.min(4.4, ligne + 1.4);
          dessinerPingouin(doc, d.cell.x + d.cell.padding("left") - PLACE_PINGOUIN / 2 - 0.2, d.cell.y + d.cell.padding("top") + ligne / 2, h);
        }
        options.didDrawCell?.(d);
      },
    });
  };
  const section = (titreSection) => {
    let yy = (doc.lastAutoTable?.finalY ?? y) + 8;
    if (yy > doc.internal.pageSize.getHeight() - 25) { doc.addPage(); yy = 18; doc.lastAutoTable = { finalY: 12 }; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...BLEU);
    doc.text(t(titreSection.toUpperCase()), 12, yy);
    doc.lastAutoTable = { ...(doc.lastAutoTable || {}), finalY: yy - 2 };
  };
  const enregistrer = (nom) => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(120, 120, 120);
      doc.text(t(`${titre} — page ${i} / ${n}`), largeur / 2, doc.internal.pageSize.getHeight() - 7, { align: "center" });
    }
    doc.save(nom.replace(/[^\w.-]+/g, "_"));
  };
  return { doc, tableau, section, enregistrer, y };
}

/** Bandeau de couleur (état de la demande, alerte maintenance) sous le titre */
function bandeau(doc, y, texte, hex, texteNoir = false) {
  const largeur = doc.internal.pageSize.getWidth();
  doc.setFillColor(...rgb(hex));
  doc.roundedRect(12, y, largeur - 24, 7, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...(texteNoir ? [61, 46, 0] : [255, 255, 255]));
  doc.text(t(texte), 15, y + 4.8);
  return y + 9;
}

/** Fiche d'une demande : informations, montants, proformas, circuit (valideurs et dates), paiement, justificatifs, historique */
export async function exporterFicheDemande(d, { config, auteur, autres = [] }) {
  const ty = typeDe(d.type, config);
  const { doc, tableau, section, enregistrer } = await nouveauDocument(`Demande ${d.num}`, d.objet, auteur);
  let y = 42 + Math.ceil(String(d.objet || "").length / 110) * 4;
  y = bandeau(doc, y, libelleEtat(d), ETATS[etatDe(d)].couleur, etatDe(d) === "attente");
  if (alerteAchatMaintenance(d)) y = bandeau(doc, y, TEXTE_ALERTE_MAINTENANCE, "#C00000");
  doc.lastAutoTable = { finalY: y - 4 };

  const camions = listeCamions(d);
  tableau({
    theme: "plain", styles: { fontSize: 8.5, cellPadding: 1.2 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 48 } },
    body: [
      ["Nature", `${d.typeNom || ty.nom} · ${d.service} · poste : ${d.poste || ty.poste || ""}`],
      ["Site(s)", d.site], ["Date", formatDate(d.date)], ["Demande formulée par", d.demandeur?.nom || ""],
      ["Bénéficiaire des fonds", d.benef], ["Mode de paiement", d.mode || ""], ["Numéro Wave", d.wave || ((d.lignes || []).some((l) => l.wave) ? "sur chaque ligne" : "")],
      ["Exécutant du paiement", d.executantNom || ""], ["Fournisseur / prestataire", d.fournisseur || ""], chauffeursDemande(d).length && [libelleConcernes(d, chauffeursDemande(d).length), chauffeursDemande(d).join(", ")], d.posteHse && ["Poste de dépense HSE", d.posteHse],
      camions.length && ["Camion(s) / engin(s)", camions.join(", ")], d.modele && ["Véhicule", d.modele], d.cause && ["Cause", d.cause],
      d.beneficiaires?.length && ["Bénéficiaires des rations", d.beneficiaires.join(", ")],
      d.sansProforma && ["Sans proforma", d.motifSansProforma || "motif non précisé"],
      d.repetition?.achats?.length && ["Achat répété (90 jours)", `${d.repetition.achats.map(texteRepetition).join(" ; ")} — motif : ${d.repetition.motif || "non indiqué"}`],
      d.obs && ["Observations", d.obs], d.refus && ["Motif du rejet", `${d.refus.motif} (${d.refus.by?.nom || ""}, ${formatDateHeure(d.refus.at)})`],
      d.annulation && ["Annulation", `${d.annulation.motif || "sans motif"} (${d.annulation.by?.nom || ""}, ${formatDateHeure(d.annulation.at)})`],
    ].filter(Boolean),
  });

  section("Montants");
  const avecEngins = (d.lignes || []).some((l) => enginDeLigne(l));
  const vide = avecEngins ? [""] : [];
  tableau({
    head: [["Libellé", ...(avecEngins ? ["Immatriculation"] : []), "Montant"]],
    columnStyles: { [avecEngins ? 2 : 1]: { halign: "right", cellWidth: 35 }, ...(avecEngins ? { 1: { cellWidth: 38 } } : {}) },
    body: [
      ...(d.lignes || []).map((l) => [l.lib + (l.nature && !l.lib.includes(l.nature) ? ` · ${l.nature}` : "") + (l.wave ? ` · Wave ${l.wave}` : ""), ...(avecEngins ? [enginDeLigne(l)] : []), formatF(l.mt)]),
      ...(d.frais > 0 ? [["Frais de transfert", ...vide, formatF(d.frais)]] : []),
      [{ content: "Total à décaisser", styles: { fontStyle: "bold" } }, ...vide, { content: formatF(d.total), styles: { fontStyle: "bold" } }],
    ],
  });
  const doublons = doublonsRations(d, autres.filter((x) => x.id !== d.id));
  if (doublons.length) {
    section("Alerte rations");
    tableau({ body: doublons.map((m) => [m]) });
  }
  if (d.groupe?.length) {
    if (d.groupe.some((p) => p.lib)) {
      section(`Détail du transport (${d.groupe.length} ligne(s))`);
      tableau({ head: [["Libellé", "Chauffeur", "N° Wave", "Montant"]], columnStyles: { 3: { halign: "right" } },
        body: d.groupe.map((p) => [p.lib || "", p.nom, p.wave || "", formatF(p.montant)]) });
    } else {
      section(`Paiement groupé (${d.groupe.length} personnes)`);
      tableau({ head: [["Nom", "N° Wave", "Montant"]], columnStyles: { 2: { halign: "right" } }, body: d.groupe.map((p) => [p.nom, p.wave || "", formatF(p.montant)]) });
    }
  }
  if (d.proformas?.length) {
    const r = proformaRetenue(d);
    section(`Proformas (${d.proformas.length})`);
    tableau({
      head: [["Fournisseur", "Fichier", "Montant", "Retenue"]], columnStyles: { 2: { halign: "right" } },
      body: d.proformas.map((p) => [p.fournisseur, p.nom || (p.pdf ? "PDF" : "Image"), formatF(p.montant), p === r || p.retenue ? "Oui" : ""]),
    });
  }

  section("Circuit de validation");
  tableau({
    head: [["Étape", "Valideur", "Date", "Commentaire"]],
    body: [
      ...(d.circuit || []).map((e, i) => [
        `${i + 1}. ${e.label}`,
        e.fait ? e.fait.by?.nom || "" : d.statut === "attente" && i === d.etape ? "En attente" : "",
        e.fait ? formatDateHeure(e.fait.at) : "", e.fait?.note || "",
      ]),
      ["Paiement", d.paiement ? d.paiement.by?.nom || "" : "", d.paiement ? formatDateHeure(d.paiement.at) : "",
        d.paiement ? [d.paiement.mode, d.paiement.ref && `réf. ${d.paiement.ref}`].filter(Boolean).join(" · ") : ""],
    ],
  });
  // Paiement partiel (SAF, 23/10/2026) : acomptes, déjà payé, reste
  if ((d.acomptes || []).length) {
    section(`Acomptes — payé ${formatF((d.acomptes || []).reduce((x, a) => x + (Number(a.montant) || 0), 0))} · reste ${formatF(Math.max(0, (d.total || 0) - (d.acomptes || []).reduce((x, a) => x + (Number(a.montant) || 0), 0)))}`);
    tableau({ head: [["Date", "Montant", "Mode", "Référence", "Par", "Reçus"]],
      body: d.acomptes.map((a) => [String(a.date || "").split("-").reverse().join("/"), formatF(a.montant), a.mode || "", a.ref || "", a.by?.nom || "", String((a.recus || []).length)]) });
  }

  section("Justificatifs");
  const just = [
    ...(d.photos || []).map((p) => [p.label || "Photo jointe à la demande", d.demandeur?.nom || "", formatDateHeure(p.at || d.createdAt)]),
    ...(d.proformas || []).map((p, i) => [`Proforma ${i + 1} — ${p.fournisseur}`, d.demandeur?.nom || "", formatDateHeure(p.at || d.createdAt)]),
    d.paiement?.photo && ["Reçu de paiement (joint au paiement)", d.paiement.by?.nom || "", formatDateHeure(d.paiement.at)],
    ...((d.recusPaiement || []).length ? d.recusPaiement.map((r, i) => [`Reçu de paiement ${i + 1}${r.photo?.pdf ? " (PDF)" : ""}${r.note ? ` — ${r.note}` : ""}`, r.by?.nom || "", formatDateHeure(r.at)])
      : [d.recuPaiement && ["Reçu de paiement", d.recuPaiement.by?.nom || "", formatDateHeure(d.recuPaiement.at)]]),
    d.justificatif && [d.justificatif.nature ? `Pièce justificative : ${NATURES_JUSTIFICATIF[d.justificatif.nature] || d.justificatif.nature}` : "Pièce justificative", d.justificatif.by?.nom || "", formatDateHeure(d.justificatif.at)],
    d.justificatif?.photoArticles && ["Photo des articles achetés", d.justificatif.by?.nom || "", formatDateHeure(d.justificatif.at)],
    d.recu && ["Reçu (ancien format)", d.recu.by?.nom || "", formatDateHeure(d.recu.at)],
    ...justificatifsManquants(d).map((m) => [`À joindre : ${m}`, "", ""]),
  ].filter(Boolean);
  tableau({ head: [["Document", "Joint par", "Date"]], body: just.length ? just : [["Aucun justificatif", "", ""]] });

  section("Historique");
  tableau({
    head: [["Date", "Action", "Par", "Note"]],
    body: (d.histo || []).map((h) => [formatDateHeure(h.at), h.action, h.by?.nom || "", h.note || ""]),
  });
  enregistrer(`Demande_${d.num}.pdf`);
}

/** Liste de demandes (filtres de l'écran) */
export async function exporterListeDemandes(liste, { titre, filtres, auteur }) {
  const { tableau, enregistrer } = await nouveauDocument(titre, filtres, auteur, true);
  const total = liste.reduce((a, d) => a + (d.total || 0), 0);
  tableau({
    head: [["N°", "Date", "Nature", "Site", "Objet", "Bénéficiaire", "Demandeur", "Statut", "Montant"]],
    columnStyles: { 8: { halign: "right", cellWidth: 26 }, 4: { cellWidth: 60 } },
    body: [
      ...liste.map((d) => [d.num, formatDate(d.date), d.typeNom || d.type, d.site, d.objet, d.benef, d.demandeur?.nom || "", libelleEtat(d), formatF(d.total)]),
      [{ content: `${liste.length} demande(s)`, colSpan: 8, styles: { fontStyle: "bold" } }, { content: formatF(total), styles: { fontStyle: "bold", halign: "right" } }],
    ],
  });
  enregistrer(`Demandes_${titre}.pdf`);
}

/** Historique des achats de pièces (rapport d'évolution du 15/10/2026) */
export async function exporterHistoriquePieces(pieces, { filtres, auteur }) {
  const { tableau, section, enregistrer } = await nouveauDocument("Historique des achats de pièces", filtres, auteur, true);
  tableau({
    head: [["Pièce", "Achats", "Quantité", "Montant", "Dernier achat", "Dernier PU", "PU min - max", "Engins (nombre d'achats)", "Fournisseurs"]],
    body: pieces.map((p) => [p.nom, String(p.nombre), String(p.quantite), formatF(p.montant), formatDate(p.dernier), formatF(p.dernierPrix),
      `${formatF(p.prixMin)} - ${formatF(p.prixMax)}`, p.engins.map((e) => `${e.engin} (${e.n})`).join(", "), p.fournisseurs.join(", ")]),
  });
  for (const p of pieces.filter((x) => x.nombre > 1)) {
    section(`${p.nom} — ${p.nombre} achats`);
    tableau({ head: [["Date", "N°", "Immatriculation", "Qté", "PU", "Montant", "Fournisseur", "Statut"]],
      body: p.achats.map((a) => [formatDate(a.date), a.num, a.engin, String(a.qte), formatF(a.pu), formatF(a.mt), a.fournisseur, ETATS[a.etat]?.court || ""]) });
  }
  enregistrer("Historique_achats_pieces.pdf");
}

/** Liste des fournisseurs (rapport d'évolution du 15/10/2026) */
export async function exporterFournisseurs(fournisseurs, { filtres, auteur }) {
  const { tableau, enregistrer } = await nouveauDocument("Fournisseurs", filtres, auteur, true);
  tableau({
    head: [["Fournisseur", "Demandes", "Montant engagé", "Montant payé", "Dernière demande", "Natures", "Sites"]],
    columnStyles: { 2: { halign: "right" }, 3: { halign: "right" } },
    body: fournisseurs.map((f) => [f.nom, String(f.nombre), formatF(f.engage), formatF(f.paye), formatDate(f.dernier), f.types.join(", "), f.sites.join(", ")]),
  });
  enregistrer("Fournisseurs.pdf");
}

/** Opérations journalières filtrées, avec totaux */
export async function exporterOperations(ops, { periode, filtres, totaux, auteur }) {
  const titre = `Opérations du ${formatDate(periode.debut)} au ${formatDate(periode.fin)}`;
  const { tableau, enregistrer } = await nouveauDocument(titre, filtres, auteur, true);
  tableau({
    head: [["Date", "N°", "Opération", "Moyen", "Par", "Statut", "Entrée", "Sortie"]],
    columnStyles: { 6: { halign: "right" }, 7: { halign: "right" }, 2: { cellWidth: 80 } },
    body: ops.map((o) => [
      formatDateHeure(o.at), o.demande?.num || "", libelleMouvement(o), COMPTES[compteDe(o)].nom, o.par?.nom || "",
      o.d ? libelleEtat(o.d) : o.type === "appro" ? "Approvisionnement" : o.type === "solde" ? "Solde compté" : "",
      o.type === "appro" || o.type === "retour_ration" ? formatF(o.montant) : "", o.type === "paiement" ? formatF(Math.abs(o.montant)) : "",
    ]),
  });
  tableau({
    theme: "plain", columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right", fontStyle: "bold" } }, tableWidth: 90,
    body: [["Total des entrées", formatF(totaux.entrees)], ["Total des sorties", formatF(totaux.sorties)], ["Solde de la période", formatF(totaux.solde)]],
  });
  enregistrer(`Operations_${periode.debut}_${periode.fin}.pdf`);
}

/** Feuille d'émargement d'un lot de rations : rapprochement, personnes, signatures */
export async function exporterEmargement(f, { auteur }) {
  const b = f.bilan;
  const { doc, tableau, enregistrer } = await nouveauDocument(`Émargement des rations ${f.num}`, `${f.site}, du ${formatDate(f.du)} au ${formatDate(f.au)}`, auteur, false, "POINTAGE · RATIONS");
  tableau({
    theme: "plain", tableWidth: 110, columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
    body: [["Droit validé", formatF(b.droit)], ["Décaissé par la caisse", formatF(b.decaisse)], ["Reçu sur site", formatF(b.recu)], ["Distribué et signé", formatF(b.distribue)], ["Retourné à la caisse", formatF(b.retourDeclare)], ["Reste à distribuer", formatF(b.resteADistribuer)]],
  });
  tableau({
    head: [["Nom", "Jours", "Montant", "Remis le", "Par", "Signature"]],
    columnStyles: { 2: { halign: "right" }, 5: { cellWidth: 42, minCellHeight: 13 } },
    body: f.personnes.map((p) => [p.nom, String(p.jours), formatF(p.emargement?.montant ?? p.aRemettre), p.emargement ? formatDateHeure(p.emargement.at) : "Non remis", p.emargement?.par?.nom || "", ""]),
    didDrawCell: (c) => {
      const image = c.section === "body" && c.column.index === 5 ? f.personnes[c.row.index]?.emargement?.signature : null;
      if (image) doc.addImage(image, "PNG", c.cell.x + 1, c.cell.y + 1, 33, 11);
    },
  });
  enregistrer(`Emargement_${f.num}.pdf`);
}

/** Récapitulatif d'un solde : montant actuel et mouvements du compte */
export async function exporterSolde(compte, solde, mouvements, { auteur }) {
  const nom = COMPTES[compte].nom;
  const { tableau, enregistrer } = await nouveauDocument(`Récapitulatif du solde ${nom}`,
    solde ? `Solde actuel : ${formatF(solde.montant)}` : "Solde de départ non défini", auteur);
  tableau({
    head: [["Date", "N°", "Mouvement", "Par", "Montant"]], columnStyles: { 4: { halign: "right" }, 2: { cellWidth: 85 } },
    body: mouvements.map((m) => [formatDateHeure(m.at), m.demande?.num || "", libelleMouvement(m), m.par?.nom || "",
      `${m.type === "solde" ? "= " : m.montant > 0 ? "+ " : "- "}${formatF(Math.abs(m.montant))}`]),
  });
  enregistrer(`Solde_${nom}.pdf`);
}
