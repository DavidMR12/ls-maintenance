// =============================================================
// Rapports d'activité (cahier V1.1, §11 à §13) : coursiers et Finance d'abord (décision de David du 02/11/2026).
// Logique pure : shared/activites/index.js. Collection écrite uniquement ici :
//   activites/{id}  { date, uid, nom, metier, code, libelle, champs, statut, resultat, motif, preuve, etat, decision, histo }
// Chacun ne saisit que pour lui-même, à la date du jour ; la RAF ou la Direction valide ou retourne chaque ligne, jamais la sienne.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { metierDe, nettoyerActivite, controlerActivite } from "./shared/activites/index.js";
import { horloge } from "./shared/pointage/index.js";

const db = () => getFirestore();
class ErreurActivite extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurActivite(code, m); };

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
const PREFIXE_PHOTO = "photos/pointage/";
const PREFIXE_URL = "https://firebasestorage.googleapis.com/";
const preuvePropre = (p) => (p && String(p.path || "").startsWith(PREFIXE_PHOTO) && String(p.url || "").startsWith(PREFIXE_URL) ? { path: p.path, url: p.url, at: Number(p.at) || Date.now() } : null);

/** Nouvelle ligne, ou reprise d'une ligne de la personne qui n'est pas encore validée */
async function enregistrerActivite(request) {
  const u = utilisateur(request);
  const metier = metierDe(u);
  if (!metier) refus("Les rapports d'activité ne sont pas encore ouverts à votre métier.", "permission-denied");
  const v = request.data || {};
  const l = nettoyerActivite(v, metier);
  const erreur = controlerActivite(l, metier);
  if (erreur) refus(erreur, "invalid-argument");
  const now = Date.now();
  const auteur = { uid: u.uid, nom: u.nom };
  const preuve = preuvePropre(v.preuve);
  if (v.id) {
    const ref = db().doc(`activites/${String(v.id).slice(0, 60)}`);
    const s = await ref.get();
    if (!s.exists || s.data().uid !== u.uid) refus("Activité introuvable.", "not-found");
    if (s.data().etat === "validee") refus("Cette activité est déjà validée.");
    await ref.update({ ...l, ...(preuve ? { preuve } : {}), etat: "soumise", decision: null, histo: FieldValue.arrayUnion({ at: now, par: auteur, action: "Corrigée" }) });
    return { ok: true, id: ref.id };
  }
  const ref = db().collection("activites").doc();
  await ref.set({ ...l, date: horloge(now).date, uid: u.uid, nom: u.nom, metier, preuve, etat: "soumise", decision: null, at: now, histo: [{ at: now, par: auteur, action: "Soumise" }] });
  return { ok: true, id: ref.id };
}

/** ACT-04 : accepter ou retourner une ligne, avec motif */
async function decisionActivite(request) {
  const u = utilisateur(request);
  if (!(u.support || ["DG", "RAF"].includes(u.roleCaisse))) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  const valider = request.data?.decision === "valider";
  const motif = String(request.data?.motif ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!valider && motif.length < 4) refus("Indiquer le motif du retour.", "invalid-argument");
  const ref = db().doc(`activites/${String(request.data?.id || "x").slice(0, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Activité introuvable.", "not-found");
    if (s.data().uid === u.uid) refus("Vous ne pouvez pas valider votre propre activité.", "permission-denied");
    if (s.data().etat !== "soumise") refus("Cette activité n'attend pas de décision.");
    const decision = { par: { uid: u.uid, nom: u.nom }, at: Date.now(), valide: valider, motif };
    tx.update(ref, { etat: valider ? "validee" : "retournee", decision, histo: FieldValue.arrayUnion({ at: decision.at, par: decision.par, action: valider ? "Validée" : "Retournée", motif }) });
  });
  return { ok: true };
}

export const COMMANDES_ACTIVITES = { enregistrerActivite, decisionActivite };
