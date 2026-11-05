// =============================================================
// Module HSE — stocks et dotations du personnel (demande du SAF du 05/11/2026). Logique pure : shared/hse/stocks.js.
// Écriture : service HSE, les deux collaboratrices RH (habilitées RH), support. Lecture (règles) : en plus RAF,
// comptabilité, Direction. Chaque sortie prévient le service financier (RAF et comptabilité) ; une sortie n'est pas
// une dépense : rien n'est créé dans la Caisse.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { journaliser } from "./journal-notifications.js";
import {
  SORTES, MOTIFS_SORTIE, nettoyerMouvement, controlerMouvement, cleStock, stockVide, appliquerEntree, appliquerSortie, appliquerTransfert,
  controlerRetour, decisionInitialeRetour, appliquerReintegration, inverserMouvement, libelleArticle, gereStocksHse,
} from "./shared/hse/stocks.js";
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
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;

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
const lireSites = async () => tousLesSites((await db().doc("config/sites").get()).data()?.ajouts || []);

/** Bénéficiaire choisi dans la liste du personnel (matricule RH s'il est unique) */
async function personneDe(cle) {
  const [personnel, comptes] = await Promise.all([db().doc("caisse_config/personnel").get(), db().collection("utilisateurs").get()]);
  const p = personnesOps(personnel.data()?.personnel || [], comptes.docs.map((d) => ({ uid: d.id, ...d.data() }))).find((x) => x.cle === cle);
  if (!p) refus("Choisir le bénéficiaire dans la liste du personnel.", "invalid-argument");
  const s = await db().collection("rh_salaries").where("cleNom", "==", cleNom(p.nom)).get();
  return { cle: p.cle, nom: p.nom, poste: p.poste || "", categorie: p.categorie || "", uid: p.uid || null, matricule: s.size === 1 ? s.docs[0].id : null };
}

// ---------------------------------------------------------------- Notification du service financier
const JETON_INVALIDE = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
async function prevenirFinances(message) {
  const s = await db().collection("utilisateurs").where("roleCaisse", "in", ["RAF", "CAISSE"]).get();
  const uids = s.docs.filter((d) => d.data().actif !== false).map((d) => d.id);
  if (!uids.length) return 0;
  await journaliser(uids, { ...message, url: "/?module=hse" }, "hse");
  const jetons = (await Promise.all(Array.from({ length: Math.ceil(uids.length / 30) }, (_, i) =>
    db().collection("push_tokens").where("uid", "in", uids.slice(i * 30, i * 30 + 30)).get()))).flatMap((x) => x.docs);
  if (!jetons.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: jetons.map((d) => d.data().token),
    data: { titre: message.titre, corps: message.corps, url: "/?module=hse", tag: message.tag },
    webpush: { headers: { Urgency: "normal", TTL: "86400" } },
  });
  await Promise.all(res.responses.map((r, i) => (!r.success && JETON_INVALIDE.has(r.error?.code) ? jetons[i].ref.delete() : null)));
  return res.successCount;
}

