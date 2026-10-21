// =============================================================
// Module Financier (demande du SAF du 16/10/2026, partie 2) : chèques clients, chèques fournisseurs, paiements
// CNPS et impôts, solde bancaire par banque. Aucune dépendance Firebase (application et Cloud Functions).
// Réponses de David (17/10/2026) : un seul solde bancaire, tenu ici (les demandes de la Caisse payées par chèque ou
// par virement y arrivent comme opérations fournisseurs) ; un solde par banque ; droits : RAF saisie, modification et
// solde de départ, Direction tout, comptables (Caisse) saisie sans solde de départ ni annulation ; code personnel à
// l'ouverture ; CNPS / impôt payés en espèces : retirés de la caisse en espèces.
// =============================================================

import { fusionnerSeuils } from "./depenses.js";
import { justificatifsExiges, TEXTE_TOLERANCE } from "../justificatifs.js";

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const norm = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]/g, "");

// ---------------------------------------------------------------- Catégories, statuts, couleurs (point 4)
export const CATEGORIES = {
  client: { nom: "Client", titre: "Chèques clients", date: "dateReception", tiers: "client" },
  fournisseur: { nom: "Fournisseur", titre: "Chèques fournisseurs", date: "dateEmission", tiers: "fournisseur" },
  cnps: { nom: "CNPS", titre: "Paiements CNPS", date: "datePaiement", tiers: null },
  impot: { nom: "Impôt", titre: "Paiements d'impôts", date: "datePaiement", tiers: null },
};
/** Couleurs du SAF ; « annulé » gris (saisie erronée) pour toutes les catégories */
export const STATUTS = {
  client: {
    recu: { nom: "Reçu", couleur: "#2F75B5" }, depose: { nom: "Déposé", couleur: "#FFC000", texteNoir: true },
    encaisse: { nom: "Encaissé", couleur: "#00B050" }, rejete: { nom: "Rejeté / impayé", couleur: "#C00000" }, annule: { nom: "Annulé", couleur: "#808080" },
  },
  fournisseur: {
    emis: { nom: "Émis", couleur: "#FFC000", texteNoir: true }, debite: { nom: "Débité", couleur: "#00B050" }, annule: { nom: "Annulé", couleur: "#808080" },
  },
  cnps: { paye: { nom: "Payé", couleur: "#00B050" }, annule: { nom: "Annulé", couleur: "#808080" } },
  impot: { paye: { nom: "Payé", couleur: "#00B050" }, annule: { nom: "Annulé", couleur: "#808080" } },
};
export const statutDe = (op) => STATUTS[op?.categorie]?.[op?.statut] || { nom: op?.statut || "?", couleur: "#808080" };
export const NATURES_CNPS = ["Cotisation", "Régularisation", "Pénalité", "Autre"];
export const TYPES_IMPOT_DEFAUT = ["ITS (impôts sur salaires)", "TVA", "BIC / impôt sur les sociétés", "Patente", "AIRSI", "Impôt foncier", "Taxe FDFP", "Autre"];
export const MODES = { cheque: "Chèque", virement: "Virement", especes: "Espèces" };
export const modeBancaire = (mode) => mode === "cheque" || mode === "virement";
/** Mode d'un paiement de la Caisse (libellé de la configuration) */
export const modeDepuisCaisse = (mode) => (/virement/i.test(String(mode || "")) ? "virement" : /ch[eè]que/i.test(String(mode || "")) ? "cheque" : null);

