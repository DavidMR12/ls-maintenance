// Correction d'une journée de ration après paiement (cahier V1.1, §18, COR-01, COR-05, REC26) : logique pure.
// Aucune réécriture : ni le lot, ni le paiement, ni la journée du Pointage ne changent ; la correction est un ajustement lié.
// Le nouveau montant est celui du barème à la date de la journée (plein, réduit ou rien), jamais un montant libre.
// Tant qu'une correction attend, la remise de la personne est bloquée (remise.js). Une baisse validée avant sa signature se déduit de ce
// qu'elle recevra. Complément : mini-lot et demande de Caisse, avec tout le circuit puis remise signée. Trop payé : remboursement confirmé par la caisse,
// ou abandon motivé par la Direction ; rien n'est retenu d'office sur un salaire ou un lot suivant (§27).
import { baremeDu } from "./index.js";

const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const nettoyer = (t, max = 300) => String(t || "").replace(/\s+/g, " ").trim().slice(0, max);

export const ETATS_AJUSTEMENT = {
  proposee: "À décider par la Finance",
  complement: "Validée : complément envoyé en Caisse",
  deduite: "Validée : déduite de la remise",
  a_rembourser: "Validée : à rembourser",
  rembourse: "Remboursée",
  abandonne: "Remboursement abandonné par la Direction",
  refusee: "Refusée",
};
const COMPTE_DANS_LE_MONTANT = ["complement", "deduite", "a_rembourser", "rembourse", "abandonne"];
const OUVERTS = ["proposee", "a_rembourser"];
export const VALEURS = { plein: "Montant plein", reduit: "Montant réduit", zero: "Aucune ration" };

/** Un complément rejeté ou annulé en Caisse n'a rien changé : `rejete` est posé à la lecture, d'après la demande */
const compte = (a) => COMPTE_DANS_LE_MONTANT.includes(a.etat) && !a.rejete;
const memeLigne = (a, date, cle) => a.date === date && a.cle === cle;

/** Montant de la journée, corrections déjà validées comprises */
export const montantActuel = (ligne, ajustements = []) =>
  (Number(ligne.montant) || 0) + ajustements.filter((a) => memeLigne(a, ligne.date, ligne.cle) && compte(a)).reduce((s, a) => s + a.ecart, 0);

export function montantDeValeur(valeur, date, baremes) {
  const b = baremeDu(date, baremes);
  if (!b) throw new Error("Aucun barème à cette date.");
  if (!(valeur in VALEURS)) throw new Error("Choisissez le nouveau montant.");
  return { plein: b.plein, reduit: b.reduit, zero: 0 }[valeur];
}

/** Proposition : sur un lot déjà payé, journée réellement payée, une seule correction ouverte par journée */
export function proposerAjustement(lot, ajustements, v, { paye, baremes, now, par }) {
  if (lot.complementDe) throw new Error("Corrigez la journée dans son lot d'origine.");
  if (!(paye > 0)) throw new Error("Ce lot n'est pas encore payé : corrigez la journée avant le paiement.");
  const ligne = (lot.lignes || []).find((l) => l.date === v.date && l.cle === v.cle);
  if (!ligne) throw new Error("Cette journée n'est pas dans le lot.");
  if ((lot.remise?.cloture?.nonRemis || []).some((p) => p.cle === v.cle)) throw new Error("Cette personne n'a rien reçu : sa journée est revenue au calcul, faites un nouveau lot.");
  if (ajustements.some((a) => memeLigne(a, v.date, v.cle) && OUVERTS.includes(a.etat))) throw new Error("Une correction est déjà ouverte sur cette journée.");
  const motif = nettoyer(v.motif);
  if (motif.length < 4) throw new Error("Indiquez le motif de la correction.");
  const avant = montantActuel(ligne, ajustements);
  const apres = montantDeValeur(v.valeur, v.date, baremes);
  if (apres === avant) throw new Error(`La journée vaut déjà ${f(avant)}.`);
  return {
    lot: lot.id, lotNum: lot.num, demande: lot.demande, site: lot.site, date: ligne.date, cle: ligne.cle, nom: ligne.nom, poste: ligne.poste, engin: ligne.engin || "",
    avant, apres, ecart: apres - avant, valeur: v.valeur, motif, preuve: v.preuve || null, demandeur: par, at: now, etat: "proposee",
    histo: [{ at: now, par, action: "Proposée", note: motif }],
  };
}

/** Décision de la Finance : jamais par la personne qui a proposé */
export function deciderAjustement(a, decision, { now, par, motif = "", emarge = true }) {
  if (a.etat !== "proposee") throw new Error("Cette correction a déjà été décidée.");
  if (a.demandeur?.uid === par.uid) throw new Error("Vous ne pouvez pas décider votre propre correction.");
  const note = nettoyer(motif);
  if (decision === "refuser") {
    if (note.length < 4) throw new Error("Indiquez le motif du refus.");
    return { ...a, etat: "refusee", decision: { at: now, par, motif: note }, histo: [...a.histo, { at: now, par, action: "Refusée", note }] };
  }
  if (decision !== "valider") throw new Error("Décision inconnue.");
  const etat = a.ecart > 0 ? "complement" : emarge ? "a_rembourser" : "deduite";
  return { ...a, etat, decision: { at: now, par, motif: note }, histo: [...a.histo, { at: now, par, action: "Validée", note }] };
}

/** Mini-lot du complément : même circuit, même remise signée que tout lot */
export const lotDuComplement = (a, { id, num, demande, now, par }) => ({
  id, num, site: a.site, du: a.date, au: a.date, complementDe: a.lotNum, ajustement: a.id, demande, par, at: now, total: a.ecart, nbAConfirmer: 0, nbSansDroit: 0,
  lignes: [{ date: a.date, cle: a.cle, nom: a.nom, poste: a.poste, engin: a.engin || "Pas de camion", situation: "", montant: a.ecart, raison: `Correction de ${a.lotNum}` }],
});

export function reglerRemboursement(a, { now, par, compte: compteRecu }) {
  if (a.etat !== "a_rembourser") throw new Error("Rien à rembourser sur cette correction.");
  return { ...a, etat: "rembourse", remboursement: { at: now, par, compte: compteRecu }, histo: [...a.histo, { at: now, par, action: `Remboursement reçu : ${f(-a.ecart)}`, note: "" }] };
}
export function abandonnerRemboursement(a, { now, par, motif }) {
  if (a.etat !== "a_rembourser") throw new Error("Rien à rembourser sur cette correction.");
  const note = nettoyer(motif);
  if (note.length < 4) throw new Error("Indiquez le motif de l'abandon.");
  return { ...a, etat: "abandonne", abandon: { at: now, par, motif: note }, histo: [...a.histo, { at: now, par, action: "Remboursement abandonné", note }] };
}
