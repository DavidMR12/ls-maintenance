// =============================================================
// Module HSE — formations (RH5, décision de David du 10/11/2026). Logique pure : shared/hse/formations.js.
// Écriture : service HSE (ANKRA KOMET YVES EMMANUEL…), RH habilitées, support ; lecture (règles) : en plus RAF,
// comptabilité, Direction. Participants relus dans la liste du personnel (matricule RH s'il est unique). Sans FDFP.
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { nettoyerFormation, controlerFormation } from "./shared/hse/formations.js";
import { gereStocksHse } from "./shared/hse/stocks.js";
import { personnesOps } from "./shared/operations/index.js";
import { fusionnerConfigRH } from "./shared/rh/index.js";
import { cleNom } from "./shared/rh/dossiers.js";
import { tousLesSites } from "./shared/sites.js";

const db = () => getFirestore();
class ErreurHse extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurHse(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => new Date().toISOString().slice(0, 10); // Abidjan = UTC

async function gestionnaire(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const u = { uid: request.auth.uid, nom: request.auth.nom || t.nom || "", roleCaisse: t.c || null, support: t.t === true };
  if (!u.nom) u.nom = (await db().doc(`utilisateurs/${u.uid}`).get()).data()?.nom || "";
  const configRH = fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
  if (!gereStocksHse(u, configRH)) refus("Réservé au service HSE et aux collaboratrices RH habilitées.", "permission-denied");
  return u;
}

/** Saisie contrôlée + participants complétés depuis la liste du personnel (nom, poste, matricule RH unique) */
async function formationPropre(data) {
  const f = nettoyerFormation(data || {});
  const sites = tousLesSites((await db().doc("config/sites").get()).data()?.ajouts || []);
  const erreur = controlerFormation(f, { aujourdhui: aujourdhui(), sites });
  if (erreur) refus(erreur, "invalid-argument");
  const [personnel, comptes, salaries] = await Promise.all([
    db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get(), db().collection("rh_salaries").get(),
  ]);
  const liste = new Map(personnesOps(personnel.data()?.personnel || [], comptes.docs.map((d) => ({ uid: d.id, ...d.data() }))).map((p) => [p.cle, p]));
  const matricules = new Map();
  for (const d of salaries.docs) { const k = d.data().cleNom; if (k) matricules.set(k, matricules.has(k) ? null : d.id); }
  const inconnus = f.participants.filter((p) => !liste.has(p.cle));
  if (inconnus.length) refus("Choisir chaque participant dans la liste du personnel.", "invalid-argument");
  f.participants = f.participants.map((p) => {
    const x = liste.get(p.cle);
    return { ...p, nom: x.nom, poste: x.poste || "", matricule: matricules.get(cleNom(x.nom)) || null };
  });
  return f;
}

async function enregistrerFormationHse(request) {
  const u = await gestionnaire(request);
  const f = await formationPropre(request.data);
  const now = Date.now();
  const ref = db().collection("hse_formations").doc();
  await ref.set({ ...f, par: signature(u), at: now, annulee: null,
    histo: [{ at: now, par: signature(u), action: "Formation enregistrée", note: `${f.participants.length} participant(s)` }] });
  return { ok: true, id: ref.id };
}

/** Correction d'une formation (motif obligatoire, historique conservé) */
async function modifierFormationHse(request) {
  const u = await gestionnaire(request);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de la modification.", "invalid-argument");
  const ref = db().doc(`hse_formations/${texte(request.data?.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Formation introuvable.", "not-found");
  if (s.data().annulee) refus("Formation annulée : elle ne se modifie plus.");
  const f = await formationPropre(request.data);
  const now = Date.now();
  await ref.update({ ...f, modifieLe: now, histo: [...(s.data().histo || []), { at: now, par: signature(u), action: "Formation modifiée", note: motif }] });
  return { ok: true };
}

/** Annulation d'une formation saisie par erreur (motif obligatoire ; rien ne s'efface) */
async function annulerFormationHse(request) {
  const u = await gestionnaire(request);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de l'annulation.", "invalid-argument");
  const ref = db().doc(`hse_formations/${texte(request.data?.id, 60)}`);
  const s = await ref.get();
  if (!s.exists) refus("Formation introuvable.", "not-found");
  if (s.data().annulee) refus("Formation déjà annulée.");
  const now = Date.now();
  await ref.update({ annulee: { at: now, par: signature(u), motif }, histo: [...(s.data().histo || []), { at: now, par: signature(u), action: "Formation annulée", note: motif }] });
  return { ok: true };
}

export const COMMANDES_HSE_FORMATIONS = { enregistrerFormationHse, modifierFormationHse, annulerFormationHse };
