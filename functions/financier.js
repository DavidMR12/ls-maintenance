// =============================================================
// Module Financier — commandes serveur (demande du SAF du 16/10/2026), logique dans shared/financier/index.js.
//
// Collections (écrites uniquement ici) :
//   fin_config/config        { banques: [{ id, nom, compte, entreprise, soldeDepart, dateDepart, actif }], clients,
//                              fournisseurs, typesImpot }
//   fin_operations/{id}      chèque client, chèque fournisseur, paiement CNPS ou impôt : champs de la catégorie,
//                              statut, pièces [{ path, nom, pdf }], doublons, origine (reprise de la Caisse), histo
//                            fin_operations/caisse-{demande} : demande de la Caisse payée par chèque ou virement
//   fin_journal/{id}         soldes de départ, configuration (qui, quand, avant / après)
// Un paiement CNPS / impôt en espèces sort de la caisse en espèces (caisse_solde/especes + caisse_mouvements, type
// « financier ») dans la même transaction ; son annulation l'y remet.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  fusionnerConfigFin, nettoyerOperation, controlerOperation, doublonsCheque, appliquerTransition, statutInitial, peutSaisirFin, peutGererFin,
  banqueDe, idBanque, estDate, CATEGORIES, MODES, modeDepuisCaisse, libelleCaisse, controlerSaisieAvancee, relevesAttendus, idReleve, libelleMois, moisDe,
} from "./shared/financier/index.js";
import { exigerDeverrouillage } from "./code-personnel.js";
import { journaliser } from "./journal-notifications.js";
import { estDemandeEntrainement } from "./shared/caisse/entrainement.js";
import { getMessaging } from "firebase-admin/messaging";
import { seuilsFranchis, cleAlerteDepense, bornesDepenses, dateDepense, msPeriode, PERIODES_DEPENSES } from "./shared/financier/depenses.js";
import { formatF } from "./shared/caisse/outils.js";

const db = () => getFirestore();
class ErreurFin extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurFin(code, m); };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const metier = (f) => { try { return f(); } catch (e) { if (e instanceof ErreurFin) throw e; refus(e.message); } };

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, support: t.t === true };
}
async function saisisseur(request) {
  const u = utilisateur(request);
  if (!peutSaisirFin(u)) refus("Réservé à la RAF, à la Direction et à la comptabilité.", "permission-denied");
  await exigerDeverrouillage(u.uid, "financier", u.support || u.roleCaisse === "DG");
  return u;
}
async function gestionnaire(request) {
  const u = await saisisseur(request);
  if (!peutGererFin(u)) refus("Réservé à la RAF et à la Direction.", "permission-denied");
  return u;
}
const lireConfig = async () => fusionnerConfigFin((await db().doc("fin_config/config").get()).data());

async function piecesPropres(liste) {
  const l = (Array.isArray(liste) ? liste : []).slice(0, 20);
  const res = [];
  for (const p of l) {
    if (!p || typeof p.path !== "string" || !p.path.startsWith("fin/pieces/") || p.path.includes("..")) refus("Pièce jointe invalide.");
    const [existe] = await getStorage().bucket().file(p.path).exists();
    if (!existe) refus("Une pièce jointe n'a pas été reçue : renvoyez-la.");
    res.push({ path: p.path, nom: texte(p.nom, 120) || "Pièce", pdf: !!p.pdf, at: Date.now() });
  }
  return res;
}

/** Mouvement de la caisse en espèces (paiement CNPS / impôt en espèces, ou son annulation) */
function mouvementEspeces(tx, u, op, id, sens) {
  const montant = sens * op.montant;
  tx.set(db().doc("caisse_solde/especes"), { montant: FieldValue.increment(montant), majLe: FieldValue.serverTimestamp() }, { merge: true });
  tx.set(db().collection("caisse_mouvements").doc(), {
    type: "financier", compte: "especes", montant, at: Date.now(), par: signature(u), libelle: libelleCaisse(op) + (sens > 0 ? " (annulation)" : ""),
    financier: { id, categorie: op.categorie },
    demande: { id: null, num: "", objet: libelleCaisse(op), site: "SIEGE", service: "Administration", type: op.categorie, typeNom: CATEGORIES[op.categorie].nom, demandeur: u.nom, mode: "Espèces" },
    enregistreLe: FieldValue.serverTimestamp(),
  });
}

