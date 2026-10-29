// =============================================================
// Module Planning (demande du SAF du 29/10/2026, point 1) : inscription du personnel au planning des sites, passage
// en activité / en repos, changement de site, retrait. Écritures réservées à la chargée RH (Mme YTE FATIMAH KPILE,
// dite Mme SORO) ; réglages (gestionnaire, interrupteur du blocage) : Direction et support. Chaque changement est
// gardé dans l'historique de la fiche (date, auteur). Logique : shared/planning/index.js.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import {
  nettoyerInscription, controlerInscription, clePlanning, estGestionnairePlanning, peutReglerPlanning, fusionnerConfigPlanning,
  POSTES_PLANNING, SITUATIONS_PLANNING, rubriqueDe, indexPlanning,
} from "./shared/planning/index.js";

const db = () => getFirestore();
class ErreurPlanning extends Error { constructor(code, message) { super(message); this.code = code; } }
const refus = (m, code = "failed-precondition") => { throw new ErreurPlanning(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function compte(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", c: t.c || "", support: t.t === true };
}
export const lireConfigPlanning = async () => fusionnerConfigPlanning((await db().doc("planning_config/config").get()).data());
async function gestionnaire(request) {
  const u = compte(request);
  if (!estGestionnairePlanning(u, await lireConfigPlanning())) refus("Seule la chargée RH renseigne le planning.", "permission-denied");
  return u;
}
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const resume = (p) => `${POSTES_PLANNING[p.poste]} · ${SITUATIONS_PLANNING[p.situation]}${p.site ? ` · ${p.site}` : ""} · du ${p.debut.split("-").reverse().join("/")}${p.finPrevue ? ` au ${p.finPrevue.split("-").reverse().join("/")}` : ""}`;

/** Inscription d'une personne (choisie dans la liste du personnel) ; une personne retirée peut être réinscrite */
async function inscrirePlanning(request) {
  const u = await gestionnaire(request);
  const p = nettoyerInscription(request.data);
  const err = controlerInscription(p);
  if (err) refus(err, "invalid-argument");
  const ref = db().doc(`planning/${clePlanning(p.nom)}`);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists && !s.data().retire) refus(`${p.nom} est déjà inscrit(e) au planning : modifiez sa fiche.`);
    const histo = [...(s.exists ? s.data().histo || [] : []), { at: now, par: signature(u), action: `Inscription : ${resume(p)}`, note: p.note }];
    tx.set(ref, { ...p, rubrique: rubriqueDe(p.poste), retire: false, inscritLe: now, inscritPar: signature(u), majLe: now, majPar: signature(u), histo });
  });
  return { ok: true, id: ref.id };
}

/** Changement de site, de situation (activité / repos), de poste ou de dates ; tracé champ par champ */
async function modifierPlanning(request) {
  const u = await gestionnaire(request);
  const id = texte(request.data?.id, 120);
  const ref = db().doc(`planning/${id}`);
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().retire) refus("Personne non inscrite au planning.", "not-found");
    const avant = s.data();
    const p = nettoyerInscription({ ...avant, ...request.data, nom: avant.nom });
    const err = controlerInscription(p);
    if (err) refus(err, "invalid-argument");
    const libelles = { poste: "Poste", site: "Site", situation: "Situation", debut: "Début", finPrevue: "Fin prévue" };
    const vue = (k, v) => (k === "poste" ? POSTES_PLANNING[v] : k === "situation" ? SITUATIONS_PLANNING[v] : v || "—");
    const changements = Object.keys(libelles).filter((k) => (avant[k] || "") !== (p[k] || "")).map((k) => `${libelles[k]} : ${vue(k, avant[k])} → ${vue(k, p[k])}`);
    if (!changements.length && p.note === (avant.note || "")) refus("Aucun changement.");
    tx.update(ref, { ...p, rubrique: rubriqueDe(p.poste), majLe: now, majPar: signature(u),
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: changements.join(" ; ") || "Note modifiée", note: texte(request.data?.motif) }) });
  });
  return { ok: true };
}

/** Retrait du planning (la fiche et son historique sont gardés) */
async function retirerPlanning(request) {
  const u = await gestionnaire(request);
  const id = texte(request.data?.id, 120);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif du retrait.");
  const ref = db().doc(`planning/${id}`);
  const s = await ref.get();
  if (!s.exists || s.data().retire) refus("Personne non inscrite au planning.", "not-found");
  const now = Date.now();
  await ref.update({ retire: true, retireLe: now, majLe: now, majPar: signature(u), histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Retiré(e) du planning", note: motif }) });
  return { ok: true };
}

/** Réglages : gestionnaire du planning (une seule personne) et interrupteur du blocage — Direction et support */
async function enregistrerConfigPlanning(request) {
  const u = compte(request);
  if (!peutReglerPlanning(u)) refus("Réglages du planning réservés à la Direction.", "permission-denied");
  const actuel = await lireConfigPlanning();
  const g = request.data?.gestionnaire;
  const cfg = fusionnerConfigPlanning({
    gestionnaires: g === undefined ? actuel.gestionnaires : g?.uid ? [{ uid: g.uid, nom: g.nom }] : [],
    blocage: request.data?.blocage === undefined ? actuel.blocage : request.data.blocage === true,
  });
  const now = Date.now();
  const action = cfg.blocage !== actuel.blocage ? (cfg.blocage ? "Blocage activé : pointage et nourriture réservés aux inscrits" : "Blocage désactivé")
    : `Gestionnaire : ${cfg.gestionnaires[0]?.nom || "Mme YTE (par défaut)"}`;
  await db().doc("planning_config/config").set({ ...cfg, majLe: now, majPar: signature(u), journal: FieldValue.arrayUnion({ at: now, par: signature(u), action }) }, { merge: true });
  return { ok: true, ...cfg };
}

/** Index des inscriptions actives, lu seulement si le blocage est actif (sinon null) */
export async function planningSiBlocage() {
  const cfg = await lireConfigPlanning();
  if (!cfg.blocage) return null;
  return { cfg, index: indexPlanning((await db().collection("planning").get()).docs.map((x) => x.data())) };
}

export const COMMANDES_PLANNING = { inscrirePlanning, modifierPlanning, retirerPlanning, enregistrerConfigPlanning };
