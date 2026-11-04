// =============================================================
// Module RH V2 — lot RH1 : dossier numérique par salarié (cahier « Module RH » V2.0 du 16/10/2026).
// Logique pure : shared/rh/dossiers.js. Écritures uniquement ici (règles : lecture seule côté application).
//
// Collections :
//   rh_salaries/{matricule}   { matricule, nom, cleNom, poste, categorie, groupe, site, uid, statut, dateEntree, histo }
//   rh_config/matricules      { dernier } compteur des matricules (LS-0001…)
//   rh_config/referentiel     { types, paliers } pièces attendues par groupe RH
//   rh_documents/{id}         pièce : matricule, uid, nom, type, titre, dates, fin, catégories, statut, version,
//                             remplace / remplacePar, confidentiel, fichier { path, nom, pdf } (jamais de lien), histo
//   rh_secrets/{id}           numéro complet d'une pièce (aucune lecture côté application : commande voirNumeroRH)
//   rh_alertes/{clé}          alertes d'échéance (une par pièce et par palier), notifications envoyées une fois
//   rh_audit/{id}             journal « qui, quoi, quand, pourquoi » (ajout seul)
// Fichiers : Storage rh/dossiers/{matricule}/… sans lecture directe ; ouverture par lien signé de 5 minutes
// (ouvrirPieceRH), tracée dans le journal. Le compte de service doit pouvoir signer (rôle « Créateur de jetons du
// compte de service » sur lui-même).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  cleNom, salariesACreer, controlerSalarie, formatMatricule, numeroMatricule, GROUPES_RH, fusionnerReferentiel, typePiece,
  controlerPiece, masquer, enVigueur, palierAlerte, cleAlerteRH, libellePalier, gereDossiers, accesMonDossier, visibleParSalarie,
} from "./shared/rh/dossiers.js";
import { fusionnerConfigRH, peutParametrerRH } from "./shared/rh/index.js";
import { nettoyerLigneContrat, controlerContrat, groupeContrat, alerteContratDue, cleAlerteContrat, joursAvantFin, TYPES_CONTRAT } from "./shared/rh/contrats.js";
import { exigerDeverrouillage } from "./code-personnel.js";
import { historiqueSalarie } from "./shared/rh/historique.js";