/** Doublons d'un numéro de chèque (même catégorie, même banque) : alerte, jamais bloquante */
async function chercherDoublons(op, id) {
  if (!op.numero) return [];
  const autres = (await db().collection("fin_operations").where("categorie", "==", op.categorie).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  return doublonsCheque({ ...op, id }, autres).map((o) => o.id);
}

// ---------------------------------------------------------------- Saisie
async function creerOperationFin(request) {
  const u = await saisisseur(request);
  const cfg = await lireConfig();
  const op = nettoyerOperation(request.data || {});
  const err = controlerOperation(op, cfg);
  if (err) refus(err);
  const pieces = await piecesPropres(request.data?.pieces);
  const errAvance = controlerSaisieAvancee(op, u, pieces);
  if (errAvance) refus(errAvance, op.dateEncaissement ? "permission-denied" : "failed-precondition");
  const ref = db().collection("fin_operations").doc();
  const doublons = await chercherDoublons(op, ref.id);
  const now = Date.now();
  const statut = statutInitial(op);
  await db().runTransaction(async (tx) => {
    tx.set(ref, { ...op, id: ref.id, statut, pieces, doublons, par: signature(u), at: now, origine: null,
      histo: [{ at: now, par: signature(u), action: `Enregistré (${statut})` }] });
    if ((op.categorie === "cnps" || op.categorie === "impot") && op.mode === "especes") mouvementEspeces(tx, u, op, ref.id, -1);
  });
  // Client ou fournisseur nouveau : ajouté à la liste (complétée pendant la saisie)
  const tiers = op.categorie === "client" ? "clients" : op.categorie === "fournisseur" ? "fournisseurs" : null;
  if (tiers && !cfg[tiers].some((x) => x.toUpperCase() === op[CATEGORIES[op.categorie].tiers].toUpperCase())) {
    await db().doc("fin_config/config").set({ [tiers]: FieldValue.arrayUnion(op[CATEGORIES[op.categorie].tiers]) }, { merge: true });
  }
  if (doublons.length) await Promise.all(doublons.map((d) => db().doc(`fin_operations/${d}`).update({ doublons: FieldValue.arrayUnion(ref.id) }).catch(() => {})));
  return { ok: true, id: ref.id, doublons: doublons.length };
}

/** Modification (RAF, Direction) : champs de la saisie ; pas le statut ; espèces : montant et mode figés */
async function modifierOperationFin(request) {
  const u = await gestionnaire(request);
  const cfg = await lireConfig();
  const ref = db().doc(`fin_operations/${texte(request.data?.id, 60)}`);
  const motif = texte(request.data?.motif);
  if (motif.length < 4) refus("Indiquer le motif de la modification.");
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Opération introuvable.", "not-found");
    const avant = s.data();
    if (avant.statut === "annule") refus("Une opération annulée ne se modifie plus.");
    const op = nettoyerOperation({ ...avant, ...request.data, categorie: avant.categorie });
    if (avant.mode === "especes" && (op.montant !== avant.montant || op.mode !== "especes")) refus("Paiement en espèces : annulez-le puis enregistrez-le de nouveau pour changer le montant ou le mode.");
    if (op.mode === "especes" && avant.mode !== "especes" && (avant.categorie === "cnps" || avant.categorie === "impot")) refus("Annulez ce paiement puis enregistrez-le en espèces.");
    const err = controlerOperation(op, cfg, { depuisCaisse: !!avant.origine });
    if (err) refus(err);
    const changes = Object.keys(op).filter((k) => JSON.stringify(op[k] ?? "") !== JSON.stringify(avant[k] ?? ""));
    if (!changes.length) refus("Aucun changement.");
    tx.update(ref, { ...op, majLe: Date.now(), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Modifié", note: motif,
      champs: changes, avant: Object.fromEntries(changes.map((k) => [k, avant[k] ?? ""])) }) });
  });
  return { ok: true };
}

