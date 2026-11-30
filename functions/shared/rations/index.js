// Rations calculées depuis le Pointage (cahier V1.1, §15 à §17) : logique pure, partagée entre l'application et les fonctions.
// Décisions de David du 02/11/2026 : 2 500 F en repos, en demi-journée et pour toute journée mixte (siège puis site, montée,
// descente, mission, deux sites) ; chauffeur sur site sans camion : rien, sauf justification via la RH auprès des Opérations
// et validation de la Direction, alors 2 500 F. Une présence seule ne vaut pas droit (RAT-01) : seule une journée confirmée
// par le responsable compte ; le reste apparaît à part, jamais caché dans un zéro (RAT-03).
import { circuitPour } from "../caisse/circuit.js";
import { calculerTotaux } from "../caisse/montants.js";
import { nettoyerLigne } from "../caisse/lignes.js";

/** Barèmes datés (REF-06) : un changement ajoute une ligne à venir, les journées passées gardent leur barème. Premier barème : décisions de David */
export const BAREMES = [{ depuis: "2026-11-03", plein: 5000, reduit: 2500 }];
const entierF = (x) => { const n = Number(String(x ?? "").replace(/[\s\u202F\u00A0]/g, "")); return Number.isInteger(n) ? n : 0; };
export const MONTANT_MAX_BAREME = 100000;
/** Barèmes en vigueur : le premier, plus ceux décidés à l'écran (pointage_config/baremes), du plus ancien au plus récent */
export const baremesDe = (doc) => [...BAREMES, ...(doc?.lignes || [])].sort((a, b) => a.depuis.localeCompare(b.depuis));
export const baremeDu = (date, baremes = BAREMES) => [...baremes].reverse().find((b) => b.depuis <= date) || null;

/** Nouveau barème : toujours à une date à venir, jamais rétroactif ; motif obligatoire, tout changement reste au journal */
export function ajouterBareme(doc, v, { aujourdhui, now, par }) {
  const depuis = String(v.depuis || "");
  const plein = entierF(v.plein); const reduit = entierF(v.reduit);
  const motif = String(v.motif || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(depuis) || depuis <= aujourdhui) throw new Error("Choisissez une date à venir : un barème n'est jamais rétroactif.");
  if (plein <= 0 || reduit <= 0 || plein > MONTANT_MAX_BAREME) throw new Error("Montants invalides.");
  if (reduit > plein) throw new Error("Le montant réduit ne peut pas dépasser le montant plein.");
  if (motif.length < 4) throw new Error("Indiquez le motif du changement.");
  if (baremesDe(doc).some((b) => b.depuis === depuis)) throw new Error("Un barème existe déjà à cette date : annulez-le d'abord.");
  const ligne = { depuis, plein, reduit, motif, par, at: now };
  return { lignes: [...(doc?.lignes || []), ligne], journal: [...(doc?.journal || []), { action: "ajout", ...ligne }] };
}
/** Un barème pas encore entré en vigueur peut être annulé ; une fois commencé, on le remplace par un nouveau */
export function annulerBareme(doc, depuis, { aujourdhui, now, par }) {
  const ligne = (doc?.lignes || []).find((b) => b.depuis === depuis);
  if (!ligne) throw new Error("Barème introuvable.");
  if (depuis <= aujourdhui) throw new Error("Ce barème est déjà entré en vigueur : ajoutez-en un nouveau.");
  return { lignes: doc.lignes.filter((b) => b.depuis !== depuis), journal: [...(doc.journal || []), { action: "annulation", depuis, plein: ligne.plein, reduit: ligne.reduit, par, at: now }] };
}
export const SITE_SIEGE = "Siège LS";
export const HORS_SITE = "Hors site";
export const MAX_LIGNES_LOT = 400;

export const estChauffeur = (fonction, poste) => poste === "chauffeur" || /CONDUC|CHAUFF|OP[EÉ]RATEUR/i.test(String(fonction || ""));