const db = () => getFirestore();
class ErreurRH extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurRH(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const aujourdhui = () => new Date().toISOString().slice(0, 10); // Abidjan = UTC
const DUREE_LIEN_MS = 5 * 60000;

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
const lireConfig = async () => fusionnerConfigRH((await db().doc("rh_config/config").get()).data());
const lireReferentiel = async () => fusionnerReferentiel((await db().doc("rh_config/referentiel").get()).data());

/** Gestionnaire RH (RAF, Direction, support, habilités) avec le module déverrouillé */
async function gestionnaire(request) {
  const u = utilisateur(request);
  const config = await lireConfig();
  if (!gereDossiers(u, config)) refus("Réservé aux gestionnaires RH.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  return { u, config };
}
/** Le salarié lui-même (mot de passe personnel obligatoire) : sa fiche */
async function salarieConnecte(u) {
  const profil = (await db().doc(`utilisateurs/${u.uid}`).get()).data();
  if (!accesMonDossier(u, profil)) refus("Votre dossier n'est consultable qu'avec un mot de passe personnel.", "permission-denied");
  const s = await db().collection("rh_salaries").where("uid", "==", u.uid).limit(1).get();
  if (s.empty) refus("Aucune fiche RH n'est rattachée à votre compte. Adressez-vous au service RH.", "not-found");
  return s.docs[0].data();
}

/** Journal d'audit (ajout seul) ; `tx` facultatif pour l'écrire dans la même transaction */
function auditer(u, action, objet, details = {}, tx = null) {
  const ref = db().collection("rh_audit").doc();
  const ligne = { at: Date.now(), par: signature(u), role: u.support ? "SUPPORT" : u.roleCaisse || "SALARIE", action, objet, ...details };
  return tx ? tx.set(ref, ligne) : ref.set(ligne);
}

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
async function uidsGestionnaires(config) {
  const snap = await db().collection("utilisateurs").where("roleCaisse", "in", ["DG", "RAF"]).get();
  return [...snap.docs.filter((d) => d.data().actif !== false).map((d) => d.id), ...(config.habiliteUids || [])];
}

// ---------------------------------------------------------------- Salariés et matricules
/** Crée les fiches manquantes depuis la liste du personnel et les comptes (une fois, puis pour les nouveaux noms) */
async function initialiserSalariesRH(request) {
  const { u } = await gestionnaire(request);
  const [personnel, comptes] = await Promise.all([db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get()]);
  const listeComptes = comptes.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const crees = await db().runTransaction(async (tx) => {
    const existants = (await tx.get(db().collection("rh_salaries"))).docs.map((d) => d.data());
    const compteur = (await tx.get(db().doc("rh_config/matricules"))).data()?.dernier || 0;
    const base = Math.max(compteur, ...existants.map((s) => numeroMatricule(s.matricule)));
    const nouveaux = salariesACreer(personnel.data()?.personnel || [], listeComptes,
      [...existants, ...(base ? [{ matricule: formatMatricule(base), nom: "" }] : [])]);
    if (nouveaux.length > 450) refus("Trop de fiches à créer en une fois.");
    const now = Date.now();
    for (const s of nouveaux) {
      tx.create(db().doc(`rh_salaries/${s.matricule}`), { ...s, cleNom: cleNom(s.nom), statut: "actif", dateEntree: "", creeLe: now, par: signature(u),
        histo: [{ at: now, par: signature(u), action: "Fiche créée depuis la liste du personnel", poste: s.poste, groupe: s.groupe }] });
    }
    if (nouveaux.length) {
      tx.set(db().doc("rh_config/matricules"), { dernier: numeroMatricule(nouveaux.at(-1).matricule) }, { merge: true });
      auditer(u, "creation_salarie", "rh_salaries", { nombre: nouveaux.length, de: nouveaux[0].matricule, a: nouveaux.at(-1).matricule }, tx);
    }
    return nouveaux.length;
  });
  return { ok: true, crees };
}

const champsSalarie = (v) => ({
  nom: texte(v.nom, 80).toUpperCase(), poste: texte(v.poste, 80), categorie: texte(v.categorie, 60), groupe: texte(v.groupe, 40),
  site: texte(v.site, 60), dateEntree: texte(v.dateEntree, 10), uid: texte(v.uid, 60) || null,
  // Chauffeur communautaire (recruté au village de l'exploitation, sans contrat) — 23/10/2026
  communautaire: v.communautaire === true ? true : null,
});
/** Nouvelle fiche (embauche) : matricule suivant du compteur */
async function creerSalarieRH(request) {
  const { u } = await gestionnaire(request);
  const s = champsSalarie(request.data || {});
  const err = controlerSalarie(s);
  if (err) refus(err);
  const matricule = await db().runTransaction(async (tx) => {
    const ref = db().doc("rh_config/matricules");
    const dernier = (await tx.get(ref)).data()?.dernier || 0;
    if (s.uid && !(await tx.get(db().collection("rh_salaries").where("uid", "==", s.uid).limit(1))).empty) refus("Ce compte est déjà rattaché à une autre fiche.");
    const m = formatMatricule(dernier + 1);
    const now = Date.now();
    tx.set(ref, { dernier: dernier + 1 }, { merge: true });
    tx.create(db().doc(`rh_salaries/${m}`), { ...s, matricule: m, cleNom: cleNom(s.nom), statut: "actif", creeLe: now, par: signature(u),
      histo: [{ at: now, par: signature(u), action: "Fiche créée", poste: s.poste, groupe: s.groupe }] });
    auditer(u, "creation_salarie", `rh_salaries/${m}`, { matricule: m }, tx);
    return m;
  });
  return { ok: true, matricule };
}

/** Modification : poste, groupe, site, compte rattaché, statut ; chaque changement reste dans l'historique */
async function modifierSalarieRH(request) {
  const { u } = await gestionnaire(request);
  const v = request.data || {};
  const ref = db().doc(`rh_salaries/${texte(v.matricule, 20)}`);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) refus("Fiche introuvable.", "not-found");
    const avant = snap.data();
    const apres = { ...champsSalarie({ ...avant, ...v }), statut: v.statut === "sorti" ? "sorti" : "actif" };
    const err = controlerSalarie(apres);
    if (err) refus(err);
    if (apres.uid && apres.uid !== avant.uid && !(await tx.get(db().collection("rh_salaries").where("uid", "==", apres.uid).limit(1))).empty) {
      refus("Ce compte est déjà rattaché à une autre fiche.");
    }
    const changes = Object.keys(apres).filter((k) => (apres[k] ?? "") !== (avant[k] ?? ""));
    if (!changes.length) refus("Aucun changement.");
    const motif = texte(v.motif);
    const now = Date.now();
    tx.update(ref, { ...apres, cleNom: cleNom(apres.nom), majLe: now,
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Modification", champs: changes, avant: Object.fromEntries(changes.map((k) => [k, avant[k] ?? ""])),
        apres: Object.fromEntries(changes.map((k) => [k, apres[k] ?? ""])), motif }) });
    // Le compte rattaché change : les pièces suivent (droit de lecture du salarié)
    if (changes.includes("uid")) {
      const pieces = await tx.get(db().collection("rh_documents").where("matricule", "==", avant.matricule));
      pieces.docs.forEach((d) => tx.update(d.ref, { uid: apres.uid || null }));
    }
    auditer(u, "modification_salarie", ref.path, { matricule: avant.matricule, champs: changes, motif }, tx);
  });
  return { ok: true };
}

