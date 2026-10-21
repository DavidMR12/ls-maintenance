// =============================================================
// Formation du 19/10/2026 — point 18 : signalements, demandes d'explication, maladie, courriers RH.
// Logique pure : shared/rh/signalements.js.
//
// Collections (lecture : gestionnaires RH avec le module déverrouillé, ou l'émetteur pour ce qu'il a émis) :
//   rh_signalements/{id}  { sorte signalement | maladie, personne { cle, nom, poste, categorie, population, matricule },
//                           site, date, motif, precision, description, photos, descente, par, at, statut recu | en_cours |
//                           clos, traitements [{ at, par, action, texte }], courrierId }
//   rh_courriers/{id}     { sorte explication | avertissement, personne, date, objet, texte, document { path, url, nom },
//                           origine operations | rh, signalementId, par, at, statut emise | repondue | remise | close,
//                           reponse { at, par, texte, document }, histo, annule }
// La demande d'explication émise par les Opérations est directement un courrier (onglet Courriers des RH).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import {
  SORTES_SIGNALEMENT, SORTES_COURRIER, nettoyerSignalement, controlerSignalement, nettoyerCourrier, controlerCourrier,
  peutSignalerRH, populationDe,
} from "./shared/rh/signalements.js";
import { personnesOps, fusionnerConfigOps } from "./shared/operations/index.js";
import { fusionnerConfigRH } from "./shared/rh/index.js";
import { gereDossiers, cleNom } from "./shared/rh/dossiers.js";
import { exigerDeverrouillage } from "./code-personnel.js";

const db = () => getFirestore();
class ErreurSignalement extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurSignalement(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => new Date().toISOString().slice(0, 10); // Abidjan = UTC

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const lireConfigRH = async () => fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
const lireConfigOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());