const droit = (montant, raison) => ({ sorte: "droit", montant, raison });
const sansDroit = (raison) => ({ sorte: "sans_droit", montant: 0, raison });
const aConfirmer = (raison) => ({ sorte: "a_confirmer", montant: null, raison });

/** Droit d'une journée ; `chauffeur` : la personne relève de la règle « sans camion » */
export function droitJour(j, { chauffeur = false, baremes = BAREMES } = {}) {
  if (j.site === SITE_SIEGE) return sansDroit("Siège : pas de ration");
  if (j.etat !== "validee") return aConfirmer(j.situation ? "Journée pas encore confirmée par le responsable" : "Situation non déclarée");
  const b = baremeDu(j.date, baremes);
  if (!b) return aConfirmer("Aucun barème à cette date");
  switch (j.situation) {
    case "en_fonction_camion":
      return j.soir?.etat === "declaree" ? droit(b.plein, "En fonction") : aConfirmer("Fin de journée non pointée");
    case "sans_camion":
      if (!chauffeur) return droit(b.plein, "En fonction");
      if (j.exception?.etat === "validee") return droit(b.reduit, "Sans camion : exception validée par la Direction");
      if (j.exception?.etat === "refusee") return sansDroit("Sans camion : exception refusée");
      return j.exception ? aConfirmer("Sans camion : exception en cours") : sansDroit("Sans camion : pas de ration sans justification");
    case "repos": return droit(b.reduit, "Repos sur site");
    case "malade": return !j.site || j.site === HORS_SITE ? sansDroit("Malade hors site") : droit(b.reduit, "Malade sur site");
    case "mission": case "mixte": return droit(b.reduit, "Journée mixte");
    case "demi_journee": return droit(b.reduit, "Demi-journée");
    case "conge": return sansDroit("Congé ou permission");
    default: return aConfirmer("Situation à préciser");
  }
}

/** Camion de la ligne : celui de la journée, sinon les cas sans camion acceptés par la Caisse */
const enginDe = (j) => j.details?.vehicule || (j.situation === "malade" ? "Malade" : "Pas de camion");

/** Calcul d'un site sur une période ; `posteDe(nom)` : poste du planning ; `engages` : clés date_cle déjà dans un lot actif ; `corriges` : clé → montant */
export function calculerRations(jours, { site, du, au, posteDe = () => "", engages = new Set(), baremes = BAREMES, corriges = new Map(), sanctionDe = () => null }) {
  const r = { droits: [], aConfirmer: [], sansDroit: [], dejaEngages: [], total: 0 };
  for (const j of jours) {
    if (j.site !== site || j.date < du || j.date > au) continue;
    const poste = posteDe(j.nom);
    const chauffeur = estChauffeur(j.fonction, poste);
    // Sanction validée par la Direction ce jour-là : aucun droit (David, 10/11/2026)
    const sanction = sanctionDe(j.nom, j.date);
    const brut = sanction ? { sorte: "sans_droit", montant: 0, raison: `Sanction : ${sanction.libelle}` } : droitJour(j, { chauffeur, baremes });
    // Journée corrigée après paiement puis revenue au calcul : le montant décidé par la Finance prime sur le pointage
    const corrige = brut.sorte === "droit" ? corriges.get(`${j.date}_${j.cle}`) : undefined;
    const d = corrige === undefined ? brut : { ...brut, montant: corrige, raison: `${brut.raison} (montant corrigé)`, corrige: true };
    const l = { id: j.id, date: j.date, cle: j.cle, nom: j.nom, poste: j.fonction || poste, engin: enginDe(j), situation: j.situation || "", ...d,
      exceptionPossible: chauffeur && j.situation === "sans_camion" && j.etat === "validee", exception: j.exception || null };
    if (d.sorte === "droit" && engages.has(`${j.date}_${j.cle}`)) r.dejaEngages.push(l);
    else if (d.sorte === "droit") { r.droits.push(l); r.total += d.montant; }
    else if (d.sorte === "a_confirmer") r.aConfirmer.push(l);
    else r.sansDroit.push(l);
  }
  const ordre = (a, b) => a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom);
  [r.droits, r.aConfirmer, r.sansDroit, r.dejaEngages].forEach((x) => x.sort(ordre));
  return r;
}