// ---------------------------------------------------------------- Pièces
async function fichierPropre(f, matricule) {
  if (!f || typeof f.path !== "string" || !f.path.startsWith(`rh/dossiers/${matricule}/`) || f.path.includes("..")) refus("Fichier manquant.");
  const [existe] = await getStorage().bucket().file(f.path).exists();
  if (!existe) refus("Le fichier n'a pas été reçu : renvoyez-le.");
  return { path: f.path, nom: texte(f.nom, 120) || "Document", pdf: !!f.pdf };
}

/**
 * Dépôt d'une pièce (ou d'une nouvelle version : `remplace` = pièce précédente, conservée avec le statut « remplacée »).
 * Gestionnaire : peut valider en même temps (`valider`) ; salarié : sa propre fiche, types non confidentiels, « à vérifier ».
 */
async function deposerPieceRH(request) {
  const u = utilisateur(request);
  const v = request.data || {};
  const config = await lireConfig();
  const estGestionnaire = gereDossiers(u, config);
  let sal;
  if (estGestionnaire) {
    await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
    const s = await db().doc(`rh_salaries/${texte(v.matricule, 20)}`).get();
    if (!s.exists) refus("Fiche introuvable.", "not-found");
    sal = s.data();
  } else {
    sal = await salarieConnecte(u);
  }
  const ref = await lireReferentiel();
  const piece = {
    type: texte(v.type, 40), titre: texte(v.titre, 120), dateDocument: texte(v.dateDocument, 10), fin: texte(v.fin, 10),
    categories: (Array.isArray(v.categories) ? v.categories : []).map((c) => texte(c, 4).toUpperCase()).filter(Boolean).slice(0, 12),
    emetteur: texte(v.emetteur, 120), observation: texte(v.observation, 500),
  };
  const err = controlerPiece(piece, ref);
  if (err) refus(err);
  const t = typePiece(ref, piece.type);
  if (!estGestionnaire && t.confidentiel) refus("Ce type de document est déposé par le service RH.", "permission-denied");
  const fichier = await fichierPropre(v.fichier, sal.matricule);
  const numero = t.numero ? texte(v.numero, 40) : "";
  const valider = estGestionnaire && v.valider === true;
  const docRef = db().collection("rh_documents").doc();
  const now = Date.now();
  await db().runTransaction(async (tx) => {
    let version = 1; let precedent = null;
    if (v.remplace) {
      const p = await tx.get(db().doc(`rh_documents/${texte(v.remplace, 60)}`));
      if (!p.exists || p.data().matricule !== sal.matricule) refus("Pièce à remplacer introuvable.", "not-found");
      if (!enVigueur(p.data())) refus("Cette pièce a déjà été remplacée ou archivée.");
      if (p.data().type !== piece.type) refus("Une nouvelle version garde le même type de pièce.");
      if (!estGestionnaire && p.data().uid !== u.uid) refus("Pièce introuvable.", "not-found");
      precedent = p; version = (p.data().version || 1) + 1;
    }
    const histo = [{ at: now, par: signature(u), action: version > 1 ? `Version ${version} déposée` : "Déposée" }];
    if (valider) histo.push({ at: now, par: signature(u), action: "Validée au dépôt" });
    tx.set(docRef, {
      id: docRef.id, matricule: sal.matricule, nom: sal.nom, uid: sal.uid || null, ...piece, libelleType: t.libelle, rubrique: t.rubrique,
      confidentiel: !!t.confidentiel, numeroMasque: masquer(numero), fichier, version, remplace: precedent?.id || null, remplacePar: null,
      statut: valider ? "valide" : "a_verifier", depot: { at: now, par: signature(u), parLeSalarie: !estGestionnaire },
      verification: valider ? { at: now, par: signature(u), decision: "valide" } : null, histo,
    });
    if (numero) tx.set(db().doc(`rh_secrets/${docRef.id}`), { numero, matricule: sal.matricule });
    if (precedent) {
      tx.update(precedent.ref, { statut: "remplace", remplacePar: docRef.id, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Remplacée par la version ${version}` }) });
    }
    auditer(u, version > 1 ? "nouvelle_version" : "depot", `rh_documents/${docRef.id}`, { matricule: sal.matricule, type: piece.type, version }, tx);
  });
  if (!estGestionnaire) {
    await prevenir(await uidsGestionnaires(config), { titre: "📄 Pièce RH à vérifier", corps: "Un salarié a déposé une pièce dans son dossier.", tag: `rh-depot-${docRef.id}` })
      .catch((e) => console.error("Notification dépôt RH :", e));
  }
  return { ok: true, id: docRef.id };
}

/** Vérification : validée ou rejetée (motif obligatoire) */
async function verifierPieceRH(request) {
  const { u } = await gestionnaire(request);
  const decision = request.data?.decision === "valide" ? "valide" : request.data?.decision === "rejete" ? "rejete" : null;
  if (!decision) refus("Décision invalide.");
  const motif = texte(request.data?.motif);
  if (decision === "rejete" && motif.length < 4) refus("Indiquer le motif du rejet.");
  const ref = db().doc(`rh_documents/${texte(request.data?.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Pièce introuvable.", "not-found");
    if (!["a_verifier", "valide"].includes(s.data().statut) || (decision === "valide" && s.data().statut === "valide")) refus("Cette pièce n'est pas à vérifier.");
    const now = Date.now();
    tx.update(ref, { statut: decision, verification: { at: now, par: signature(u), decision, motif },
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: decision === "valide" ? "Validée" : "Rejetée", note: motif }) });
    auditer(u, decision === "valide" ? "verification" : "rejet", ref.path, { matricule: s.data().matricule, motif }, tx);
  });
  return { ok: true };
}

/** Archivage (pièce plus utile) : motif obligatoire ; rien n'est effacé */
async function archiverPieceRH(request) {
  const { u } = await gestionnaire(request);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de l'archivage.");
  const ref = db().doc(`rh_documents/${texte(request.data?.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Pièce introuvable.", "not-found");
    if (!enVigueur(s.data())) refus("Cette pièce n'est plus en vigueur.");
    const now = Date.now();
    tx.update(ref, { statut: "archive", archivage: { at: now, par: signature(u), motif }, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Archivée", note: motif }) });
    auditer(u, "archivage", ref.path, { matricule: s.data().matricule, motif }, tx);
  });
  return { ok: true };
}

/** Pièce lisible par la personne : gestionnaire, ou le salarié pour ses pièces non confidentielles */
async function pieceLisible(u, id) {
  const s = await db().doc(`rh_documents/${texte(id, 60)}`).get();
  if (!s.exists) refus("Pièce introuvable.", "not-found");
  const p = s.data();
  const config = await lireConfig();
  if (gereDossiers(u, config)) {
    await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
    return p;
  }
  await salarieConnecte(u);
  if (!visibleParSalarie(p, u.uid)) refus("Pièce introuvable.", "not-found");
  return p;
}

/** Ouverture d'un fichier : lien signé valable 5 minutes, ouverture tracée */
async function ouvrirPieceRH(request) {
  const u = utilisateur(request);
  const p = await pieceLisible(u, request.data?.id);
  let url;
  try {
    [url] = await getStorage().bucket().file(p.fichier.path).getSignedUrl({ action: "read", expires: Date.now() + DUREE_LIEN_MS, version: "v4" });
  } catch (e) {
    console.error("Lien signé RH :", e);
    refus("Le serveur ne peut pas encore ouvrir les pièces (droit de signature manquant). Prévenez le support.", "internal");
  }
  await auditer(u, "ouverture", `rh_documents/${p.id}`, { matricule: p.matricule, type: p.type, version: p.version });
  return { ok: true, url, pdf: !!p.fichier.pdf, expire: Date.now() + DUREE_LIEN_MS };
}

/** Numéro complet d'une pièce (affiché masqué partout ailleurs) : consultation tracée */
async function voirNumeroRH(request) {
  const u = utilisateur(request);
  const p = await pieceLisible(u, request.data?.id);
  const s = await db().doc(`rh_secrets/${p.id}`).get();
  await auditer(u, "numero", `rh_documents/${p.id}`, { matricule: p.matricule, type: p.type });
  return { ok: true, numero: s.data()?.numero || "" };
}

/** Référentiel des pièces : RAF, Direction, support */
async function enregistrerReferentielRH(request) {
  const u = utilisateur(request);
  if (!peutParametrerRH(u)) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  await exigerDeverrouillage(u.uid, "rh", u.support || u.roleCaisse === "DG");
  const r = fusionnerReferentiel(request.data || {});
  await db().doc("rh_config/referentiel").set({ ...r, majLe: Date.now(), majPar: signature(u) });
  await auditer(u, "referentiel", "rh_config/referentiel", { types: r.types.length });
  return { ok: true };
}

/** Export (PDF / CSV) fabriqué sur l'appareil : seulement tracé ici */
async function tracerExportRH(request) {
  const { u } = await gestionnaire(request);
  await auditer(u, "export", texte(request.data?.objet, 120), { format: texte(request.data?.format, 10), lignes: Number(request.data?.lignes) || 0 });
  return { ok: true };
}

// ---------------------------------------------------------------- Alertes d'échéance (planificateur quotidien)
export async function tournerAlertesRH(jour = aujourdhui()) {
  const [config, ref, docs] = await Promise.all([lireConfig(), lireReferentiel(), db().collection("rh_documents").where("fin", ">", "").get()]);
  const gestionnaires = await uidsGestionnaires(config);
  let creees = 0;
  for (const d of docs.docs) {
    const p = d.data();
    const palier = palierAlerte(p, jour, ref.paliers);
    if (palier == null) continue;
    const cle = cleAlerteRH(d.id, palier);
    const aRef = db().doc(`rh_alertes/${cle}`);
    const creee = await db().runTransaction(async (tx) => {
      if ((await tx.get(aRef)).exists) return false;
      tx.set(aRef, { cle, regle: "EXPIRATION", palier, document: d.id, matricule: p.matricule, nom: p.nom, type: p.type, libelleType: p.libelleType, fin: p.fin,
        statut: "active", at: Date.now(), destinataires: gestionnaires, acquittements: {} });
      return true;
    });
    if (!creee) continue;
    creees++;
    // Notification sans donnée sensible (écran verrouillé) ; au jour J, le titulaire aussi
    await prevenir([...gestionnaires, ...(palier === 0 && p.uid ? [p.uid] : [])], {
      titre: palier === 0 ? "⛔ Pièce RH expirée" : `⏳ Pièce RH : ${libellePalier(palier)}`,
      corps: "Ouvrez le module RH pour voir le dossier concerné.", tag: `rh-${cle}`,
    }).catch((e) => console.error("Notification échéance RH :", e));
  }
  // Fins de contrat (Mme SOULAMA, 23/10/2026) : la Direction et les RH sont prévenus 5 jours avant (une fois par contrat)
  const contrats = await db().collection("rh_salaries").where("contrat.fin", ">", "").get();
  for (const d of contrats.docs) {
    const s = d.data();
    if (s.statut === "sorti" || !alerteContratDue(s.contrat, jour)) continue;
    const cle = cleAlerteContrat(s.matricule, s.contrat.fin);
    const aRef = db().doc(`rh_alertes/${cle}`);
    const n = joursAvantFin(s.contrat, jour);
    const creee = await db().runTransaction(async (tx) => {
      if ((await tx.get(aRef)).exists) return false;
      tx.set(aRef, { cle, regle: "FIN_CONTRAT", palier: n, matricule: s.matricule, nom: s.nom, type: "contrat", libelleType: `Contrat de travail (${s.contrat.type === "cdd" ? "CDD" : "contrat"})`, fin: s.contrat.fin,
        statut: "active", at: Date.now(), destinataires: gestionnaires, acquittements: {} });
      return true;
    });
    if (!creee) continue;
    creees++;
    await prevenir(gestionnaires, {
      titre: n === 0 ? "📄 Fin de contrat aujourd'hui" : `📄 Fin de contrat dans ${n} jour${n > 1 ? "s" : ""}`,
      corps: `${s.nom} — fin le ${s.contrat.fin.split("-").reverse().join("/")}. Ouvrez le module RH.`, tag: `rh-${cle}`,
    }).catch((e) => console.error("Notification fin de contrat :", e));
  }
  console.log(`Alertes RH : ${creees} nouvelle(s) sur ${docs.size} pièce(s) datée(s) et ${contrats.size} contrat(s)`);
  return creees;
}
export const alertesRH = onSchedule({ schedule: "every day 06:00", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => tournerAlertesRH());

// ---------------------------------------------------------------- Contrats (demande de Mme SOULAMA du 23/10/2026)
const contratPropre = (c, u, source) => ({ debut: c.debut, fin: c.fin, type: c.type, fonction: c.fonction, observation: c.observation, source, majLe: Date.now(), par: signature(u) });
/**
 * Import du tableur des contrats (lignes lues dans l'application) : rattachement par le nom (une seule fiche) ;
 * sinon, si demandé, création de la fiche (matricule suivant). Renvoie les noms non trouvés et les homonymes.
 */
async function importerContratsRH(request) {
  const { u } = await gestionnaire(request);
  // Chaque ligne peut porter le rattachement choisi à l'écran : `matricule` (même personne, autre orthographe) ou `creer`
  const brutes = (Array.isArray(request.data?.lignes) ? request.data.lignes : []).slice(0, 300);
  const lignes = brutes.map((r) => ({ ...nettoyerLigneContrat(r), matricule: texte(r?.matricule, 20), creer: r?.creer === true }));
  const creerTous = request.data?.creerManquants === true;
  const salaries = (await db().collection("rh_salaries").get()).docs.map((d) => d.data());
  const res = { misAJour: 0, crees: 0, nonTrouves: [], ambigus: [], erreurs: [] };
  for (const c of lignes) {
    const err = controlerContrat(c);
    if (err) { res.erreurs.push(`${c.nom || "?"} : ${err}`); continue; }
    const choisie = c.matricule ? salaries.find((s) => s.matricule === c.matricule) : null;
    if (c.matricule && !choisie) { res.erreurs.push(`${c.nom} : fiche ${c.matricule} introuvable`); continue; }
    const memes = choisie ? [choisie] : salaries.filter((s) => s.cleNom === cleNom(c.nom));
    if (memes.length > 1) { res.ambigus.push(c.nom); continue; }
    const now = Date.now();
    if (memes.length === 1) {
      const s = memes[0];
      await db().doc(`rh_salaries/${s.matricule}`).update({ contrat: contratPropre(c, u, "import"), ...(c.contact && !s.telephone ? { telephone: c.contact } : {}), ...(c.debut && !s.dateEntree ? { dateEntree: c.debut } : {}),
        ...(choisie && cleNom(c.nom) !== s.cleNom ? { autresNoms: FieldValue.arrayUnion(c.nom) } : {}),
        majLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Contrat importé : ${TYPES_CONTRAT[c.type] || "type ?"}${c.fin ? `, fin le ${c.fin.split("-").reverse().join("/")}` : ""}${choisie && cleNom(c.nom) !== s.cleNom ? ` (nom au contrat : ${c.nom})` : ""}` }) });
      auditer(u, "import_contrat", `rh_salaries/${s.matricule}`, { matricule: s.matricule });
      res.misAJour++;
    } else if (c.creer || creerTous) {
      const m = await db().runTransaction(async (tx) => {
        const ref = db().doc("rh_config/matricules");
        let n = ((await tx.get(ref)).data()?.dernier || 0) + 1;
        // Matricule déjà pris (fiche créée hors compteur) : on passe au suivant
        for (let k = 0; k < 50 && (await tx.get(db().doc(`rh_salaries/${formatMatricule(n)}`))).exists; k++) n++;
        const mat = formatMatricule(n);
        tx.set(ref, { dernier: n }, { merge: true });
        tx.create(db().doc(`rh_salaries/${mat}`), { nom: c.nom, cleNom: cleNom(c.nom), poste: c.fonction, categorie: c.categorie, groupe: groupeContrat(c.categorie, c.fonction), site: "", dateEntree: c.debut, uid: null,
          telephone: c.contact, matricule: mat, statut: "actif", creeLe: now, par: signature(u), contrat: contratPropre(c, u, "import"),
          histo: [{ at: now, par: signature(u), action: "Fiche créée à l'import des contrats" }] });
        return mat;
      });
      salaries.push({ matricule: m, cleNom: cleNom(c.nom) });
      auditer(u, "creation_salarie", `rh_salaries/${m}`, { matricule: m, source: "import_contrats" });
      res.crees++;
    } else res.nonTrouves.push(c.nom);
  }
  return res;
}
/** Chauffeurs communautaires (sans contrat) : marquer / retirer plusieurs fiches à la fois */
async function marquerCommunautairesRH(request) {
  const { u } = await gestionnaire(request);
  const matricules = [...new Set((Array.isArray(request.data?.matricules) ? request.data.matricules : []).map((m) => texte(m, 20)).filter(Boolean))].slice(0, 300);
  const valeur = request.data?.valeur !== false;
  if (!matricules.length) refus("Aucune fiche choisie.", "invalid-argument");
  let n = 0;
  for (const m of matricules) {
    const ref = db().doc(`rh_salaries/${m}`);
    const s = await ref.get();
    if (!s.exists || (s.data().communautaire === true) === valeur) continue;
    const now = Date.now();
    await ref.update({ communautaire: valeur ? true : null, majLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: valeur ? "Marqué chauffeur communautaire (sans contrat)" : "N'est plus chauffeur communautaire" }) });
    n++;
  }
  auditer(u, "communautaires", "rh_salaries", { nombre: n, valeur });
  return { ok: true, n };
}
/** Contrat saisi ou corrigé à la main sur la fiche (gestionnaires RH) */
async function enregistrerContratRH(request) {
  const { u } = await gestionnaire(request);
  const c = nettoyerLigneContrat({ ...request.data, nom: "x" });
  const err = controlerContrat(c);
  if (err) refus(err);
  const ref = db().doc(`rh_salaries/${texte(request.data?.matricule, 20)}`);
  const s = await ref.get();
  if (!s.exists) refus("Fiche introuvable.", "not-found");
  const now = Date.now();
  await ref.update({ contrat: contratPropre(c, u, "saisie"), majLe: now,
    histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Contrat : ${TYPES_CONTRAT[c.type] || "type ?"}${c.debut ? ` du ${c.debut.split("-").reverse().join("/")}` : ""}${c.fin ? ` au ${c.fin.split("-").reverse().join("/")}` : ""}`, motif: texte(request.data?.motif) }) });
  auditer(u, "contrat", ref.path, { matricule: s.id });
  return { ok: true };
}

/** Acquittement d'une alerte (prise en charge), sans la supprimer */
async function acquitterAlerteRH(request) {
  const { u } = await gestionnaire(request);
  const ref = db().doc(`rh_alertes/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists) refus("Alerte introuvable.", "not-found");
  const note = texte(request.data?.note);
  await ref.update({ [`acquittements.${u.uid}`]: { nom: u.nom, at: Date.now(), note }, ...(request.data?.clore ? { statut: "close", close: { at: Date.now(), par: signature(u), note } } : {}) });
  return { ok: true };
}

// ---------------------------------------------------------------- Historique complet (04/11/2026)
/**
 * Pointages, sommes reçues et dépenses créées ou rattachées d'un salarié, sur les 12 derniers mois, lus dans le
 * Pointage, la Caisse et la Maintenance (aucune copie) ; consultation tracée dans le journal d'audit.
 */
export const MOIS_HISTORIQUE = 12;
async function historiqueSalarieRH(request) {
  const { u } = await gestionnaire(request);
  const matricule = texte(request.data?.matricule, 20);
  const fiche = await db().doc(`rh_salaries/${matricule}`).get();
  if (!matricule || !fiche.exists) refus("Salarié introuvable.", "not-found");
  const s = fiche.data();
  const compte = s.uid ? (await db().doc(`utilisateurs/${s.uid}`).get()).data() : null;
  const depuis = new Date(Date.now() - MOIS_HISTORIQUE * 31 * 86400000).toISOString().slice(0, 10);
  const lire = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [jours, demandes, entries, mntDemandes] = await Promise.all([
    lire(db().collection("pointage_jours").where("date", ">=", depuis)),
    lire(db().collection("demandes").where("date", ">=", depuis)),
    lire(db().collection("entries").where("type", "in", ["panne", "incident_pneu", "reparation"])),
    lire(db().collection("mnt_demandes")),
  ]);
  const h = historiqueSalarie({ nom: s.nom, uid: s.uid || null, autresNoms: compte?.nom ? [compte.nom] : [] },
    { jours, demandes, entries, mntDemandes: mntDemandes.filter((m) => !m.creeLe || m.creeLe >= Date.parse(depuis)) });
  const recent = (l) => l.filter((x) => !x.date || x.date >= depuis).slice(0, 500);
  const [pointages, versements, depenses] = [recent(h.pointages), recent(h.versements), recent(h.depenses)];
  await auditer(u, "historique", `rh_salaries/${matricule}`, { matricule });
  return { ok: true, depuis, matricule, nom: s.nom, pointages, versements, depenses,
    totaux: { journees: pointages.length, travail: pointages.filter((p) => p.travail).length, sites: [...new Set(pointages.map((p) => p.site).filter(Boolean))],
      verse: versements.reduce((t, v) => t + v.montant, 0), depenses: depenses.reduce((t, x) => t + (x.montant || 0), 0) } };
}

export const COMMANDES_RH_DOSSIERS = {
  historiqueSalarieRH,
  initialiserSalariesRH, creerSalarieRH, modifierSalarieRH, deposerPieceRH, verifierPieceRH, archiverPieceRH, ouvrirPieceRH, voirNumeroRH,
  enregistrerReferentielRH, tracerExportRH, acquitterAlerteRH, importerContratsRH, enregistrerContratRH, marquerCommunautairesRH,
};
export { GROUPES_RH };
