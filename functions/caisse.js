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
import { verifierNouveauSite } from "./shared/sites.js";
import {
  ROLES, fusionnerConfig, validerConfig, cleCompteur, formaterNumero, moisDe, ErreurMetier,
  creerDemande as transitionCreer, valider, refuser, payer, joindreRecu, modifier, annuler, validerPersonnel,
  peutVoirSolde, montantMouvement,
} from "./shared/caisse/index.js";

const db = () => getFirestore();

class ErreurCaisse extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Utilisateur Caisse à partir de l'appelant : { uid, nom, roles } */
function utilisateurCaisse(request) {
  if (!request.auth) throw new ErreurCaisse("unauthenticated", "Connexion requise.");
  const t = request.auth.token;
  if (t.actif !== true || !ROLES[t.c]) throw new ErreurCaisse("permission-denied", "Accès à la Caisse requis.");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roles: [t.c] };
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
  };
}
const photosPropres = (l, now) => (Array.isArray(l) ? l : []).slice(0, 20).map((p) => photoPropre(p, now)).filter(Boolean);

/** Nouvelle demande : numéro LS-AAMM-NNN attribué dans la même transaction que l'écriture */
async function creerDemande(request) {
  const u = utilisateurCaisse(request);
  const v = request.data?.v || {};
  const config = await lireConfig();
  const now = Date.now();
  const photos = photosPropres(request.data?.photos, now);
  // Contrôles avant de consommer un numéro (lève une erreur si un contrôle bloque)
  metier(() => transitionCreer(v, u, config, { now, num: "", photos }));
  const mois = moisDe(v.date);
  if (!/^\d{4}-\d{2}$/.test(mois)) throw new ErreurCaisse("invalid-argument", "Date invalide.");
  const refCompteur = db().doc(`compteurs/${cleCompteur("LS", mois)}`);
  const refDemande = db().collection("demandes").doc();
  return db().runTransaction(async (tx) => {
    const c = await tx.get(refCompteur);
    const n = ((c.exists && c.data().n) || 0) + 1;
    const num = formaterNumero("LS", mois, n);
    const d = metier(() => transitionCreer(v, u, config, { now, num, photos }));
    tx.set(refCompteur, { n, at: FieldValue.serverTimestamp() });
    tx.set(refDemande, d);
    return { id: refDemande.id, num, etape: d.circuit[0]?.label || "" };
  });
}

/**
 * Applique une transition à une demande existante, dans une transaction.
 * `ensuite(tx, d, u, now)` : écritures supplémentaires dans la même transaction (solde de la caisse).
 */
async function agir(request, appliquer, ensuite = null) {
  const u = utilisateurCaisse(request);
  const id = String(request.data?.id || "");
  if (!id) throw new ErreurCaisse("invalid-argument", "Demande manquante.");
  const config = await lireConfig();
  const ref = db().doc(`demandes/${id}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ErreurCaisse("not-found", "Demande introuvable.");
    const now = Date.now();
    const d = metier(() => appliquer(snap.data(), u, config, now));
    tx.set(ref, d);
    if (ensuite) ensuite(tx, d, u, now);
    return { id, num: d.num, statut: d.statut };
  });
}

const texte = (s, max = 300) => String(s || "").trim().slice(0, max);

const validerDemande = (request) => agir(request, (d, u, config, now) =>
  valider(d, u, config, { now, note: texte(request.data?.note) }));

const refuserDemande = (request) => agir(request, (d, u, config, now) =>
  refuser(d, u, config, { now, motif: texte(request.data?.motif) }));

// Solde de la caisse (voir shared/caisse/solde.js)
const refSolde = () => db().doc("caisse_solde/actuel");
const signature = (u) => ({ uid: u.uid, nom: u.nom });
function ecrireMouvement(tx, m) {
  tx.set(db().collection("caisse_mouvements").doc(), { ...m, enregistreLe: FieldValue.serverTimestamp() });
}

/** Paiement : la demande passe « payée » et son total sort du solde, dans la même transaction */
const payerDemande = (request) => agir(request, (d, u, config, now) => {
  const mode = config.modes.includes(request.data?.mode) ? request.data.mode : d.mode;
  return payer(d, u, config, { now, mode, ref: texte(request.data?.ref, 120), photo: photoPropre(request.data?.photo, now) });
}, (tx, d, u, now) => {
  tx.set(refSolde(), { montant: FieldValue.increment(-d.total), majLe: FieldValue.serverTimestamp() }, { merge: true });
  ecrireMouvement(tx, {
    type: "paiement", montant: -d.total, at: now, par: signature(u),
    demande: { id: request.data.id, num: d.num, objet: d.objet, benef: d.benef, mode: d.paiement?.mode || d.mode },
  });
});

/** Solde : seulement la RAF et la DG (et le support) */
function exigerSolde(request) {
  const u = utilisateurCaisse(request);
  if (!peutVoirSolde({ ...u, support: request.auth.token.t === true })) {
    throw new ErreurCaisse("permission-denied", "Réservé à la RAF et à la Direction générale.");
  }
  return u;
}

/** Approvisionnement de la caisse : le solde augmente */
async function approvisionnerCaisse(request) {
  const u = exigerSolde(request);
  const montant = montantMouvement(request.data?.montant);
  if (!montant) throw new ErreurCaisse("invalid-argument", "Montant invalide.");
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    tx.set(refSolde(), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, { type: "appro", montant, at: now, par: signature(u), note: texte(request.data?.note) });
  });
  return { ok: true };
}

/** Solde de départ ou recomptage : le solde devient le montant compté (l'écart est tracé) */
async function definirSoldeCaisse(request) {
  const u = exigerSolde(request);
  const brut = Math.round(Number(String(request.data?.montant ?? "").replace(/[\s ]/g, "")));
  if (!Number.isFinite(brut) || brut < 0) throw new ErreurCaisse("invalid-argument", "Montant invalide.");
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(refSolde());
    const avant = s.exists ? Number(s.data().montant) || 0 : null;
    tx.set(refSolde(), { montant: brut, majLe: FieldValue.serverTimestamp() }, { merge: true });
    ecrireMouvement(tx, {
      type: "solde", montant: brut, avant, ecart: avant === null ? null : brut - avant,
      at: now, par: signature(u), note: texte(request.data?.note),
    });
  });
  return { ok: true };
}

const joindreRecuDemande = (request) => agir(request, (d, u, config, now) =>
  joindreRecu(d, u, config, {
    now, photo: photoPropre(request.data?.photo, now), photoArticles: photoPropre(request.data?.photoArticles, now), note: texte(request.data?.note),
  }));

const modifierDemande = (request) => agir(request, (d, u, config, now) =>
  modifier(d, request.data?.v || {}, u, config, { now, nouvellesPhotos: photosPropres(request.data?.photos, now) }));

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

export const COMMANDES_CAISSE = {
  creerDemande, validerDemande, refuserDemande, payerDemande, joindreRecuDemande,
  modifierDemande, annulerDemande, enregistrerConfigCaisse, enregistrerPersonnel,
  approvisionnerCaisse, definirSoldeCaisse, modifierSites,
};