// ---------------------------------------------------------------- Exception « sans camion »
export const ETATS_EXCEPTION = {
  rh: "Justifiée par la RH, à transmettre par les Opérations",
  operations: "Transmise, à valider par la Direction",
  validee: "Validée par la Direction",
  refusee: "Refusée par la Direction",
};
/** Actions ouvertes à cette personne ; `u` = { rh, ops, direction } */
export function actionsException(e, u) {
  if (!e || e.etat === "refusee") return u.rh && !e?.etat ? ["justifier"] : [];
  if (e.etat === "rh") return u.ops ? ["transmettre", "refuser"] : [];
  if (e.etat === "operations") return u.direction ? ["valider", "refuser"] : [];
  return [];
}
/** Étape suivante de l'exception ; le motif est obligatoire pour justifier et pour refuser */
export function avancerException(e, action, u, { now, par, motif = "" }) {
  if (!actionsException(e, u).includes(action)) throw new Error("Cette action n'est pas possible à cette étape.");
  const m = String(motif || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (["justifier", "refuser"].includes(action) && m.length < 4) throw new Error("Indiquez le motif.");
  const etat = { justifier: "rh", transmettre: "operations", valider: "validee", refuser: "refusee" }[action];
  return { etat, ...(action === "justifier" ? { motif: m } : { motif: e.motif }), histo: [...(e?.histo || []), { at: now, par, action, motif: m }] };
}

// ---------------------------------------------------------------- Demande de caisse du lot (CAI-01)
/** Demande de type ration ; elle suit le circuit de la Caisse : N1 (TRAORE IBRAHIMA), RH (Mme SORO, depuis le 30/11/2026), RAF (Finance), validation finale */
export function demandeDuLot(lot, { config, now, demandeur, mode, wave = "" }) {
  const lignes = lot.lignes.map((l) => nettoyerLigne({ date: l.date, benef: l.nom, poste: l.poste, engin: l.engin, mt: l.montant }, "ration"));
  const { montant, frais, total } = calculerTotaux(lignes, mode, config.fraisPct);
  const { etapes, palier } = circuitPour("Opération", total, config, "ration");
  const camions = [...new Set(lignes.map((l) => l.engin).filter((x) => !/^(PAS DE CAMION|MALADE)$/.test(x)))];
  const type = (config.types || []).find((t) => t.k === "ration");
  const date = new Date(now).toISOString().slice(0, 10);
  return {
    type: "ration", typeNom: type?.nom || "Ration", poste: type?.poste || "", service: "Opération", sites: [lot.site], site: lot.site, date, mois: date.slice(0, 7),
    objet: lot.complementDe ? `Complément de ration ${lot.site} (correction de ${lot.complementDe})` : `Rations ${lot.site} du ${lot.du} au ${lot.au}`, camions, camion: camions.join(", "), lignes, montant, frais, total, mode,
    benef: demandeur.nom, groupe: [], beneficiaires: [...new Set(lignes.map((l) => l.benef))], wave, executant: "", executantNom: "", obs: "Lot calculé par le Pointage ; remise par le superviseur.",
    modele: "", fournisseur: "Rations du personnel", cause: "", devis: "", palier, proformas: [], sansProforma: false, motifSansProforma: "",
    origine: { module: "pointage", id: lot.id, type: "lot_rations", typeNom: "Lot de rations (Pointage)", ...(lot.ajustement ? { ajustement: lot.ajustement } : {}) },
    num: lot.num, photos: [], circuit: etapes, etape: 0, statut: "attente", refus: null, demandeur, paiement: null, recuPaiement: null, justificatif: null, annulation: null,
    createdAt: now, updatedAt: now, histo: [{ at: now, by: demandeur, action: `Lot de rations ${lot.id} envoyé par le Pointage`, note: "" }],
  };
}