/** Changement de statut : déposer, encaisser, rejeter, débiter, annuler */
async function changerStatutFin(request) {
  const u = await saisisseur(request);
  const cfg = await lireConfig();
  const ref = db().doc(`fin_operations/${texte(request.data?.id, 60)}`);
  const piece = request.data?.piece ? (await piecesPropres([request.data.piece]))[0] : null;
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Opération introuvable.", "not-found");
    const op = s.data();
    const { champs, libelle, motif } = metier(() => appliquerTransition(op, texte(request.data?.action, 20), request.data || {}, { u, cfg }));
    const now = Date.now();
    tx.update(ref, { ...champs, ...(champs.annulation ? { annulation: { ...champs.annulation, at: now, par: signature(u) } } : {}),
      ...(piece ? { pieces: FieldValue.arrayUnion(piece) } : {}),
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: libelle, note: motif || texte(request.data?.date, 10) }) });
    if (champs.statut === "annule" && op.mode === "especes" && (op.categorie === "cnps" || op.categorie === "impot")) mouvementEspeces(tx, u, op, ref.id, +1);
  });
  return { ok: true };
}

async function joindrePieceFin(request) {
  const u = await saisisseur(request);
  const [piece] = await piecesPropres([request.data?.piece]);
  if (!piece) refus("Pièce manquante.");
  const ref = db().doc(`fin_operations/${texte(request.data?.id, 60)}`);
  if (!(await ref.get()).exists) refus("Opération introuvable.", "not-found");
  await ref.update({ pieces: FieldValue.arrayUnion(piece), histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: "Pièce jointe", note: piece.nom }) });
  return { ok: true };
}

// ---------------------------------------------------------------- Banques, listes, soldes de départ (RAF, Direction)
async function enregistrerConfigFin(request) {
  const u = await gestionnaire(request);
  const avant = await lireConfig();
  const v = request.data || {};
  // Banques : nom, compte, entreprise, actif ; le solde de départ ne change que par definirSoldeBanque
  const banques = (Array.isArray(v.banques) ? v.banques : []).map((b) => {
    const ancienne = banqueDe(avant, b.id);
    return { id: ancienne?.id || idBanque(b.nom), nom: b.nom, compte: b.compte, entreprise: b.entreprise, actif: b.actif !== false,
      soldeDepart: ancienne?.soldeDepart ?? null, dateDepart: ancienne?.dateDepart || "" };
  });
  const cfg = fusionnerConfigFin({ ...avant, ...v, banques, seuilsDepenses: v.seuilsDepenses || avant.seuilsDepenses, delaiReleve: v.delaiReleve ?? avant.delaiReleve });
  if (avant.banques.some((b) => !banqueDe(cfg, b.id))) refus("Une banque déjà utilisée ne se supprime pas : désactivez-la.");
  await db().doc("fin_config/config").set({ ...cfg, majLe: Date.now(), majPar: signature(u) });
  // Seuils lisibles par tout compte (tableau de bord du module Maintenance)
  await db().doc("fin_config/seuils").set({ ...cfg.seuilsDepenses, majLe: Date.now(), majPar: signature(u) });
  await db().collection("fin_journal").add({ at: Date.now(), par: signature(u), action: "Configuration", banques: cfg.banques.map((b) => b.nom) });
  return { ok: true };
}

async function definirSoldeBanque(request) {
  const u = await gestionnaire(request);
  const id = texte(request.data?.banque, 40);
  const montant = Math.round(Number(request.data?.montant));
  const date = texte(request.data?.date, 10);
  if (!Number.isFinite(montant)) refus("Montant invalide.");
  if (!estDate(date)) refus("Indiquer la date du solde de départ.");
  const motif = texte(request.data?.motif);
  await db().runTransaction(async (tx) => {
    const ref = db().doc("fin_config/config");
    const cfg = fusionnerConfigFin((await tx.get(ref)).data());
    const b = banqueDe(cfg, id);
    if (!b) refus("Banque inconnue.");
    if (b.soldeDepart != null && motif.length < 4) refus("Indiquer le motif du changement de solde de départ.");
    tx.set(ref, { ...cfg, banques: cfg.banques.map((x) => (x.id === id ? { ...x, soldeDepart: montant, dateDepart: date } : x)), majLe: Date.now(), majPar: signature(u) });
    tx.set(db().collection("fin_journal").doc(), { at: Date.now(), par: signature(u), action: "Solde de départ", banque: id,
      avant: { soldeDepart: b.soldeDepart, dateDepart: b.dateDepart }, apres: { soldeDepart: montant, dateDepart: date }, motif });
  });
  return { ok: true };
}

