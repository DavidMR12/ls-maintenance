// =============================================================
// Registre modifiable du parc (v184, demande du 04/11/2026) : ajout, modification, retrait et restauration d'un camion
// ou d'un engin par les superviseurs (Opérations), les responsables et coordinateurs, le responsable Maintenance, la
// Direction et le support. Logique : shared/maintenance/registre.js.
//   mnt_config/parc   { fiches: { [cle]: { fiche, retire, creePar, par, at } }, journal: [...] } (lisible par tout compte actif)
//   mnt_parc/{cle}    état du matériel : créé « à confirmer » à l'ajout, `retire` et sans site au retrait
// Rien n'est jamais effacé : un matériel retiré garde ses saisies, ses tickets et son historique.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { fusionnerConfigOps, cleVehiculeOps } from "./shared/operations/index.js";
import { cleMateriel } from "./shared/maintenance/etats.js";
import { plateKey } from "./shared/maintenance/parc-base.js";
import {
  peutGererParc, peutSortirDuSite, nettoyerFiche, fusionnerRegistre, controlerFiche, avecAncienneImmat, differencesFiche, categorieParc,
} from "./shared/maintenance/registre.js";

const db = () => getFirestore();
class ErreurParc extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurParc(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const REF = () => db().doc("mnt_config/parc");
const JOURNAL_MAX = 400;

async function gestionnaire(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutGererParc(u, cfg)) refus("Réservé aux superviseurs, aux responsables des opérations, au responsable Maintenance et à la Direction.", "permission-denied");
  return u;
}
const ligneJournal = (u, action, materiel, details = [], motif = "") => ({ at: Date.now(), par: { uid: u.uid, nom: u.nom }, action, materiel, details, ...(motif ? { motif } : {}) });

/** Ajout (sans `cle`) ou modification (`cle` = matériel existant) */
async function enregistrerEnginParc(request) {
  const u = await gestionnaire(request);
  const cle = request.data?.cle ? plateKey(request.data.cle) : null;
  const saisie = nettoyerFiche(request.data?.fiche || {});
  const motif = texte(request.data?.motif);
  let resultat;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(REF());
    const d = s.exists ? s.data() : {};
    const fiches = { ...(d.fiches || {}) };
    const tous = fusionnerRegistre(fiches);
    const avant = cle ? tous.find((e) => e.cle === cle) : null;
    if (cle && !avant) refus("Matériel introuvable dans le registre.", "not-found");
    if (avant?.retire) refus("Matériel retiré : le restaurer avant de le modifier.");
    if (cle && motif.length < 4) refus("Indiquer le motif de la modification.");
    const fiche = avecAncienneImmat(saisie, avant);
    const erreur = controlerFiche(fiche, tous, cle);
    if (erreur) refus(erreur);
    const details = cle ? differencesFiche(avant, fiche) : [];
    if (cle && !details.length) refus("Aucun changement.");
    const k = cle || plateKey(fiche.id);
    fiches[k] = { ...(fiches[k] || {}), fiche, retire: null, ...(cle ? {} : { creePar: { uid: u.uid, nom: u.nom }, creeLe: Date.now() }), par: { uid: u.uid, nom: u.nom }, at: Date.now() };
    const journal = [ligneJournal(u, cle ? "modification" : "ajout", fiche.id, details, motif), ...(d.journal || [])].slice(0, JOURNAL_MAX);
    // État du parc : le matériel ajouté (ou réimmatriculé) apparaît « à confirmer » ; les informations suivent la fiche
    const refEtat = db().doc(`mnt_parc/${cleMateriel(fiche.id)}`);
    const etat = await tx.get(refEtat);
    tx.set(REF(), { fiches, journal, maj: Date.now() }, { merge: true });
    const infos = { immat: fiche.id, categorie: categorieParc(fiche.famille), marque: fiche.marque, famille: fiche.famille, retire: false };
    if (etat.exists) tx.set(refEtat, infos, { merge: true });
    else tx.set(refEtat, { cle: cleMateriel(fiche.id), ...infos, site: null, etat: "a_confirmer", depuis: Date.now(), motif: "", episode: null, retour: null, confirmeLe: null, panneActive: null, creneauOps: null, majLe: Date.now() });
    if (avant && cleMateriel(avant.id) !== cleMateriel(fiche.id)) tx.set(db().doc(`mnt_parc/${cleMateriel(avant.id)}`), { retire: true, site: null, remplacePar: fiche.id }, { merge: true });
    resultat = { ok: true, cle: k, id: fiche.id };
  });
  return resultat;
}