// ---------------------------------------------------------------- Configuration (banques, listes)
export function fusionnerConfigFin(c) {
  const liste = (l, max = 500) => [...new Set((Array.isArray(l) ? l : []).map((x) => texte(x, 120)).filter(Boolean))].slice(0, max);
  const banques = (Array.isArray(c?.banques) ? c.banques : []).filter((b) => b && texte(b.id, 40) && texte(b.nom, 80)).map((b) => ({
    id: texte(b.id, 40), nom: texte(b.nom, 80), compte: texte(b.compte, 60), entreprise: texte(b.entreprise, 80),
    soldeDepart: b.soldeDepart != null && b.soldeDepart !== "" && Number.isFinite(Number(b.soldeDepart)) ? Math.round(Number(b.soldeDepart)) : null, dateDepart: estDate(b.dateDepart) ? b.dateDepart : "",
    actif: b.actif !== false,
  })).filter((b, i, t) => t.findIndex((x) => x.id === b.id) === i);
  return {
    banques, clients: liste(c?.clients), fournisseurs: liste(c?.fournisseurs),
    typesImpot: liste(c?.typesImpot).length ? liste(c?.typesImpot) : [...TYPES_IMPOT_DEFAUT],
    // Seuils d'alerte des dépenses par service (jour, semaine, mois), modifiables par la RAF ou la Direction
    seuilsDepenses: fusionnerSeuils(c?.seuilsDepenses),
    delaiReleve: Number.isInteger(Number(c?.delaiReleve)) && Number(c.delaiReleve) >= 1 && Number(c.delaiReleve) <= 28 ? Number(c.delaiReleve) : DELAI_RELEVE_DEFAUT,
  };
}
export const banqueDe = (cfg, id) => cfg.banques.find((b) => b.id === id) || null;
export const idBanque = (nom) => norm(nom).toLowerCase().slice(0, 30) || "banque";

// ---------------------------------------------------------------- Droits
const role = (u) => u?.roleCaisse || u?.c || "";
export const accesFinancier = (u) => !!u && (u.support === true || ["DG", "RAF", "CAISSE"].includes(role(u)));
export const peutSaisirFin = accesFinancier;
/** Modifier une opération, annuler, définir les banques et les soldes de départ : RAF, Direction, support */
export const peutGererFin = (u) => !!u && (u.support === true || ["DG", "RAF"].includes(role(u)));

// ---------------------------------------------------------------- Saisie et contrôles (point 5)
const montant = (v) => { const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n) : NaN; };

/** Champs propres d'une opération saisie (selon la catégorie) */
export function nettoyerOperation(v) {
  const cat = CATEGORIES[v?.categorie] ? v.categorie : null;
  const base = { categorie: cat, montant: montant(v?.montant), observation: texte(v?.observation, 500) };
  if (cat === "client") {
    return { ...base, dateReception: texte(v.dateReception, 10), client: texte(v.client, 120), numero: texte(v.numero, 40), banqueEmettrice: texte(v.banqueEmettrice, 80),
      facture: texte(v.facture, 120), dateDepot: texte(v.dateDepot, 10), banque: texte(v.banque, 40) || null, dateEncaissement: texte(v.dateEncaissement, 10) };
  }
  if (cat === "fournisseur") {
    return { ...base, dateEmission: texte(v.dateEmission, 10), fournisseur: texte(v.fournisseur, 120), numero: texte(v.numero, 40), banque: texte(v.banque, 40) || null,
      objet: texte(v.objet, 200), dateDebit: texte(v.dateDebit, 10), mode: v.mode === "virement" ? "virement" : "cheque" };
  }
  if (cat === "cnps" || cat === "impot") {
    return { ...base, datePaiement: texte(v.datePaiement, 10), periode: texte(v.periode, 40), nature: texte(v.nature, 80), mode: MODES[v.mode] ? v.mode : "",
      banque: modeBancaire(v.mode) ? texte(v.banque, 40) || null : null, reference: texte(v.reference, 80) };
  }
  return base;
}