// ---------------------------------------------------------------- Reprise des paiements de la Caisse (chèque, virement)
/**
 * Demande de la Caisse payée par chèque ou par virement → opération fournisseur `caisse-{id}` (une seule, identifiant
 * fixe) : chèque « émis » (à passer « débité » au relevé), virement « débité » à la date du paiement. Banque : la
 * première banque active (une seule pour l'instant).
 */
export async function repriseCaisse(id, avant, apres) {
  if (!apres?.paiement || avant?.paiement) return null;
  const mode = modeDepuisCaisse(apres.paiement.mode || apres.mode);
  if (!mode) return null;
  const cfg = await lireConfig();
  const banque = cfg.banques.find((b) => b.actif) || null;
  const date = new Date(Number(apres.paiement.at) || Date.now()).toISOString().slice(0, 10);
  const op = nettoyerOperation({ categorie: "fournisseur", dateEmission: date, fournisseur: apres.fournisseur || apres.benef || "", numero: apres.paiement.ref || "",
    banque: banque?.id || null, montant: apres.total, objet: `${apres.num || ""} – ${apres.objet || ""}`.slice(0, 200), mode, dateDebit: mode === "virement" ? date : "" });
  const statut = statutInitial(op, { depuisCaisse: true });
  const ref = db().doc(`fin_operations/caisse-${id}`);
  try {
    await ref.create({ ...op, id: ref.id, statut, pieces: [], doublons: [], at: Date.now(), par: apres.paiement.par || { uid: null, nom: "Caisse" },
      origine: { module: "caisse", id, num: apres.num || "", mode: apres.paiement.mode || "", photo: apres.paiement.photo?.url || null },
      aCompleter: [!op.numero && mode === "cheque" && "numéro du chèque", !banque && "banque"].filter(Boolean),
      histo: [{ at: Date.now(), par: { uid: null, nom: "Système" }, action: `Repris de la Caisse (${MODES[mode]}, demande ${apres.num || id})` }] });
  } catch (e) {
    if (e.code === 6 || /already exists/i.test(e.message)) return null; // déjà repris
    throw e;
  }
  return ref.id;
}
// ---------------------------------------------------------------- Alertes de seuil des dépenses par service
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenirCompta(message) {
  const comptes = await db().collection("utilisateurs").where("roleCaisse", "in", ["CAISSE", "RAF", "DG"]).get();
  const uids = comptes.docs.filter((c) => c.data().actif !== false).map((c) => c.id);
  await journaliser(uids, { ...message, url: "/?module=financier" }, "financier");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(uids.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", uids.slice(i * 30, i * 30 + 30)).get()))).flatMap((s) => s.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({ tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=financier", tag: message.tag }, webpush: { headers: { Urgency: "high", TTL: "86400" } } });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}
/**
 * Une demande créée ou modifiée fait passer le total de son service au-dessus du seuil du jour, de la semaine ou du
 * mois : alerte enregistrée une seule fois (fin_alertes_depenses/{période}_{début}_{service}) et notification à la
 * comptabilité et à la Direction. L'alerte ne bloque rien.
 */
export async function alertesSeuilDepenses(id, avant, apres) {
  const d = apres || avant;
  if (!d || (Number(avant?.total) === Number(apres?.total) && avant?.statut === apres?.statut && avant?.service === apres?.service)) return [];
  const cfg = await lireConfig();
  const jour = dateDepense(d);
  const bornes = Object.keys(PERIODES_DEPENSES).map((t) => bornesDepenses(t, jour));
  const { de } = msPeriode({ du: bornes.map((b) => b.du).sort()[0], au: jour });
  const { a } = msPeriode({ du: jour, au: bornes.map((b) => b.au).sort().at(-1) });
  const autres = (await db().collection("demandes").where("createdAt", ">=", de).where("createdAt", "<=", a).get()).docs
    .filter((x) => x.id !== id).map((x) => x.data());
  const franchis = seuilsFranchis(avant, apres, autres, cfg.seuilsDepenses);
  const creees = [];
  for (const f of franchis) {
    const ref = db().doc(`fin_alertes_depenses/${cleAlerteDepense(f)}`);
    try {
      await ref.create({ ...f, demande: { id, num: d.num || "" }, at: Date.now() });
    } catch (e) { if (e.code === 6 || /already exists/i.test(e.message)) continue; throw e; }
    creees.push(f);
    await prevenirCompta({ titre: `🔴 ${PERIODES_DEPENSES[f.type].alerte} : ${f.service}`, corps: `${formatF(f.total)} (seuil ${formatF(f.seuil)})`, tag: `depenses-${cleAlerteDepense(f)}` })
      .catch((e) => console.error("Notification seuil dépenses :", e));
  }
  return creees;
}

