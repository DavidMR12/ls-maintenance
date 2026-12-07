// =============================================================
// Caisse — actions sur les demandes de dépenses, exécutées côté serveur.
//
// Appelées par traiterCommande (comptes.js) : l'application ne peut jamais écrire
// une demande directement (règles Firestore). Chaque action relit la demande dans
// une transaction et applique la transition partagée (shared/caisse/transitions.js),
// qui vérifie les permissions avec les rôles du jeton de connexion.
//
// Collections :
//   demandes/{id}          une demande (montants en entiers FCFA, dates en millisecondes)
//   compteurs/LS-AAMM      { n } compteur du mois (numéros LS-AAMM-NNN)
//   caisse_config/config   paramètres (DG) ; à défaut, CONFIG_DEFAUT
// Photos : Storage photos/caisse/… (envoyées par l'application avant l'action).
// Rations : la liste `beneficiaires` est nettoyée par shared/caisse/transitions.js (v31).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import personnelInitial from "./shared/personnel-initial.json" with { type: "json" };
import { verifierCodePersonnel, definirCodePersonnel } from "./code-personnel.js";
import { verifierNouveauSite } from "./shared/sites.js";
import { estDemandeEntrainement, PREFIXE_ENTRAINEMENT } from "./shared/caisse/entrainement.js";
import {
  ROLES, fusionnerConfig, validerConfig, cleCompteur, formaterNumero, moisDe, ErreurMetier,
  creerDemande as transitionCreer, valider, refuser, refuserPaiement, payerAcompte, resteAPayer, acomptesDe, montantSaisi, demanderInfos, repondreInfos, deciderSansRecu, justificatifsEnRetard, texteRetardJustificatif, payer, joindreRecuPaiement, joindreJustificatif, modifier, annuler,
  validerPersonnel, ajouterPersonne, droitAjoutPersonne, modifierPersonneListe, avecEtat, etatDe, ajouterValidationFinale, ajusterCircuitN1Rh, decalerJours, JOURS_REPETITION,
  peutRecompterSolde, codeCaisseValide, montantMouvement, ROLES_PAYEURS,
  COMPTES, compteDuMode, soldeWaveInsuffisant,
  normaliserSerie, cleSerie, controlerReception, pneusDeReception, transfererVersSite, retourAuDepot,
  ligneJournalCaisse, MAX_PNEUS_OPERATION, aujourdhui, MAX_PROFORMAS,
  achatMaintenanceHorsCouloir, MESSAGE_ACHAT_PAR_LA_MAINTENANCE, demandeHorsModuleHse, MESSAGE_HSE_PAR_LE_MODULE,
} from "./shared/caisse/index.js";
import { planningSiBlocage, casesDesMois } from "./planning.js";
import { bloquerSiSanction } from "./sanctions-blocage.js";
import { personnesSousSanction } from "./shared/rh/sanctions.js";
import { refusNourriture, moisDesNourritures, texteRefusNourriture } from "./shared/planning/grille.js";
import { datesAPointer, indexPresences, refusPresence, texteRefusPresence, clePresence } from "./shared/rations/presence.js";
import { nonChauffeursRoute, texteNonChauffeursRoute } from "./shared/caisse/lignes.js";

const db = () => getFirestore();