/** Erreur bloquante (champs obligatoires, dates cohérentes) ou null */
export function controlerOperation(op, cfg, { depuisCaisse = false } = {}) {
  if (!op.categorie) return "Catégorie inconnue.";
  if (!(op.montant > 0)) return "Indiquer le montant (FCFA).";
  const banqueOk = (id) => !!banqueDe(cfg, id);
  if (op.categorie === "client") {
    if (!estDate(op.dateReception)) return "Indiquer la date de réception.";
    if (!op.client) return "Choisir le client.";
    if (!op.numero) return "Indiquer le numéro du chèque.";
    if (op.dateDepot && !estDate(op.dateDepot)) return "Date de dépôt invalide.";
    if (op.dateDepot && op.dateDepot < op.dateReception) return "Le dépôt ne peut pas précéder la réception.";
    if (op.banque && !banqueOk(op.banque)) return "Banque de dépôt inconnue.";
    if (op.dateEncaissement && (!estDate(op.dateEncaissement) || (op.dateDepot && op.dateEncaissement < op.dateDepot))) return "Date d'encaissement invalide (avant le dépôt ?).";
  }
  if (op.categorie === "fournisseur") {
    if (!estDate(op.dateEmission)) return "Indiquer la date d'émission.";
    if (!op.fournisseur) return "Choisir le fournisseur.";
    if (!op.numero && !depuisCaisse && op.mode === "cheque") return "Indiquer le numéro du chèque.";
    if (!op.banque && !depuisCaisse) return "Choisir la banque sur laquelle le chèque est tiré.";
    if (op.banque && !banqueOk(op.banque)) return "Banque inconnue.";
    if (op.dateDebit && (!estDate(op.dateDebit) || op.dateDebit < op.dateEmission)) return "Date de débit invalide (avant l'émission ?).";
  }
  if (op.categorie === "cnps" || op.categorie === "impot") {
    if (!estDate(op.datePaiement)) return "Indiquer la date de paiement.";
    if (!op.periode) return "Indiquer la période concernée (ex. septembre 2026).";
    if (!op.nature) return op.categorie === "cnps" ? "Choisir la nature (cotisation, régularisation…)." : "Choisir le type d'impôt ou de taxe.";
    if (!op.mode) return "Choisir le mode de paiement.";
    if (modeBancaire(op.mode) && !banqueOk(op.banque)) return "Choisir la banque du paiement.";
  }
  return null;
}

/** Alerte non bloquante : même numéro de chèque pour la même banque (banque du client, ou banque tirée) */
export function doublonsCheque(op, operations = []) {
  if (!["client", "fournisseur"].includes(op?.categorie) || !norm(op.numero)) return [];
  const banque = (o) => (o.categorie === "client" ? norm(o.banqueEmettrice) : o.banque || "");
  return operations.filter((o) => o.id !== op.id && o.categorie === op.categorie && norm(o.numero) === norm(op.numero) && banque(o) === banque(op));
}

// ---------------------------------------------------------------- Changements de statut
/**
 * Transitions permises : { suivant, champs requis, gestion (RAF / Direction seulement) }.
 * Client : reçu → déposé → encaissé ; déposé (ou reçu) → rejeté ; annulé (saisie erronée).
 * Fournisseur : émis → débité ; annulé. CNPS / impôt : payé → annulé.
 */
export const TRANSITIONS = {
  client: {
    // Réponse de David (17/10/2026) : les assistants (comptabilité) déposent, avec la photo du chèque déposé ;
    // la RAF passe « encaissé »
    deposer: { de: ["recu"], vers: "depose", libelle: "Déposé en banque", piece: true },
    encaisser: { de: ["depose"], vers: "encaisse", libelle: "Encaissé", gestion: true },
    rejeter: { de: ["recu", "depose"], vers: "rejete", libelle: "Rejeté / impayé", motif: true },
    annuler: { de: ["recu", "depose", "encaisse", "rejete"], vers: "annule", libelle: "Annulé", motif: true, gestion: true },
  },
  fournisseur: {
    debiter: { de: ["emis"], vers: "debite", libelle: "Débité" },
    annuler: { de: ["emis", "debite"], vers: "annule", libelle: "Annulé", motif: true, gestion: true },
  },
  cnps: { annuler: { de: ["paye"], vers: "annule", libelle: "Annulé", motif: true, gestion: true } },
  impot: { annuler: { de: ["paye"], vers: "annule", libelle: "Annulé", motif: true, gestion: true } },
};
export const statutInitial = (op, { depuisCaisse = false } = {}) => (op.categorie === "client" ? (op.dateEncaissement ? "encaisse" : op.dateDepot ? "depose" : "recu")
  : op.categorie === "fournisseur" ? (op.dateDebit || (depuisCaisse && op.mode === "virement") ? "debite" : "emis") : "paye");