// Un seul déclencheur sur les demandes : reprise des paiements par chèque / virement et alertes de seuil
export const onDemandePayeeFinancier = onDocumentWritten({ document: "demandes/{id}", region: "europe-west1" }, async (event) => {
  const avant = event.data?.before?.data(); const apres = event.data?.after?.data();
  if (estDemandeEntrainement(apres || avant)) return; // sites d'entraînement (v376) : jamais dans le Financier ni les dépenses
  await repriseCaisse(event.params.id, avant, apres);
  await alertesSeuilDepenses(event.params.id, avant, apres);
});

// ---------------------------------------------------------------- Relevés bancaires mensuels
/** Relevé du mois d'une banque (comptabilité, RAF, Direction) : une pièce par banque et par mois, remplaçable */
async function deposerReleveFin(request) {
  const u = await saisisseur(request);
  const cfg = await lireConfig();
  const banque = banqueDe(cfg, texte(request.data?.banque, 40));
  const mois = texte(request.data?.mois, 7);
  if (!banque) refus("Banque inconnue.");
  if (!/^\d{4}-\d{2}$/.test(mois) || mois >= moisDe(new Date().toISOString())) refus("Choisir un mois terminé.");
  const [piece] = await piecesPropres([request.data?.piece]);
  if (!piece) refus("Joindre le relevé bancaire.");
  const ref = db().doc(`fin_releves/${idReleve(banque.id, mois)}`);
  const avant = await ref.get();
  await ref.set({ banque: banque.id, mois, piece, par: signature(u), at: Date.now(),
    histo: FieldValue.arrayUnion({ at: Date.now(), par: signature(u), action: avant.exists ? "Relevé remplacé" : "Relevé joint", note: piece.nom }) }, { merge: true });
  await db().doc(`fin_alertes_releves/${idReleve(banque.id, mois)}`).set({ statut: "resolue", resoluLe: Date.now() }, { merge: true }).catch(() => {});
  return { ok: true };
}

/**
 * Tous les jours à 7 h : un relevé mensuel manquant après le délai → alerte (une par banque et par mois) et notification
 * à la Direction et à la comptabilité (RAF, Caisse) ; rappel tous les 7 jours tant qu'il manque.
 */
export async function controlerReleves(aujourdhui = new Date().toISOString().slice(0, 10)) {
  const cfg = await lireConfig();
  const [ops, releves] = await Promise.all([db().collection("fin_operations").get(), db().collection("fin_releves").get()]);
  const attendus = relevesAttendus(cfg, ops.docs.map((d) => d.data()), releves.docs.map((d) => d.data()), aujourdhui, cfg.delaiReleve);
  let envoyees = 0;
  for (const r of attendus.filter((x) => x.enRetard)) {
    const ref = db().doc(`fin_alertes_releves/${idReleve(r.banque, r.mois)}`);
    const s = await ref.get();
    const dernier = s.data()?.derniereNotification || 0;
    if (s.exists && Date.now() - dernier < 7 * 86400000) continue;
    await ref.set({ ...r, statut: "active", at: s.data()?.at || Date.now(), derniereNotification: Date.now(), notifications: FieldValue.increment(1) }, { merge: true });
    await prevenirCompta({ titre: `📄 Relevé bancaire manquant : ${r.nomBanque}`, corps: `Relevé de ${libelleMois(r.mois)} attendu depuis le ${r.echeance.split("-").reverse().join("/")}.`, tag: `releve-${r.banque}-${r.mois}` })
      .catch((e) => console.error("Notification relevé :", e));
    envoyees++;
  }
  console.log(`Relevés : ${attendus.filter((x) => x.enRetard).length} en retard, ${envoyees} notification(s)`);
  return envoyees;
}
export const relevesFinancier = onSchedule({ schedule: "every day 07:00", timeZone: "Africa/Abidjan", region: "europe-west1" }, () => controlerReleves());

export const COMMANDES_FINANCIER = {
  creerOperationFin, modifierOperationFin, changerStatutFin, joindrePieceFin, enregistrerConfigFin, definirSoldeBanque, deposerReleveFin,
};