class ErreurCaisse extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Utilisateur Caisse à partir de l'appelant : { uid, nom, roles } */
function utilisateurCaisse(request) {
  if (!request.auth) throw new ErreurCaisse("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif !== true || !ROLES[t.c]) throw new ErreurCaisse("permission-denied", "Accès à la Caisse requis.");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roles: [t.c], support: t.t === true };
}

async function lireConfig() {
  const snap = await db().doc("caisse_config/config").get();
  return fusionnerConfig(snap.exists ? snap.data() : null);
}

/** Erreurs métier (règle non respectée) → message lisible pour l'application */
function metier(fn) {
  try { return fn(); } catch (e) {
    if (e instanceof ErreurMetier) throw new ErreurCaisse("failed-precondition", e.message);
    throw e;
  }
}

const PREFIXE_STOCKAGE = "photos/caisse/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";

/** Référence de photo envoyée par l'application (seuls les fichiers de la caisse sont acceptés) */
function photoPropre(p, now) {
  if (!p || typeof p.path !== "string" || !p.path.startsWith(PREFIXE_STOCKAGE)) return null;
  const url = String(p.url || "");
  if (!url.startsWith(PREFIXE_URL)) return null;
  return {
    id: String(p.id || p.path.slice(PREFIXE_STOCKAGE.length)).slice(0, 80),
    label: String(p.label || "Photo").slice(0, 60),
    at: Number(p.at) || now, path: p.path, url,
    ...(p.pdf === true || /\.pdf$/i.test(p.path) ? { pdf: true } : {}), ...(p.nom ? { nom: String(p.nom).slice(0, 120) } : {}),
  };
}
const photosPropres = (l, now) => (Array.isArray(l) ? l : []).slice(0, 20).map((p) => photoPropre(p, now)).filter(Boolean);

/** Proformas envoyées : fichier de la caisse vérifié, puis champs saisis (nettoyés par shared/caisse/proformas.js) */
const proformasPropres = (l, now) => (Array.isArray(l) ? l : []).slice(0, MAX_PROFORMAS).map((p) => {
  const f = photoPropre(p, now);
  return f && { ...f, nom: p.nom, pdf: !!p.pdf, fournisseur: p.fournisseur, montant: p.montant, retenue: !!p.retenue };
}).filter(Boolean);
/** Valeurs du formulaire avec des proformas vérifiées */
const valeursPropres = (v, now) => ({ ...(v || {}), proformas: proformasPropres(v?.proformas, now) });

/** Demandes datées des 90 jours qui précèdent `date` (contrôle des achats répétés) */
async function demandesRecentes(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return [];
  const snap = await db().collection("demandes").where("date", ">=", decalerJours(date, -JOURS_REPETITION)).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Nouvelle demande : numéro LS-AAMM-NNN attribué dans la même transaction que l'écriture */
async function creerDemande(request) {
  const u = utilisateurCaisse(request);
  const now = Date.now();
  const v = valeursPropres(request.data?.v, now);
  const config = await lireConfig();
  const photos = photosPropres(request.data?.photos, now);
  if (achatMaintenanceHorsCouloir(v)) throw new ErreurCaisse("failed-precondition", MESSAGE_ACHAT_PAR_LA_MAINTENANCE);
  // Module HSE (SAF, 04/11/2026) : le profil HSE ne crée que des demandes du service HSE
  if (demandeHorsModuleHse(u.roles, v)) throw new ErreurCaisse("failed-precondition", MESSAGE_HSE_PAR_LE_MODULE);
  await controlerPlanningNourriture(v);
  // Point 15 : justificatif en retard de plus de 48 h → nouvelles demandes bloquées
  if (u.uid) {
    const miennes = (await db().collection("demandes").where("demandeur.uid", "==", u.uid).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
    const retard = justificatifsEnRetard(miennes, u.uid, now);
    if (retard.length) throw new ErreurCaisse("failed-precondition", texteRetardJustificatif(retard));
  }
  const autres = await demandesRecentes(v.date);
  // Contrôles avant de consommer un numéro (lève une erreur si un contrôle bloque)
  metier(() => transitionCreer(v, u, config, { now, num: "", photos, autres }));
  const mois = moisDe(v.date);
  if (!/^\d{4}-\d{2}$/.test(mois)) throw new ErreurCaisse("invalid-argument", "Date invalide.");
  // Sites d'entraînement (v376) : numérotation à part ENT-AAMM-NNN, la suite des numéros LS reste continue
  const prefixe = estDemandeEntrainement(v) ? PREFIXE_ENTRAINEMENT : "LS";
  const refCompteur = db().doc(`compteurs/${cleCompteur(prefixe, mois)}`);
  const refDemande = db().collection("demandes").doc();
  return db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    const n = ((c.exists && c.data().n) || 0) + 1;
    const num = formaterNumero(prefixe, mois, n);
    const d = metier(() => transitionCreer(v, u, config, { now, num, photos, autres }));
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(refDemande, d);
    return { id: refDemande.id, num, etape: d.circuit[0]?.label || "" };
  });
}

/**
 * Applique une transition à une demande existante, dans une transaction.
 * `ensuite(tx, d, u, now)` : écritures supplémentaires dans la même transaction (solde de la caisse).
 */
async function agir(request, appliquer, ensuite = null, utilisateur = null) {
  const u = utilisateur || utilisateurCaisse(request);
  const id = String(request.data?.id || "");
  if (!id) throw new ErreurCaisse("invalid-argument", "Demande manquante.");
  const config = await lireConfig();
  const ref = db().doc(`demandes/${id}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ErreurCaisse("not-found", "Demande introuvable.");
    const now = Date.now();
    // État affiché (à payer, justificatif en attente…) recopié à chaque action : voir shared/caisse/etat.js
    const d = avecEtat(metier(() => appliquer(snap.data(), u, config, now)));
    tx.set(ref, d);
    if (ensuite) ensuite(tx, d, u, now);
    return { id, num: d.num, statut: d.statut };
  });
}

const texte = (s, max = 300) => String(s || "").trim().slice(0, max);

const validerDemande = (request) => agir(request, (d, u, config, now) =>
  valider(d, u, config, { now, note: texte(request.data?.note) }));

/** Validation groupée (demande de Léonie, 14/10/2026) : 50 demandes au plus, chacune validée séparément
 *  avec les mêmes contrôles qu'une validation une à une ; une demande refusée n'empêche pas les autres. */
export const MAX_VALIDATION_GROUPEE = 50;
async function validerDemandesGroupe(request) {
  const ids = [...new Set((Array.isArray(request.data?.ids) ? request.data.ids : []).map(String).filter(Boolean))];
  if (!ids.length) throw new ErreurCaisse("invalid-argument", "Aucune demande choisie.");
  if (ids.length > MAX_VALIDATION_GROUPEE) throw new ErreurCaisse("invalid-argument", `${MAX_VALIDATION_GROUPEE} demandes au plus à la fois.`);
  const u = utilisateurCaisse(request);
  const note = texte(request.data?.note);
  const validees = [];
  const erreurs = [];
  for (const id of ids) {
    try {
      const r = await agir({ ...request, data: { id } }, (d, x, config, now) => valider(d, x, config, { now, note }), null, u);
      validees.push(r.num);
    } catch (e) {
      erreurs.push({ id, message: e.message || "Erreur" });
    }
  }
  return { validees, erreurs };
}

const refuserDemande = (request) => agir(request, (d, u, config, now) =>
  refuser(d, u, config, { now, motif: texte(request.data?.motif) }));

/** « Refuser le paiement » (formation du 19/10/2026, point 19) : retour au demandeur avec motif */
// L'habilitation à payer est dans le profil, pas dans le jeton : sans elle, une caissière habilitée (Mme KONE
// TILOKENI) voyait le bouton « Refuser le paiement » mais le serveur refusait (26/10/2026)
const refuserPaiementDemande = async (request) => agir(request, (d, u, config, now) =>
  refuserPaiement(d, u, config, { now, motif: texte(request.data?.motif) }), null, await utilisateurAvecPayeur(request));

/** Demande d'informations complémentaires au demandeur, et sa réponse (v108, demande de la Direction du 18/10/2026) */
const demanderInfosDemande = (request) => agir(request, (d, u, config, now) =>
  demanderInfos(d, u, config, { now, question: texte(request.data?.question, 1000) }));
const repondreInfosDemande = (request) => agir(request, (d, u, config, now) =>
  repondreInfos(d, u, config, { now, reponse: texte(request.data?.reponse, 1000), photos: photosPropres(request.data?.photos, now) }));

// Solde de la caisse (voir shared/caisse/solde.js)
// Soldes par compte (shared/caisse/tresorerie.js) : caisse_solde/actuel = Wave, /especes, /banque
const refSolde = (compte = "wave") => db().doc(`caisse_solde/${(COMPTES[compte] || COMPTES.wave).doc}`);
const compteSaisi = (c) => (COMPTES[c] ? c : "wave");
/** Demande résumée dans un mouvement (filtres des opérations journalières, point 8) */
const resumeDemande = (id, d) => ({
  id, num: d.num, objet: d.objet, benef: d.benef, mode: d.paiement?.mode || d.mode,
  site: d.site || "", service: d.service || "", type: d.type || "", typeNom: d.typeNom || "", demandeur: d.demandeur?.nom || "",
});
const signature = (u) => ({ uid: u.uid, nom: u.nom });
function ecrireMouvement(tx, m) {
  tx.set(db().collection("caisse_mouvements").doc(), { ...m, enregistreLe: FieldValue.serverTimestamp() });
}

// =============================================================
// Code individuel de caisse (cahier SAF, point 11)
// codes_caisse/{uid} : { empreinte, sel, essais } — jamais lisible par l'application (règles).
// Seuls les comptes Caisse habilités par la Direction (utilisateurs.payeur) en ont un. 5 erreurs
// de suite bloquent le code jusqu'à sa réinitialisation par la Direction.
// =============================================================
const refCode = (uid) => db().doc(`codes_caisse/${uid}`);
/** Utilisateur Caisse avec son habilitation à payer lue dans le profil (sans erreur s'il n'est pas habilité) */
async function utilisateurAvecPayeur(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.some((r) => ROLES_PAYEURS.includes(r))) return u;
  const p = await db().doc(`utilisateurs/${u.uid}`).get();
  return { ...u, payeur: p.exists && p.data().payeur === true };
}
/** Compte Caisse habilité à payer (le jeton donne le rôle, le profil donne l'habilitation) */
async function profilPayeur(request) {
  const u = utilisateurCaisse(request);
  const p = u.roles.some((r) => ROLES_PAYEURS.includes(r)) ? await db().doc(`utilisateurs/${u.uid}`).get() : null;
  if (!p?.exists || p.data().payeur !== true) {
    throw new ErreurCaisse("permission-denied", "Vous n'êtes pas habilité(e) à faire les opérations de caisse : voyez avec la Direction.");
  }
  return { ...u, payeur: true };
}

/** Direction : code oublié ou bloqué — la personne en choisira un nouveau */
async function reinitialiserCodeCaisse(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const uid = String(request.data?.uid || "");
  if (!uid) throw new ErreurCaisse("invalid-argument", "Compte manquant.");
  await refCode(uid).delete();
  await db().doc(`utilisateurs/${uid}`).set({ codeCaisse: false }, { merge: true });
  return { ok: true };
}

/** Direction : habilite (ou non) un compte Caisse à payer et à approvisionner, avec son code */
async function habiliterPayeur(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const uid = String(request.data?.uid || "");
  const p = uid ? await db().doc(`utilisateurs/${uid}`).get() : null;
  if (!p?.exists || !ROLES_PAYEURS.includes(p.data().roleCaisse)) throw new ErreurCaisse("failed-precondition", "Seul un compte Caisse ou RAF peut être habilité à payer.");
  await db().doc(`utilisateurs/${uid}`).set({ payeur: request.data?.payeur === true }, { merge: true });
  return { ok: true };
}

/** Paiement : la demande passe « payée » et son total sort du solde, dans la même transaction */
const payerDemande = async (request) => {
  const payeur = await profilPayeur(request);
  await verifierCodePersonnel(payeur.uid, request.data?.code);
  return payerApresCode(request, payeur);
};
// Le total sort du compte du mode de paiement (Wave, espèces, banque). Un paiement Wave est refusé si le
// solde Wave connu ne le permet pas (point 6) ; la validation, elle, n'est jamais bloquée par le solde.
async function payerApresCode(request, u) {
  const id = String(request.data?.id || "");
  if (!id) throw new ErreurCaisse("invalid-argument", "Demande manquante.");
  const config = await lireConfig();
  const ref = db().doc(`demandes/${id}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ErreurCaisse("not-found", "Demande introuvable.");
    const now = Date.now();
    const mode = config.modes.includes(request.data?.mode) ? request.data.mode : snap.data().mode;
    const compte = compteDuMode(mode);
    const solde = await tx.get(refSolde(compte));
    // Demande déjà payée en partie (acomptes, SAF 23/10/2026) : seul le reste sort du compte
    const total = acomptesDe(snap.data()).length ? resteAPayer(snap.data()) : Number(snap.data().total) || 0;
    if (compte === "wave" && solde.exists && soldeWaveInsuffisant(Number(solde.data().montant), total)) {
      throw new ErreurCaisse("failed-precondition",
        `Solde Wave insuffisant (${new Intl.NumberFormat("fr-FR").format(solde.data().montant)} F) : approvisionnez le compte Wave avant de payer.`);
    }
    const d = avecEtat(metier(() => payer(snap.data(), u, config, {
      now, mode, ref: texte(request.data?.ref, 120), photo: photoPropre(request.data?.photo, now),
    })));
    tx.set(ref, d);
    tx.set(refSolde(compte), { montant: FieldValue.increment(-total), majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, { type: "paiement", compte, montant: -total, at: now, par: signature(u), demande: resumeDemande(id, d), ...(acomptesDe(snap.data()).length ? { note: "Paiement du reste (après acomptes)" } : {}) });
    return { id, num: d.num, statut: d.statut };
  });
}

/**
 * Acompte (paiement partiel, demande du SAF du 23/10/2026) : payeur habilité avec son code ; le montant de l'acompte
 * sort du compte de son mode dans la même transaction ; le dernier acompte solde la demande.
 */
const payerAcompteDemande = async (request) => {
  const payeur = await profilPayeur(request);
  await verifierCodePersonnel(payeur.uid, request.data?.code);
  const id = String(request.data?.id || "");
  if (!id) throw new ErreurCaisse("invalid-argument", "Demande manquante.");
  const config = await lireConfig();
  const ref = db().doc(`demandes/${id}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ErreurCaisse("not-found", "Demande introuvable.");
    const now = Date.now();
    const mode = config.modes.includes(request.data?.mode) ? request.data.mode : snap.data().mode;
    const compte = compteDuMode(mode);
    const montant = montantSaisi(request.data?.montant);
    const solde = await tx.get(refSolde(compte));
    if (compte === "wave" && solde.exists && soldeWaveInsuffisant(Number(solde.data().montant), montant)) {
      throw new ErreurCaisse("failed-precondition", `Solde Wave insuffisant (${new Intl.NumberFormat("fr-FR").format(solde.data().montant)} F) : approvisionnez le compte Wave avant de payer.`);
    }
    const d = avecEtat(metier(() => payerAcompte(snap.data(), payeur, config, {
      now, montant, mode, date: texte(request.data?.date, 10), ref: texte(request.data?.ref, 120), photo: photoPropre(request.data?.photo, now),
    })));
    tx.set(ref, d);
    tx.set(refSolde(compte), { montant: FieldValue.increment(-montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, { type: "paiement", compte, montant: -montant, at: now, par: signature(payeur), demande: resumeDemande(id, d), note: `Acompte n° ${d.acomptes.length}` });
    return { id, num: d.num, statut: d.statut, reste: resteAPayer(d) };
  });
};

/** Recomptage du solde : RAF et Direction (et le support) */
function exigerRecomptage(request) {
  const u = utilisateurCaisse(request);
  if (!peutRecompterSolde({ ...u, support: request.auth.token.t === true })) {
    throw new ErreurCaisse("permission-denied", "Réservé à la RAF et à la Direction générale.");
  }
  return u;
}

/** Approvisionnement : RAF et Direction, ou caisse habilitée avec son code (point 11) */
async function exigerApprovisionnement(request) {
  const u = utilisateurCaisse(request);
  if (peutRecompterSolde({ ...u, support: request.auth.token.t === true })) return u;
  const payeur = await profilPayeur(request);
  await verifierCodePersonnel(payeur.uid, request.data?.code);
  return payeur;
}

/** Approvisionnement de la caisse : le solde augmente */
async function approvisionnerCaisse(request) {
  const u = await exigerApprovisionnement(request);
  const montant = montantMouvement(request.data?.montant);
  if (!montant) throw new ErreurCaisse("invalid-argument", "Montant invalide.");
  const compte = compteSaisi(request.data?.compte);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    tx.set(refSolde(compte), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, { type: "appro", compte, montant, at: now, par: signature(u), note: texte(request.data?.note) });
  });
  return { ok: true };
}

/** Solde de départ ou recomptage : le solde devient le montant compté (l'écart est tracé) */
async function definirSoldeCaisse(request) {
  const u = exigerRecomptage(request);
  const brut = Math.round(Number(String(request.data?.montant ?? "").replace(/[\s ]/g, "")));
  if (!Number.isFinite(brut) || brut < 0) throw new ErreurCaisse("invalid-argument", "Montant invalide.");
  const compte = compteSaisi(request.data?.compte);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(refSolde(compte));
    const avant = s.exists ? Number(s.data().montant) || 0 : null;
    tx.set(refSolde(compte), { montant: brut, definiLe: FieldValue.serverTimestamp(), majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, {
      type: "solde", compte, montant: brut, avant, ecart: avant === null ? null : brut - avant,
      at: now, par: signature(u), note: texte(request.data?.note),
    });
  });
  return { ok: true };
}

/** Reçu de paiement / preuve de transfert, joint par la caisse */
const joindreRecuPaiementDemande = (request) => agir(request, (d, u, config, now) =>
  joindreRecuPaiement(d, u, config, { now, photo: photoPropre(request.data?.photo, now), photos: photosPropres(request.data?.photos, now), note: texte(request.data?.note), acompteId: texte(request.data?.acompteId, 10) }));

/** Pièce justificative de la dépense (et photo des articles achetés), jointe par le demandeur */
const joindreJustificatifDemande = (request) => agir(request, (d, u, config, now) =>
  joindreJustificatif(d, u, config, {
    now, photo: photoPropre(request.data?.photo, now), photoArticles: photoPropre(request.data?.photoArticles, now), note: texte(request.data?.note),
    sansRecu: texte(request.data?.sansRecu), nature: texte(request.data?.nature, 30),
  }));
/**
 * Pièce justificative d'une demande d'achat de la Maintenance (miroir `pdr-…`), jointe depuis la Maintenance
 * (26/10/2026) : le maintenancier demandeur n'a pas toujours de rôle Caisse. Mêmes règles que dans la Caisse
 * (facture, reçu d'achat ou reçu de prestation ; jamais la preuve de transfert Wave ; « pas de reçu » motivé).
 */
const joindreJustificatifPdr = (request) => {
  if (!request.auth || request.auth.token.actif !== true) throw new ErreurCaisse("permission-denied", "Compte actif requis.");
  const pdr = String(request.data?.pdr || "");
  if (!pdr) throw new ErreurCaisse("invalid-argument", "Demande d'achat manquante.");
  const t = request.auth.token;
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", roles: ROLES[t.c] ? [t.c] : [], support: t.t === true };
  return agir({ ...request, data: { ...request.data, id: `pdr-${pdr}` } }, (d, u2, config, now) => {
    if (d.origine?.pdr !== pdr) throw new Error("Demande d'achat introuvable dans la Caisse.");
    return joindreJustificatif(d, u2, config, {
      now, photo: photoPropre(request.data?.photo, now), note: texte(request.data?.note),
      sansRecu: texte(request.data?.sansRecu), nature: texte(request.data?.nature, 30),
    });
  }, null, u);
};
/** Opération sans reçu validée ou refusée par la Direction (formation du 19/10/2026, point 15) */
const deciderSansRecuDemande = (request) => agir(request, (d, u, config, now) =>
  deciderSansRecu(d, u, config, { now, decision: request.data?.decision === "valider" ? "valider" : "refuser", note: texte(request.data?.note) }));

/**
 * Recopie l'état affiché dans les demandes écrites avant la v52 (sans champ `etat`), une seule fois :
 * lancé automatiquement par l'application d'un compte DG ou support. Marqueur : caisse_config/migrations.etats
 */
async function recalculerEtatsDemandes(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("demandes").get();
  let n = 0;
  let batch = db().batch();
  for (const doc of snap.docs) {
    const etat = etatDe(doc.data());
    if (doc.data().etat === etat) continue;
    batch.update(doc.ref, { etat });
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { etats: Date.now() }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

/**
 * Validation finale de M. ou Mme SOULAMA (v67) ajoutée aux demandes déjà en circuit, une seule fois :
 * lancé automatiquement par le premier compte DG qui ouvre la Caisse. Marqueur : caisse_config/migrations.finale
 */
async function migrerValidationFinale(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("demandes").where("statut", "in", ["attente", "valide"]).get();
  const now = Date.now();
  let n = 0;
  let batch = db().batch();
  for (const doc of snap.docs) {
    const d = ajouterValidationFinale(doc.data(), now);
    if (!d) continue;
    batch.set(doc.ref, avecEtat(d));
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { finale: now }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

/**
 * Rectification de la Direction du 30/11/2026 : rations, transport et carburant des opérations en attente remis au
 * circuit N1 (TRAORE IBRAHIMA) → RH (Mme SORO, rations et transport) → RAF → SOULAMA, une seule fois : lancé
 * automatiquement par le premier compte DG qui ouvre la Caisse. Marqueur : caisse_config/migrations.circuitN1Rh
 */
async function ajusterCircuitsN1Rh(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("demandes").where("type", "in", ["ration", "transport", "carburant"]).where("statut", "==", "attente").get();
  const now = Date.now();
  let n = 0;
  let batch = db().batch();
  for (const doc of snap.docs) {
    const d = ajusterCircuitN1Rh(doc.data(), now);
    if (!d) continue;
    batch.set(doc.ref, avecEtat(d));
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { circuitN1Rh: now }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

/**
 * Mouvements écrits avant la v57 : compte (tous sur le solde Wave) et résumé de la demande complétés
 * (filtres des opérations journalières, lecture par le N1). Une seule fois : migrations.mouvements
 */
async function completerMouvements(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction.");
  const snap = await db().collection("caisse_mouvements").get();
  const demandes = new Map();
  let batch = db().batch();
  let n = 0;
  for (const doc of snap.docs) {
    const m = doc.data();
    const maj = {};
    if (!m.compte) maj.compte = "wave";
    if (m.type === "paiement" && m.demande?.id && m.demande.type === undefined) {
      if (!demandes.has(m.demande.id)) demandes.set(m.demande.id, await db().doc(`demandes/${m.demande.id}`).get());
      const d = demandes.get(m.demande.id);
      if (d.exists) maj.demande = { ...resumeDemande(m.demande.id, d.data()), mode: m.demande.mode || d.data().mode };
    }
    if (!Object.keys(maj).length) continue;
    batch.update(doc.ref, maj);
    if (++n % 400 === 0) { await batch.commit(); batch = db().batch(); }
  }
  batch.set(db().doc("caisse_config/migrations"), { mouvements: Date.now() }, { merge: true });
  await batch.commit();
  return { ok: true, n };
}

// Planning (SAF, 29/10/2026) : pas de droit à la nourriture sans inscription, ni un jour non travaillé au calendrier (blocage actif)
async function controlerPlanningNourriture(v) {
  // Sites d'entraînement (v376) : ni planning, ni pointage, ni sanction (personne n'y travaille réellement)
  if (estDemandeEntrainement(v)) return;
  // Sanction validée (mise à pied, licenciement) : ni ration, ni plat, ni transport, ni frais de route (David, 10/11/2026)
  await bloquerSiSanction(personnesSousSanction(v));
  // Frais de route : chauffeurs de la liste du personnel seulement (David, 10/11/2026)
  if (v?.type === "route") {
    const s = await db().doc("caisse_config/personnel").get();
    const non = nonChauffeursRoute(v, s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : []);
    if (non.length) throw new ErreurCaisse("failed-precondition", texteNonChauffeursRoute(non));
  }
  const p = await planningSiBlocage();
  const refus = p ? refusNourriture(v, p.index, await casesDesMois(moisDesNourritures(v))) : [];
  if (refus.length) throw new ErreurCaisse("failed-precondition", texteRefusNourriture(refus));
  // Processus de Mme SOULAMA (08/11/2026) : ration ou plat seulement pour une personne pointée et confirmée ce jour-là
  const dates = datesAPointer(v);
  if (!dates.length && !refusPresence(v).length) return;
  const { jours, engages } = await presencesDuPointage(dates);
  const absents = refusPresence(v, indexPresences(jours), new Set(engages));
  if (absents.length) throw new ErreurCaisse("failed-precondition", texteRefusPresence(absents, v.type));
}

/**
 * Journées du pointage de ces dates (nom, date, site, situation, état seulement) et journées déjà engagées dans un lot de
 * rations du Pointage dont la demande n'est ni rejetée ni annulée (clés nom + date)
 */
async function presencesDuPointage(dates) {
  const ds = [...new Set(dates)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 30);
  if (!ds.length) return { jours: [], engages: [] };
  const brut = (await db().collection("pointage_jours").where("date", "in", ds).get()).docs.map((x) => x.data());
  const jours = brut.map((j) => ({ nom: j.nom, date: j.date, cle: j.cle, site: j.site || "", situation: j.situation || "", etat: j.etat || "attendu", fonction: j.fonction || "" }));
  const confirmes = jours.filter((j) => j.etat === "validee" && j.cle);
  const droits = await Promise.all(confirmes.map((j) => db().doc(`rations_droits/${j.date}_${j.cle}`).get()));
  const demandesLues = new Map();
  const engages = [];
  for (let i = 0; i < confirmes.length; i++) {
    const x = droits[i];
    if (!x.exists || x.data().libere) continue;
    const id = x.data().demande;
    if (!demandesLues.has(id)) demandesLues.set(id, id ? (await db().doc(`demandes/${id}`).get()).data() : null);
    const dem = demandesLues.get(id);
    if (dem && !["refuse", "annule"].includes(dem.statut)) engages.push(clePresence(confirmes[i].nom, confirmes[i].date));
  }
  return { jours: jours.map(({ cle, ...j }) => j), engages };
}

/** Pointages confirmés pour le formulaire de ration ou de plat (tout membre de la Caisse) */
async function presencesNourriture(request) {
  utilisateurCaisse(request);
  const dates = Array.isArray(request.data?.dates) ? request.data.dates.map(String) : [];
  return presencesDuPointage(dates);
}

const modifierDemande = async (request) => {
  await controlerPlanningNourriture(valeursPropres(request.data?.v, Date.now()));
  const autres = await demandesRecentes(request.data?.v?.date);
  return agir(request, (d, u, config, now) => {
    if (demandeHorsModuleHse(u.roles, request.data?.v)) throw new ErreurCaisse("failed-precondition", MESSAGE_HSE_PAR_LE_MODULE);
    return modifier(d, valeursPropres(request.data?.v, now), u, config, { now, nouvellesPhotos: photosPropres(request.data?.photos, now), autres });
  });
};

const annulerDemande = (request) => agir(request, (d, u, config, now) =>
  annuler(d, u, config, { now, motif: texte(request.data?.motif) }));

/** Paramètres de la caisse : réservés à la DG */
async function enregistrerConfigCaisse(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Paramètres réservés à la Direction générale.");
  const { config, erreurs } = validerConfig(request.data?.config);
  if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs.join(" "));
  await db().doc("caisse_config/config").set({
    ...config, modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom },
  });
  return { ok: true };
}

/** Liste du personnel (bénéficiaires) : enregistrée par la DG depuis les Paramètres */
async function enregistrerPersonnel(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG")) throw new ErreurCaisse("permission-denied", "Réservé à la Direction générale.");
  // Sans liste fournie : liste de départ (paie de septembre 2026)
  const initiale = !Array.isArray(request.data?.personnel);
  const { personnel, erreurs } = validerPersonnel(initiale ? personnelInitial.personnel : request.data.personnel);
  if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs.slice(0, 5).join(" "));
  await db().doc("caisse_config/personnel").set({
    personnel, source: initiale ? personnelInitial.source : "Modifiée dans les Paramètres",
    modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom },
  });
  return { nombre: personnel.length };
}

/** Modification ou retrait d'une personne (tableau du personnel) : Direction et support ; transaction sur la liste */
async function modifierPersonneCaisse(request) {
  const u = { ...utilisateurCaisse(request), support: request.auth.token.t === true };
  if (!u.roles.includes("DG") && !u.support) throw new ErreurCaisse("permission-denied", "Réservé à la Direction générale.");
  const ref = db().doc("caisse_config/personnel");
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
    const p = request.data?.personne || null;
    const { personnel, erreurs } = modifierPersonneListe(liste, request.data?.nomAvant, p);
    if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs.slice(0, 3).join(" "));
    tx.set(ref, { personnel, source: "Modifiée dans les Paramètres", modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom } }, { merge: true });
    return { nombre: personnel.length };
  });
}

/** Ajout d'une personne à la liste : Direction, RAF, support ; superviseurs : chauffeurs seulement ; le reste de la liste n'est pas touché */
async function ajouterPersonneCaisse(request) {
  const u = { ...utilisateurCaisse(request), support: request.auth.token.t === true };
  const droit = droitAjoutPersonne(u, (await db().doc("ops_config/config").get()).data());
  if (!droit) throw new ErreurCaisse("permission-denied", "Réservé à la RAF, à la Direction générale et aux superviseurs (chauffeurs).");
  const ref = db().doc("caisse_config/personnel");
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const liste = s.exists && Array.isArray(s.data().personnel) ? s.data().personnel : [];
    if (!liste.length) throw new ErreurCaisse("failed-precondition", "La liste du personnel n'est pas encore chargée.");
    const { personnel, nom, erreurs } = ajouterPersonne(liste, request.data?.personne, { chauffeursSeulement: droit === "chauffeurs", confirmeProche: request.data?.confirmeProche === true });
    if (erreurs.length) throw new ErreurCaisse("invalid-argument", erreurs[0]);
    tx.set(ref, { personnel, modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom } }, { merge: true });
    return { nom, nombre: personnel.length };
  });
}

/** Sites ajoutés par l'administrateur (DG ou support) : config/sites { ajouts } */
async function modifierSites(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.includes("DG") && request.auth.token.t !== true) throw new ErreurCaisse("permission-denied", "Réservé à la Direction générale.");
  const ref = db().doc("config/sites");
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const ajouts = s.exists && Array.isArray(s.data().ajouts) ? s.data().ajouts : [];
    let liste;
    if (request.data?.action === "retirer") {
      liste = ajouts.filter((n) => n !== request.data?.nom);
    } else {
      const r = verifierNouveauSite(request.data?.nom, ajouts);
      if (r.erreur) throw new ErreurCaisse("invalid-argument", r.erreur);
      liste = [...ajouts, r.nom];
    }
    tx.set(ref, { ajouts: liste, modifieLe: FieldValue.serverTimestamp(), modifiePar: { uid: u.uid, nom: u.nom } });
    return { ajouts: liste };
  });
}

// ---------- Pneus (registre unique partagé avec la Maintenance) ----------
const ROLES_PNEUS = ["CAISSE", "RAF", "DG", "TECH", "OPS"];
function exigerPneus(request) {
  const u = utilisateurCaisse(request);
  if (!u.roles.some((r) => ROLES_PNEUS.includes(r)) && request.auth.token.t !== true) {
    throw new ErreurCaisse("permission-denied", "Réservé à la caisse, à la RAF, à la DG et aux responsables.");
  }
  return u;
}
/** Règle non respectée dans une opération pneu (Error simple) → message lisible */
function regle(fn) {
  try { return fn(); } catch (e) {
    if (e instanceof ErreurCaisse) throw e;
    throw new ErreurCaisse("failed-precondition", e.message);
  }
}
const series = (l) => [...new Set((Array.isArray(l) ? l : []).map(normaliserSerie).filter(Boolean))];

/** Réception d'un lot : numéro PN-AAMM-NNN, pneus créés au dépôt, journal, dans une seule transaction */
async function receptionnerLotPneus(request) {
  // Avenant V94 (§7.1) : le stock physique des pneus est alimenté dans la Maintenance (Stock > Pneumatiques) ;
  // la Caisse consulte les lots, achats et paiements
  throw new ErreurCaisse("failed-precondition", "Les lots de pneus se reçoivent maintenant dans la Maintenance (Stock > Pneumatiques > Réception d'un lot). La Caisse les consulte.");
  // eslint-disable-next-line no-unreachable
  const u = exigerPneus(request);
  const d = request.data || {};
  const liste = (Array.isArray(d.series) ? d.series : []).map(normaliserSerie).filter(Boolean);
  if (liste.length > MAX_PNEUS_OPERATION) throw new ErreurCaisse("invalid-argument", `${MAX_PNEUS_OPERATION} pneus maximum par réception.`);
  const v = {
    date: texte(d.v?.date, 10), fourn: texte(d.v?.fourn, 80), fact: texte(d.v?.fact, 60), marque: texte(d.v?.marque, 40),
    dim: texte(d.v?.dim, 40), qual: texte(d.v?.qual, 20) || "Neuf", pu: Math.round(Number(d.v?.pu) || 0),
    qte: parseInt(d.v?.qte, 10) || 0, dem: texte(d.v?.dem, 20), note: texte(d.v?.note), series: liste,
  };
  const mois = moisDe(v.date);
  if (!/^\d{4}-\d{2}$/.test(mois)) throw new ErreurCaisse("invalid-argument", "Date invalide.");
  const config = await lireConfig();
  const now = Date.now();
  const photos = photosPropres(d.photos, now);
  const refCompteur = db().doc(`compteurs/${cleCompteur("PN", mois)}`);
  return db().runTransaction(async (tx) => {
    const refs = liste.map((s) => db().doc(`pneus/${cleSerie(s)}`));
    const snaps = refs.length ? await tx.getAll(...refs) : [];
    const existants = {};
    snaps.forEach((s) => { if (s.exists) existants[s.id] = s.data(); });
    const ctl = controlerReception(v, { pneus: existants, photos: photos.length, demandes: [], aujourdhui: aujourdhui() });
    if (ctl.bloquant) throw new ErreurCaisse("failed-precondition", ctl.checks.find((c) => c.s === "ko").m);
    const c = await tx.get(refCompteur);
    const n = ((c.exists && c.data().n) || 0) + 1;
    const lot = formaterNumero("PN", mois, n);
    const pneus = pneusDeReception(v, { lot, depot: config.depot, now, utilisateur: u });
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(db().doc(`lots_pneus/${lot}`), {
      num: lot, date: v.date, fournisseur: v.fourn, fact: v.fact, marque: v.marque.toUpperCase(), dim: v.dim, qual: v.qual,
      pu: v.pu, qte: v.qte, total: v.pu * v.qte, dem: v.dem, note: v.note, photos, series: pneus.map((p) => p.serial),
      par: { uid: u.uid, nom: u.nom }, createdAt: now,
    });
    for (const p of pneus) {
      tx.set(db().doc(`pneus/${p.cle}`), { ...p, updatedAt: FieldValue.serverTimestamp() });
      tx.set(db().collection("journal_pneus").doc(), {
        ...ligneJournalCaisse({ now, type: "STOCK - ENTREE", pneu: p, site: config.depot, utilisateur: u, obs: `Achat ${lot} · ${v.fourn} · ${v.fact}`, bon: lot }),
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    return { lot, nombre: pneus.length };
  });
}

/** Applique une règle (envoi ou retour) à une liste de pneus, avec journal, dans une transaction */
async function deplacerPneus(request, appliquer) {
  const u = exigerPneus(request);
  const liste = series(request.data?.series);
  if (!liste.length) throw new ErreurCaisse("invalid-argument", "Aucun pneu sélectionné.");
  if (liste.length > MAX_PNEUS_OPERATION) throw new ErreurCaisse("invalid-argument", `${MAX_PNEUS_OPERATION} pneus maximum à la fois.`);
  const config = await lireConfig();
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const refs = liste.map((s) => db().doc(`pneus/${cleSerie(s)}`));
    const snaps = await tx.getAll(...refs);
    const operations = snaps.map((s, i) => {
      if (!s.exists) throw new ErreurCaisse("not-found", `Pneu ${liste[i]} introuvable.`);
      return { ref: refs[i], ...regle(() => appliquer(s.data(), config)) };
    });
    for (const o of operations) {
      tx.set(o.ref, { ...o.pneu, updatedAt: FieldValue.serverTimestamp() });
      tx.set(db().collection("journal_pneus").doc(), {
        ...ligneJournalCaisse({ now, type: o.type, pneu: o.pneu, site: o.pneu.lieu || "", utilisateur: u, obs: o.note }),
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    return { nombre: operations.length };
  });
}

/** Envoi vers un site (pneus au dépôt ou sur un site, non montés) */
const transfererPneus = (request) => {
  const site = texte(request.data?.site, 60);
  return deplacerPneus(request, (pneu) => transfererVersSite(pneu, {
    site, remisA: texte(request.data?.remisA, 80), convoi: texte(request.data?.convoi, 40),
  }));
};

/** Retour au dépôt de pneus restés sur un site */
const retournerPneusAuDepot = (request) => deplacerPneus(request, (pneu, config) =>
  retourAuDepot(pneu, { depot: config.depot, motif: texte(request.data?.motif) }));

export const COMMANDES_CAISSE = {
  creerDemande, validerDemande, validerDemandesGroupe, refuserDemande, refuserPaiementDemande, payerAcompteDemande, demanderInfosDemande, repondreInfosDemande, deciderSansRecuDemande, payerDemande, joindreRecuPaiementDemande, joindreJustificatifDemande, joindreJustificatifPdr,
  recalculerEtatsDemandes, completerMouvements, migrerValidationFinale, ajusterCircuitsN1Rh, definirCodeCaisse: definirCodePersonnel, reinitialiserCodeCaisse, habiliterPayeur,
  modifierDemande, annulerDemande, enregistrerConfigCaisse, enregistrerPersonnel, ajouterPersonne: ajouterPersonneCaisse, modifierPersonne: modifierPersonneCaisse,
  approvisionnerCaisse, definirSoldeCaisse, modifierSites, presencesNourriture,
  receptionnerLotPneus, transfererPneus, retournerPneusAuDepot,
};