async function gestionnaire(request) {
  const u = utilisateur(request);
  const config = await lireConfigRH();
  if (!gereDossiers(u, config)) refus("Réservé aux gestionnaires RH.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  return { u, config };
}

/** Personne de la liste du personnel (et son matricule RH s'il existe) */
async function personneDe(cle) {
  const [personnel, comptes] = await Promise.all([db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get()]);
  const p = personnesOps(personnel.data()?.personnel || [], comptes.docs.map((d) => ({ uid: d.id, ...d.data() }))).find((x) => x.cle === cle);
  if (!p) refus("Choisir la personne dans la liste du personnel.", "invalid-argument");
  const s = await db().collection("rh_salaries").where("cleNom", "==", cleNom(p.nom)).get();
  const matricule = s.size === 1 ? s.docs[0].id : null; // homonymes : jamais rapprochés par le nom seul
  return { cle: p.cle, nom: p.nom, poste: p.poste || "", categorie: p.categorie || "", uid: p.uid || null, population: populationDe(p), matricule };
}

/** Photos et documents : seulement des fichiers déposés dans photos/rh/pieces/ */
function fichiers(liste, max = 5) {
  return (Array.isArray(liste) ? liste : []).slice(0, max)
    .filter((f) => f && typeof f.path === "string" && f.path.startsWith("photos/rh/pieces/") && typeof f.url === "string")
    .map((f) => ({ path: f.path, url: f.url, nom: texte(f.nom, 120), pdf: f.pdf === true }));
}

// ---------------------------------------------------------------- Notifications (sans donnée sensible)
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenir(uids, message) {
  const liste = [...new Set(uids.filter(Boolean))];
  if (!liste.length) return 0;
  await journaliser(liste, { ...message, url: "/?module=rh" }, "rh");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(liste.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", liste.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=rh", tag: message.tag },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/** Service RH : habilités RH, RAF et Direction */
async function destinatairesRH(config) {
  const s = await db().collection("utilisateurs").where("roleCaisse", "in", ["DG", "RAF"]).get();
  return [...(config.habiliteUids || []), ...s.docs.filter((d) => d.data().actif !== false).map((d) => d.id)];
}

// ---------------------------------------------------------------- Commandes
/** Signalement, demande d'explication ou maladie émis par les Opérations, la Maintenance ou la Direction */
async function emettreSignalementRH(request) {
  const u = utilisateur(request);
  const cfgOps = await lireConfigOps();
  if (!peutSignalerRH(u, cfgOps)) refus("Réservé aux responsables des Opérations, superviseurs, dispatcheurs, à la Maintenance et à la Direction.", "permission-denied");
  const v = nettoyerSignalement(request.data || {});
  const erreur = controlerSignalement(v, { aujourdhui: aujourdhui() });
  if (erreur) refus(erreur);
  const personne = await personneDe(v.cle);
  const photos = fichiers(request.data?.photos);
  const now = Date.now();
  let id; let collectionRH;
  if (v.sorte === "explication") {
    // Demande d'explication : directement un courrier, conservé et compté dans l'onglet Courriers des RH
    const ref = db().collection("rh_courriers").doc();
    id = ref.id; collectionRH = "rh_courriers";
    await ref.set({
      sorte: "explication", personne, site: v.site, date: v.date, objet: v.motif === "Autre" ? v.precision : v.motif, motif: v.motif, precision: v.precision,
      texte: v.description, document: photos[0] || null, photos, origine: "operations", signalementId: null, par: signature(u), at: now, statut: "emise", reponse: null,
      histo: [{ at: now, par: signature(u), action: "Demande d'explication émise" }], annule: false,
    });
  } else {
    const ref = db().collection("rh_signalements").doc();
    id = ref.id; collectionRH = "rh_signalements";
    await ref.set({ ...v, personne, photos, par: signature(u), at: now, statut: "recu", traitements: [], courrierId: null });
  }
  const sorte = SORTES_SIGNALEMENT[v.sorte];
  await prevenir(await destinatairesRH(await lireConfigRH()), {
    titre: `${sorte.icone} ${sorte.libelle} reçu(e)`, corps: `${v.site} · émis par ${u.nom}. Ouvrez le module RH.`, tag: `rh-sig-${id}`,
  }).catch((e) => console.error("Notification RH :", e));
  return { ok: true, id, collection: collectionRH };
}

/** Traitement d'un signalement par les RH : prise en charge, note, clôture (décision obligatoire) */
async function traiterSignalementRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const action = ["prendre", "noter", "clore"].includes(v.action) ? v.action : "";
  const note = texte(v.texte, 2000);
  if (!action) refus("Action inconnue.", "invalid-argument");
  if (action !== "prendre" && note.length < 4) refus(action === "clore" ? "Indiquer la décision ou la suite donnée." : "Écrire la note.");
  const ref = db().doc(`rh_signalements/${texte(v.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Signalement introuvable.", "not-found");
    if (s.data().statut === "clos") refus("Signalement déjà clos.");
    const statut = action === "clore" ? "clos" : "en_cours";
    tx.update(ref, { statut, traitements: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: { prendre: "Pris en charge", noter: "Note", clore: "Clos" }[action], texte: note }) });
  });
  return { ok: true };
}

/** Courrier établi par les RH (demande d'explication ou lettre d'avertissement), éventuellement à partir d'un signalement */
async function enregistrerCourrierRH(request) {
  const { u } = await gestionnaire(request);
  const c = nettoyerCourrier(request.data || {});
  const erreur = controlerCourrier(c, { aujourdhui: aujourdhui() });
  if (erreur) refus(erreur);
  const personne = await personneDe(c.cle);
  const doc = fichiers(request.data?.document ? [request.data.document] : [], 1)[0] || null;
  const ref = db().collection("rh_courriers").doc();
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    let refSig = null;
    if (c.signalementId) {
      refSig = db().doc(`rh_signalements/${c.signalementId}`);
      if (!(await tx.get(refSig)).exists) refus("Signalement lié introuvable.", "not-found");
    }
    tx.set(ref, { sorte: c.sorte, personne, site: texte(request.data?.site, 60), date: c.date, objet: c.objet, texte: c.texte, document: doc, photos: [],
      origine: "rh", signalementId: c.signalementId, par: signature(u), at: now, statut: c.sorte === "avertissement" ? "remise" : "emise", reponse: null,
      histo: [{ at: now, par: signature(u), action: `${SORTES_COURRIER[c.sorte].libelle} enregistrée` }], annule: false });
    if (refSig) tx.update(refSig, { courrierId: ref.id, statut: "en_cours", traitements: FieldValue.arrayUnion({ at: now, par: signature(u), action: `${SORTES_COURRIER[c.sorte].libelle} établie`, texte: c.objet }) });
  });
  return { ok: true, id: ref.id };
}

/** Suite d'un courrier : réponse de l'agent (texte, document), classement, annulation (motif) */
async function suivreCourrierRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const action = ["repondre", "classer", "annuler"].includes(v.action) ? v.action : "";
  if (!action) refus("Action inconnue.", "invalid-argument");
  const note = texte(v.texte, 3000);
  const doc = fichiers(v.document ? [v.document] : [], 1)[0] || null;
  if (action === "repondre" && note.length < 4 && !doc) refus("Saisir la réponse de l'agent ou joindre le document.");
  if (action === "annuler" && note.length < 4) refus("Indiquer le motif de l'annulation.");
  const ref = db().doc(`rh_courriers/${texte(v.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Courrier introuvable.", "not-found");
    if (s.data().annule) refus("Courrier annulé.");
    const now = Date.now();
    const maj = action === "repondre" ? { statut: "repondue", reponse: { at: now, par: signature(u), texte: note, document: doc } }
      : action === "classer" ? { statut: "close" } : { annule: true, statut: "close" };
    tx.update(ref, { ...maj, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: { repondre: "Réponse de l'agent enregistrée", classer: "Classé", annuler: "Annulé (non compté)" }[action], texte: note }) });
  });
  return { ok: true };
}

export const COMMANDES_RH_SIGNALEMENTS = { emettreSignalementRH, traiterSignalementRH, enregistrerCourrierRH, suivreCourrierRH };