/** Applique une transition ; renvoie les champs à écrire ou lève une Error (message pour l'utilisateur) */
export function appliquerTransition(op, action, data, { u, cfg, maintenant = Date.now() }) {
  const t = TRANSITIONS[op.categorie]?.[action];
  if (!t) throw new Error("Action inconnue.");
  if (!t.de.includes(op.statut)) throw new Error(`Impossible depuis l'état « ${statutDe(op).nom} ».`);
  if (t.gestion && !peutGererFin(u)) throw new Error("Réservé à la RAF et à la Direction.");
  // Tolérance jusqu'au 25/10/2026 à 6 h (Mme SOULAMA) : la photo du chèque déposé redevient exigée ensuite
  if (justificatifsExiges(maintenant) && t.piece && !data?.piece) throw new Error("Joindre la photo du chèque déposé (ou du bordereau de dépôt).");
  const motif = texte(data?.motif, 300);
  if (t.motif && motif.length < 4) throw new Error("Indiquer le motif.");
  const date = texte(data?.date, 10);
  const champs = { statut: t.vers };
  if (action === "deposer") {
    if (!estDate(date) || date < op.dateReception) throw new Error("Date de dépôt invalide.");
    if (!banqueDe(cfg, data?.banque)) throw new Error("Choisir la banque où le chèque est déposé.");
    Object.assign(champs, { dateDepot: date, banque: data.banque });
  }
  if (action === "encaisser") {
    if (!estDate(date) || date < op.dateDepot) throw new Error("Date d'encaissement invalide (avant le dépôt ?).");
    champs.dateEncaissement = date;
  }
  if (action === "debiter") {
    if (!estDate(date) || date < op.dateEmission) throw new Error("Date de débit invalide (avant l'émission ?).");
    if (!op.banque && !banqueDe(cfg, data?.banque)) throw new Error("Choisir la banque débitée.");
    champs.dateDebit = date;
    if (!op.banque) champs.banque = data.banque;
  }
  if (action === "rejeter") Object.assign(champs, { rejet: { date: estDate(date) ? date : "", motif } });
  if (action === "annuler") champs.annulation = { motif };
  return { champs, libelle: t.libelle, motif };
}

// ---------------------------------------------------------------- Solde bancaire (point e)
/**
 * Mouvements d'une banque : chèques clients encaissés (+, date d'encaissement), chèques fournisseurs débités
 * (−, date de débit), CNPS et impôts payés par chèque ou virement (−, date de paiement). Annulés et rejetés : rien.
 */