/** Retrait (vente, réforme, fin de sous-traitance, erreur de saisie) : motif obligatoire, aucune affectation active */
async function retirerEnginParc(request) {
  const u = await gestionnaire(request);
  const cle = plateKey(request.data?.cle);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif du retrait.");
  const affectations = (await db().collection("ops_affectations").where("type", "==", "vehicule").where("statut", "==", "actif").get()).docs.map((x) => x.data());
  await db().runTransaction(async (tx) => {
    const s = await tx.get(REF());
    const d = s.exists ? s.data() : {};
    const fiches = { ...(d.fiches || {}) };
    const e = fusionnerRegistre(fiches).find((x) => x.cle === cle);
    if (!e) refus("Matériel introuvable dans le registre.", "not-found");
    if (e.retire) refus("Ce matériel est déjà retiré.");
    const ecritures = new Set([e.id, e.cle, ...(e.alias || [])].map(cleVehiculeOps));
    const a = affectations.find((x) => ecritures.has(cleVehiculeOps(x.nom)));
    if (a) refus(`${e.id} est encore affecté à ${a.contexte || "un site"} dans les Opérations : terminer d'abord son affectation.`);
    const { cle: _c, origine: _o, modifie: _m, retire: _r, ajoutePar: _a, ...fiche } = e;
    fiches[cle] = { ...(fiches[cle] || {}), fiche: fiches[cle]?.fiche || fiche, retire: { at: Date.now(), par: { uid: u.uid, nom: u.nom }, motif }, par: { uid: u.uid, nom: u.nom }, at: Date.now() };
    tx.set(REF(), { fiches, journal: [ligneJournal(u, "retrait", e.id, [], motif), ...(d.journal || [])].slice(0, JOURNAL_MAX), maj: Date.now() }, { merge: true });
    tx.set(db().doc(`mnt_parc/${cleMateriel(e.id)}`), { retire: true, site: null }, { merge: true });
  });
  return { ok: true };
}

/** Restauration d'un matériel retiré (retour sur le parc, retrait par erreur) */
async function restaurerEnginParc(request) {
  const u = await gestionnaire(request);
  const cle = plateKey(request.data?.cle);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de la remise en service dans la flotte.");
  await db().runTransaction(async (tx) => {
    const s = await tx.get(REF());
    const d = s.exists ? s.data() : {};
    const fiches = { ...(d.fiches || {}) };
    const tous = fusionnerRegistre(fiches);
    const e = tous.find((x) => x.cle === cle);
    if (!e?.retire) refus("Ce matériel n'est pas retiré.");
    const conflit = controlerFiche({ id: e.id, famille: e.famille, marque: e.marque || "—", compteur: e.compteur || "km", alias: e.alias || [] }, tous.filter((x) => !x.retire), cle);
    if (conflit) refus(conflit);
    fiches[cle] = { ...fiches[cle], retire: null, par: { uid: u.uid, nom: u.nom }, at: Date.now() };
    tx.set(REF(), { fiches, journal: [ligneJournal(u, "restauration", e.id, [], motif), ...(d.journal || [])].slice(0, JOURNAL_MAX), maj: Date.now() }, { merge: true });
    tx.set(db().doc(`mnt_parc/${cleMateriel(e.id)}`), { cle: cleMateriel(e.id), immat: e.id, categorie: categorieParc(e.famille), marque: e.marque || "", famille: e.famille, retire: false, etat: "a_confirmer", depuis: Date.now() }, { merge: true });
  });
  return { ok: true };
}

/**
 * Sortie d'un matériel d'un site dans la Maintenance (demande du 09/11/2026) : le site de la Maintenance vient des
 * affectations des Opérations, mais une panne déclarée sur un matériel sans affectation lui donne le site de la
 * déclaration. Sans affectation active, la RAF, la Direction ou le responsable Maintenance l'en sortent, avec un motif :
 * il passe « Non affecté » (hors des totaux et des immobilisations du site). Son état et son historique restent.
 */
async function sortirMaterielDuSite(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
  const cfg = fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
  if (!peutSortirDuSite(u, cfg)) refus("Réservé à la RAF, à la Direction et au responsable Maintenance.", "permission-denied");
  const cle = cleMateriel(request.data?.immat);
  if (!cle) refus("Matériel manquant.");
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de la sortie du site.");
  const affectations = (await db().collection("ops_affectations").where("type", "==", "vehicule").where("statut", "==", "actif").get()).docs.map((x) => x.data());
  let ancien = null;
  let immat = cle;
  await db().runTransaction(async (tx) => {
    const ref = db().doc(`mnt_parc/${cle}`);
    const [s, sp] = [await tx.get(ref), await tx.get(REF())];
    const m = s.exists ? s.data() : null;
    if (!m?.site) refus("Ce matériel n'est rattaché à aucun site dans la Maintenance.");
    immat = m.immat || cle;
    const d = sp.exists ? sp.data() : {};
    const e = fusionnerRegistre(d.fiches || {}).find((x) => [x.id, x.cle, ...(x.alias || [])].some((k) => cleMateriel(k) === cle));
    const ecritures = new Set([immat, cle, ...(e ? [e.id, e.cle, ...(e.alias || [])] : [])].map(cleVehiculeOps));
    const a = affectations.find((x) => ecritures.has(cleVehiculeOps(x.nom)));
    if (a) refus(`${immat} est affecté à ${a.contexte || "un site"} dans les Opérations : le sortir par Opérations > Affectations.`);
    ancien = m.site;
    const sortie = { at: Date.now(), par: { uid: u.uid, nom: u.nom }, site: ancien, motif };
    tx.set(ref, { site: null, sortieSite: sortie, majLe: Date.now() }, { merge: true });
    tx.set(REF(), { journal: [ligneJournal(u, "sortie_site", immat, [`Sorti de ${ancien} (Maintenance)`], motif), ...(d.journal || [])].slice(0, JOURNAL_MAX), maj: Date.now() }, { merge: true });
  });
  return { ok: true, site: ancien, immat };
}

export const COMMANDES_PARC = { enregistrerEnginParc, retirerEnginParc, restaurerEnginParc, sortirMaterielDuSite };