// ---------------------------------------------------------------- Commandes
/** Entrée, stock initial, sortie (dotation), retour ou transfert entre sites */
async function enregistrerMouvementHse(request) {
  const u = await gestionnaire(request);
  const m = nettoyerMouvement(request.data || {});
  const erreur = controlerMouvement(m, { aujourdhui: aujourdhui(), sites: await lireSites() });
  if (erreur) refus(erreur);
  const now = Date.now();
  const ref = db().collection("hse_mouvements").doc();
  const commun = { par: signature(u), at: now, annule: null, observations: m.observations, date: m.date, quantite: m.quantite, histo: [{ at: now, par: signature(u), action: `${SORTES[m.sorte]} enregistré(e)` }] };
  const beneficiaire = m.sorte === "sortie" ? await personneDe(m.beneficiaireCle) : null;
  let notification = null;

  await db().runTransaction(async (tx) => {
    const article = { cle: m.cle, rubrique: m.rubrique, designation: m.designation, taille: m.taille };
    if (m.sorte === "initial" || m.sorte === "entree") {
      const r = db().doc(`hse_stocks/${cleStock(m.site, m.cle)}`);
      const s = await tx.get(r);
      tx.set(r, { ...appliquerEntree(s.exists ? s.data() : stockVide(m.site, article), m), majLe: now });
      tx.set(ref, { ...commun, sorte: m.sorte, ...article, site: m.site, prixUnitaire: m.prixUnitaire, montant: m.montant, fournisseur: m.fournisseur, facture: m.facture, numDemande: m.numDemande });
    } else if (m.sorte === "sortie") {
      const r = db().doc(`hse_stocks/${cleStock(m.site, m.cle)}`);
      const s = await tx.get(r);
      let res;
      try { res = appliquerSortie(s.exists ? s.data() : null, m.quantite); } catch (e) { refus(e.message); }
      tx.set(r, { ...res.stock, majLe: now });
      tx.set(ref, { ...commun, sorte: "sortie", ...article, site: m.site, prixUnitaire: res.prixUnitaire, montant: res.valeur, beneficiaire, motif: m.motif, etat: m.etat,
        receptionConfirmee: m.receptionConfirmee, receptionLe: m.receptionConfirmee ? now : null, retourne: 0 });
      notification = {
        titre: `📦 Sortie HSE : ${libelleArticle(article)} × ${m.quantite}`,
        corps: `${m.date} · ${m.site} · ${fcfa(res.prixUnitaire)} l'unité, ${fcfa(res.valeur)} · remis à ${beneficiaire.nom}${m.motif ? ` (${MOTIFS_SORTIE[m.motif]})` : ""} par ${u.nom}. Pas de nouveau décaissement.`,
        tag: `hse-sortie-${ref.id}`,
      };
    } else if (m.sorte === "transfert") {
      const ro = db().doc(`hse_stocks/${cleStock(m.site, m.cle)}`);
      const rd = db().doc(`hse_stocks/${cleStock(m.siteDestination, m.cle)}`);
      const [so, sd] = [await tx.get(ro), await tx.get(rd)];
      let res;
      try { res = appliquerTransfert(so.exists ? so.data() : null, sd.exists ? sd.data() : stockVide(m.siteDestination, article), m.quantite); } catch (e) { refus(e.message); }
      tx.set(ro, { ...res.origine, majLe: now });
      tx.set(rd, { ...res.destination, majLe: now });
      tx.set(ref, { ...commun, sorte: "transfert", ...article, site: m.site, siteDestination: m.siteDestination, prixUnitaire: res.prixUnitaire, montant: res.valeur });
    } else if (m.sorte === "retour") {
      const rs = db().doc(`hse_mouvements/${m.sortieId}`);
      const s = await tx.get(rs);
      const sortie = s.exists ? { id: s.id, ...s.data() } : null;
      const err = controlerRetour(sortie, m.quantite);
      if (err) refus(err);
      const decision = decisionInitialeRetour(m.etat);
      const valeur = sortie.prixUnitaire * m.quantite;
      if (decision === "rebut") {
        const r = db().doc(`hse_stocks/${cleStock(m.site, sortie.cle)}`);
        const st = await tx.get(r);
        const base = st.exists ? st.data() : stockVide(m.site, sortie);
        tx.set(r, { ...base, rebuts: (base.rebuts || 0) + m.quantite, majLe: now });
      }
      tx.update(rs, { retourne: (sortie.retourne || 0) + m.quantite, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Retour de ${m.quantite} (${m.etat})` }) });
      tx.set(ref, { ...commun, sorte: "retour", cle: sortie.cle, rubrique: sortie.rubrique, designation: sortie.designation, taille: sortie.taille || "", site: m.site,
        sortieId: sortie.id, beneficiaire: sortie.beneficiaire, etat: m.etat, prixUnitaire: sortie.prixUnitaire, montant: valeur, decision,
        decisionPar: decision === "rebut" ? signature(u) : null, decisionLe: decision === "rebut" ? now : null });
    }
  });
  if (notification) await prevenirFinances(notification).catch((e) => console.error("Notification HSE :", e));
  return { ok: true, id: ref.id };
}

/** Confirmation de réception d'une dotation par le bénéficiaire */
async function confirmerReceptionHse(request) {
  const u = await gestionnaire(request);
  const ref = db().doc(`hse_mouvements/${texte(request.data?.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().sorte !== "sortie" || s.data().annule) refus("Dotation introuvable.", "not-found");
    if (s.data().receptionConfirmee) refus("Réception déjà confirmée.");
    const now = Date.now();
    tx.update(ref, { receptionConfirmee: true, receptionLe: now, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Réception confirmée" }) });
  });
  return { ok: true };
}

/** Retour en bon état : réintégré au stock après confirmation qu'il est réutilisable, sinon mis au rebut */
async function deciderRetourHse(request) {
  const u = await gestionnaire(request);
  const decision = ["reintegre", "rebut"].includes(request.data?.decision) ? request.data.decision : "";
  if (!decision) refus("Décision inconnue.", "invalid-argument");
  const ref = db().doc(`hse_mouvements/${texte(request.data?.id, 60)}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const r = s.exists ? s.data() : null;
    if (!r || r.sorte !== "retour" || r.annule) refus("Retour introuvable.", "not-found");
    if (r.decision !== "a_confirmer") refus("Décision déjà prise sur ce retour.");
    const rs = db().doc(`hse_stocks/${cleStock(r.site, r.cle)}`);
    const st = await tx.get(rs);
    const base = st.exists ? st.data() : stockVide(r.site, r);
    const now = Date.now();
    tx.set(rs, { ...(decision === "reintegre" ? appliquerReintegration(base, r) : { ...base, rebuts: (base.rebuts || 0) + r.quantite }), majLe: now });
    tx.update(ref, { decision, decisionPar: signature(u), decisionLe: now,
      histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: decision === "reintegre" ? "Confirmé réutilisable : réintégré au stock" : "Mis au rebut" }) });
  });
  return { ok: true };
}

/** Correction historisée : le mouvement reste visible, marqué corrigé, et un mouvement « Correction » inverse son effet */
async function corrigerMouvementHse(request) {
  const u = await gestionnaire(request);
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquer le motif de la correction.");
  const ref = db().doc(`hse_mouvements/${texte(request.data?.id, 60)}`);
  const corr = db().collection("hse_mouvements").doc();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Mouvement introuvable.", "not-found");
    const m = { id: s.id, ...s.data() };
    const cles = [cleStock(m.site, m.cle), ...(m.siteDestination ? [cleStock(m.siteDestination, m.cle)] : [])];
    const lus = await Promise.all(cles.map((k) => tx.get(db().doc(`hse_stocks/${k}`))));
    const stocks = Object.fromEntries(lus.map((x, i) => [cles[i], x.exists ? x.data() : null]));
    let sortie = null;
    if (m.sorte === "retour") {
      const so = await tx.get(db().doc(`hse_mouvements/${m.sortieId}`));
      sortie = so.exists ? so : null;
    }
    let maj;
    try { maj = inverserMouvement(m, stocks); } catch (e) { refus(e.message); }
    const now = Date.now();
    for (const [k, v] of Object.entries(maj)) tx.set(db().doc(`hse_stocks/${k}`), { ...v, majLe: now });
    if (sortie) tx.update(sortie.ref, { retourne: Math.max(0, (sortie.data().retourne || 0) - m.quantite), histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: `Retour corrigé (${m.quantite})` }) });
    const annule = { at: now, par: signature(u), motif };
    tx.update(ref, { annule, histo: FieldValue.arrayUnion({ at: now, par: signature(u), action: "Corrigé", texte: motif }) });
    tx.set(corr, { sorte: "annulation", refId: m.id, refSorte: m.sorte, cle: m.cle, rubrique: m.rubrique, designation: m.designation, taille: m.taille || "", site: m.site,
      siteDestination: m.siteDestination || "", date: aujourdhui(), quantite: m.quantite, prixUnitaire: m.prixUnitaire ?? null, montant: m.montant ?? null,
      beneficiaire: m.beneficiaire || null, observations: motif, par: signature(u), at: now, annule: null, histo: [{ at: now, par: signature(u), action: `Correction de : ${SORTES[m.sorte]}` }] });
  });
  return { ok: true, id: corr.id };
}

/** Seuil d'alerte de stock faible d'un article sur un site */
async function reglerSeuilHse(request) {
  const u = await gestionnaire(request);
  const seuil = Math.round(Number(request.data?.seuil));
  if (!Number.isInteger(seuil) || seuil < 0 || seuil > 100000) refus("Seuil invalide.", "invalid-argument");
  const ref = db().doc(`hse_stocks/${texte(request.data?.id, 200)}`);
  const s = await ref.get();
  if (!s.exists) refus("Stock introuvable.", "not-found");
  await ref.update({ seuil, seuilPar: signature(u), majLe: Date.now() });
  return { ok: true };
}

export const COMMANDES_HSE_STOCKS = { enregistrerMouvementHse, confirmerReceptionHse, deciderRetourHse, corrigerMouvementHse, reglerSeuilHse };