export function mouvementsBanque(operations, banqueId) {
  const l = [];
  for (const o of operations) {
    if (o.banque !== banqueId) continue;
    if (o.categorie === "client" && o.statut === "encaisse") l.push({ date: o.dateEncaissement, montant: o.montant, op: o });
    if (o.categorie === "fournisseur" && o.statut === "debite") l.push({ date: o.dateDebit, montant: -o.montant, op: o });
    if ((o.categorie === "cnps" || o.categorie === "impot") && o.statut === "paye" && modeBancaire(o.mode)) l.push({ date: o.datePaiement, montant: -o.montant, op: o });
  }
  return l.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/**
 * Tableau de bord d'une banque sur la période [du, au] : solde de départ (date de départ), soldes au début et à la fin
 * de la période, solde actuel, totaux de la période par nature, en attente (déposés non encaissés, émis non débités),
 * solde prévisionnel. Les mouvements antérieurs à la date de départ sont déjà dans le solde de départ.
 */
export function tableauBanque(banque, operations, { du, au, aujourdhui }) {
  const depart = Number(banque?.soldeDepart) || 0;
  const dateDepart = banque?.dateDepart || "";
  const mvts = mouvementsBanque(operations, banque?.id).filter((m) => !dateDepart || m.date >= dateDepart);
  const soldeA = (date) => depart + mvts.filter((m) => m.date <= date).reduce((s, m) => s + m.montant, 0);
  const dansP = (m) => m.date >= du && m.date <= au;
  const somme = (l) => l.reduce((s, x) => s + Math.abs(x.montant), 0);
  const parNature = (f) => { const l = mvts.filter((m) => dansP(m) && f(m.op)); return { total: somme(l), operations: l.map((m) => m.op) }; };
  const dela = operations.filter((o) => o.banque === banque?.id);
  const deposes = dela.filter((o) => o.categorie === "client" && o.statut === "depose");
  const emis = dela.filter((o) => o.categorie === "fournisseur" && o.statut === "emis");
  const actuel = soldeA(aujourdhui);
  const totalDeposes = deposes.reduce((s, o) => s + o.montant, 0); const totalEmis = emis.reduce((s, o) => s + o.montant, 0);
  return {
    depart, dateDepart, definie: banque?.soldeDepart != null,
    debutPeriode: soldeA(prevJour(du)), finPeriode: soldeA(au), actuel,
    encaisses: parNature((o) => o.categorie === "client"), debites: parNature((o) => o.categorie === "fournisseur"),
    cnps: parNature((o) => o.categorie === "cnps"), impots: parNature((o) => o.categorie === "impot"),
    deposes: { total: totalDeposes, operations: deposes }, emis: { total: totalEmis, operations: emis },
    previsionnel: actuel + totalDeposes - totalEmis,
  };
}
const prevJour = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- Filtres et libellés
export const dateOp = (o) => o?.[CATEGORIES[o?.categorie]?.date] || "";
export const tiersOp = (o) => (o.categorie === "client" ? o.client : o.categorie === "fournisseur" ? o.fournisseur : o.nature) || "";
export function filtrerOperations(ops, { categorie, du, au, statut, tiers, banque } = {}) {
  const t = norm(tiers);
  return ops.filter((o) => (!categorie || o.categorie === categorie) && (!du || dateOp(o) >= du) && (!au || dateOp(o) <= au)
    && (!statut || o.statut === statut) && (!t || norm(`${tiersOp(o)} ${o.numero || ""} ${o.reference || ""}`).includes(t)) && (!banque || o.banque === banque))
    .sort((a, b) => dateOp(b).localeCompare(dateOp(a)) || (b.at || 0) - (a.at || 0));
}
/**
 * Saisie d'un chèque client déjà avancé : déposé → photo du dépôt obligatoire ; encaissé → RAF / Direction seulement.
 * Renvoie un message d'erreur ou null.
 */
export function controlerSaisieAvancee(op, u, pieces = [], maintenant = Date.now()) {
  if (op.categorie !== "client") return null;
  if (op.dateEncaissement && !peutGererFin(u)) return "Seule la RAF (ou la Direction) passe un chèque « encaissé ».";
  if (justificatifsExiges(maintenant) && op.dateDepot && !pieces.length) return "Joindre la photo du chèque déposé (ou du bordereau de dépôt).";
  return null;
}

// ---------------------------------------------------------------- Relevés bancaires mensuels
/** Délai (jours du mois suivant) pour joindre le relevé du mois ; modifiable dans les Paramètres */
export const DELAI_RELEVE_DEFAUT = 5;
export const moisDe = (iso) => String(iso || "").slice(0, 7);
const moisSuivant = (m) => { const [a, n] = m.split("-").map(Number); return n === 12 ? `${a + 1}-01` : `${a}-${String(n + 1).padStart(2, "0")}`; };
export const libelleMois = (m) => {
  const [a, n] = String(m).split("-").map(Number);
  return `${["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"][n - 1] || "?"} ${a}`;
};
export const idReleve = (banque, mois) => `${banque}_${mois}`;
/**
 * Relevés attendus pour chaque banque active : chaque mois écoulé depuis le mois du solde de départ (ou de la première
 * opération). `enRetard` quand on a dépassé le délai du mois suivant sans relevé.
 */
export function relevesAttendus(cfg, operations, releves, aujourdhui, delai = DELAI_RELEVE_DEFAUT) {
  const moisCourant = moisDe(aujourdhui);
  const recus = new Set(releves.map((r) => idReleve(r.banque, r.mois)));
  const res = [];
  for (const b of cfg.banques.filter((x) => x.actif)) {
    const dates = operations.filter((o) => o.banque === b.id).map((o) => moisDe(dateOp(o))).filter(Boolean).sort();
    let m = [moisDe(b.dateDepart), dates[0]].filter(Boolean).sort()[0];
    if (!m) continue;
    for (let i = 0; m < moisCourant && i < 240; i++, m = moisSuivant(m)) {
      const echeance = `${moisSuivant(m)}-${String(Math.min(Math.max(Number(delai) || DELAI_RELEVE_DEFAUT, 1), 28)).padStart(2, "0")}`;
      const recu = recus.has(idReleve(b.id, m));
      res.push({ banque: b.id, nomBanque: b.nom, mois: m, recu, echeance, enRetard: !recu && aujourdhui > echeance });
    }
  }
  return res;
}

/** Libellé du mouvement de caisse (espèces) d'un paiement CNPS / impôt */
export const libelleCaisse = (op) => `${CATEGORIES[op.categorie].nom} (${op.nature}) – ${op.periode}`;
