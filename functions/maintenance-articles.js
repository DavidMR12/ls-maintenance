// =============================================================
// Lot P1 — référentiel des pièces (spécification « Identification des pièces et rattachement aux tickets » du
// 19/10/2026). Logique : shared/maintenance/articles.js.
//
// Collections (écrites uniquement ici) :
//   mnt_articles/{id}   fiche article : id technique immuable (id du document), code LS (compteurs/ART), désignation,
//                       famille, références (format d'origine + forme normalisée `refsNorm`), gabarit et caractéristiques,
//                       photos, classification, statut, remplaçant, journal `histo` (ancienne / nouvelle valeur, motif)
//   mnt_config/articles gabarits de caractéristiques par famille (modifiés par les valideurs), marqueur d'import
// Les demandes d'achat (maintenance-pieces.js) rattachent chaque ligne à une fiche à la soumission : fiche de même
// référence, sinon fiche provisoire « à valider » ; le visa technique exige des fiches validées.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import {
  nettoyerArticle, controlerArticle, doublonsArticle, changerStatut, differences, fusion, codeArticle, fusionnerGabarits, nettoyerGabarit,
  peutValiderArticle, peutCreerArticle, articlePourLigne, articleDepuisLigne, manquesValidation, ACTIONS_STATUT, STATUTS_ARTICLE, refsNorm,
} from "./shared/maintenance/articles.js";
import { norm } from "./shared/maintenance/pieces.js";

const db = () => getFirestore();
class ErreurArticle extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurArticle(code, m); };
const metier = (f) => { try { return f(); } catch (e) { if (e instanceof ErreurArticle) throw e; refus(e.message); } };
const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const signature = (u) => ({ uid: u.uid, nom: u.nom });
const PREFIXE = "photos/caisse/";

function utilisateur(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  return { uid: request.auth.uid, nom: request.auth.nom || "", roleCaisse: t.c || null, roleMaintenance: t.m || null, support: t.t === true };
}
const lireCfgOps = async () => fusionnerConfigOps((await db().doc("ops_config/config").get()).data());
export const lireGabarits = async () => fusionnerGabarits((await db().doc("mnt_config/articles").get()).data());
export const lireArticles = async () => (await db().collection("mnt_articles").get()).docs.map((x) => ({ id: x.id, ...x.data() }));
const photosPropres = (l) => (Array.isArray(l) ? l : []).filter((p) => String(p?.path || "").startsWith(PREFIXE) && String(p?.url || "").startsWith("https://firebasestorage.googleapis.com/"));
const entree = (u, action, { motif = "", changements = [] } = {}) => ({ at: Date.now(), par: u ? signature(u) : { uid: null, nom: "Système" }, action, ...(motif ? { motif } : {}), ...(changements.length ? { changements } : {}) });

/**
 * Création d'une fiche dans une transaction (code LS par le compteur unique compteurs/ART). Utilisée par la commande
 * et par la soumission d'une demande d'achat (fiche provisoire). Renvoie { id, code }.
 */
export async function creerFiche(a, u, { statut = "a_valider", provisoire = false, origineDemande = null, action = "Fiche créée" } = {}) {
  const ref = db().collection("mnt_articles").doc();
  return db().runTransaction(async (tx) => {
    const rc = db().doc("compteurs/ART");
    const n = ((await tx.get(rc)).data()?.n || 0) + 1;
    const code = codeArticle(a.famille, n);
    tx.set(rc, { n, at: FieldValue.serverTimestamp() });
    tx.set(ref, { ...a, code, statut, provisoire, origineDemande, remplacant: null, creeLe: Date.now(), creePar: u ? signature(u) : { uid: null, nom: "Système" }, majLe: Date.now(),
      valideLe: null, validePar: null, histo: [entree(u, action, { motif: origineDemande ? `Demande d'achat ${origineDemande}` : "" })] });
    return { id: ref.id, code };
  });
}

/** Nouvelle fiche : « à valider » (ou brouillon) ; une référence déjà connue exige de confirmer qu'il s'agit d'une autre pièce */
async function creerArticle(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutCreerArticle(u, cfg)) refus("Création de fiche réservée à la Maintenance, aux superviseurs et aux valideurs.", "permission-denied");
  const gabarits = await lireGabarits();
  const a = nettoyerArticle({ ...request.data?.v, photos: photosPropres(request.data?.v?.photos) }, gabarits);
  const pb = controlerArticle(a);
  if (pb.length) refus(pb[0]);
  const fortes = doublonsArticle(a, await lireArticles()).filter((x) => x.force === "forte");
  if (fortes.length && request.data?.confirmeDifferente !== true) {
    refus(`Référence déjà connue : ${fortes[0].article.code} — ${fortes[0].article.designation}. Comparez ; cochez « Pièce différente » pour créer quand même.`);
  }
  const statut = request.data?.brouillon === true ? "brouillon" : "a_valider";
  const r = await creerFiche(a, u, { statut, provisoire: request.data?.provisoire === true, action: request.data?.provisoire === true ? "Fiche provisoire (pièce introuvable)" : "Fiche créée" });
  // Créée directement validée par un valideur, si elle est complète
  if (request.data?.valider === true && peutValiderArticle(u, cfg) && !manquesValidation(a, gabarits).length) {
    await db().doc(`mnt_articles/${r.id}`).update({ statut: "active", valideLe: Date.now(), validePar: signature(u), histo: FieldValue.arrayUnion(entree(u, "Validée à la création")) });
  }
  return { ok: true, ...r };
}

/** Modification : le créateur tant qu'elle n'est pas validée ; ensuite les valideurs, avec motif. Journal avant / après. */
async function modifierArticle(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  const gabarits = await lireGabarits();
  const id = texte(request.data?.id, 60);
  const ref = db().doc(`mnt_articles/${id}`);
  const nouveau = nettoyerArticle({ ...request.data?.v, photos: photosPropres(request.data?.v?.photos) }, gabarits);
  const pb = controlerArticle(nouveau);
  if (pb.length) refus(pb[0]);
  const motif = texte(request.data?.motif, 300);
  const autres = await lireArticles();
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) refus("Fiche introuvable.", "not-found");
    const a = { id, ...s.data() };
    const valideur = peutValiderArticle(u, cfg);
    const createur = a.creePar?.uid === u.uid && ["brouillon", "a_valider"].includes(a.statut);
    if (!valideur && !createur) refus("Une fiche validée ne se modifie que par M. Boris Anoma, le responsable Maintenance ou la Direction.", "permission-denied");
    const changements = differences(a, nouveau);
    if (!changements.length) return { ok: true, inchange: true };
    if (a.statut !== "brouillon" && a.statut !== "a_valider" && motif.length < 4) refus("Indiquer le motif de la modification (fiche déjà validée).");
    const fortes = doublonsArticle({ ...nouveau, id }, autres).filter((x) => x.force === "forte");
    if (fortes.length && request.data?.confirmeDifferente !== true) refus(`Référence déjà connue : ${fortes[0].article.code} — ${fortes[0].article.designation}. Cochez « Pièce différente » pour garder les deux fiches.`);
    // Une fiche active modifiée sur sa définition (références, caractéristiques) reste active : la correction est tracée
    tx.update(ref, { ...nouveau, majLe: Date.now(), histo: FieldValue.arrayUnion(entree(u, "Modifiée", { motif, changements })) });
    return { ok: true };
  });
}

/** Valider, suspendre, déclarer obsolète, remplacer par une autre fiche, réactiver (valideurs) */
async function changerStatutArticle(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma, au responsable Maintenance et à la Direction.", "permission-denied");
  const gabarits = await lireGabarits();
  const id = texte(request.data?.id, 60);
  const action = String(request.data?.action || "");
  if (!ACTIONS_STATUT[action]) refus("Action inconnue.", "invalid-argument");
  const motif = texte(request.data?.motif, 300);
  const idRemplacant = texte(request.data?.remplacant, 60);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref(id));
    if (!s.exists) refus("Fiche introuvable.", "not-found");
    let remplacant = null;
    if (action === "remplacer") {
      const r = idRemplacant ? await tx.get(ref(idRemplacant)) : null;
      if (!r?.exists) refus("Choisir la fiche qui remplace celle-ci.");
      if (r.data().statut !== "active") refus("La fiche de remplacement doit être active.");
      remplacant = { id: r.id, code: r.data().code };
    }
    const c = metier(() => changerStatut({ id, ...s.data() }, action, { motif, remplacant, gabarits }));
    tx.update(ref(id), { ...c, majLe: Date.now(), ...(c.statut === "active" && action === "valider" ? { valideLe: Date.now(), validePar: signature(u), provisoire: false } : {}),
      histo: FieldValue.arrayUnion(entree(u, `${ACTIONS_STATUT[action].libelle} → ${STATUTS_ARTICLE[c.statut].nom}`, { motif: remplacant ? `${motif} (remplacée par ${remplacant.code})` : motif })) });
    return { ok: true, statut: c.statut };
  });
}
const ref = (id) => db().doc(`mnt_articles/${id}`);

/** Fusion de deux fiches (doublon constaté) : la fiche gardée reçoit les références de l'autre, qui devient « remplacée » */
async function fusionnerArticles(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma, au responsable Maintenance et à la Direction.", "permission-denied");
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquer le motif de la fusion.");
  const [ig, ia] = [texte(request.data?.garde, 60), texte(request.data?.absorbee, 60)];
  return db().runTransaction(async (tx) => {
    const [g, a] = [await tx.get(ref(ig)), await tx.get(ref(ia))];
    if (!g.exists || !a.exists) refus("Fiche introuvable.", "not-found");
    const f = metier(() => fusion({ id: g.id, ...g.data() }, { id: a.id, ...a.data() }));
    tx.update(ref(ig), { ...f.garde, majLe: Date.now(), histo: FieldValue.arrayUnion(entree(u, `Fusion : reçoit ${a.data().code}`, { motif, changements: differences(g.data(), { ...g.data(), ...f.garde }) })) });
    tx.update(ref(ia), { ...f.absorbee, majLe: Date.now(), histo: FieldValue.arrayUnion(entree(u, `Fusionnée dans ${g.data().code} → Remplacée`, { motif })) });
    return { ok: true };
  });
}

/** Gabarits de caractéristiques par famille (§6 : définis par les administrateurs du référentiel) */
async function enregistrerGabaritsArticles(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma, au responsable Maintenance et à la Direction.", "permission-denied");
  const gabarits = {};
  for (const [k, v] of Object.entries(request.data?.gabarits || {}).slice(0, 60)) {
    if (!/^[a-z0-9_]{2,30}$/.test(k)) continue;
    gabarits[k] = v === null ? null : nettoyerGabarit(v);
  }
  await db().doc("mnt_config/articles").set({ gabarits, majLe: Date.now(), majPar: signature(u) }, { merge: true });
  return { ok: true };
}

/**
 * Reprise de l'ancien catalogue (mnt_referentiels/catalogue) : une fiche par pièce qui n'existe pas encore (même
 * référence, ou même désignation et même famille sans référence) ; « active » si elle était cochée « validée » et
 * complète, sinon « à valider ». Peut être relancée sans créer de doublon.
 */
async function importerCatalogueArticles(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma, au responsable Maintenance et à la Direction.", "permission-denied");
  const gabarits = await lireGabarits();
  const items = (await db().doc("mnt_referentiels/catalogue").get()).data()?.items || [];
  const existants = await lireArticles();
  const vues = new Set(existants.flatMap((a) => refsNorm(a)));
  const sansRef = new Set(existants.map((a) => `${a.famille}|${norm(a.designation)}`));
  const aCreer = [];
  for (const x of items) {
    const refs = [x.ref, x.alternative].map(norm).filter(Boolean);
    const cle = `${x.famille || "autre"}|${norm(x.designation)}`;
    if (!norm(x.designation) || (refs.length ? refs.some((r) => vues.has(r)) : sansRef.has(cle))) continue;
    const a = nettoyerArticle({ designation: x.designation, famille: x.famille, sousSysteme: x.sousSysteme, unite: x.unite, marques: x.marque ? [x.marque] : [],
      origine: x.valide ? "constructeur" : "", gabarit: "",
      references: [x.ref && { type: "constructeur", valeur: x.ref, marque: x.marque }, x.alternative && { type: "compatible", valeur: x.alternative }].filter(Boolean) }, gabarits);
    if (controlerArticle(a).length) continue;
    refs.forEach((r) => vues.add(r)); sansRef.add(cle);
    aCreer.push({ a, statut: x.valide && !manquesValidation(a, gabarits).length ? "active" : "a_valider" });
  }
  if (!aCreer.length) return { ok: true, crees: 0 };
  // Numéros réservés d'un coup, puis écritures par paquets
  const debut = await db().runTransaction(async (tx) => {
    const rc = db().doc("compteurs/ART");
    const n = (await tx.get(rc)).data()?.n || 0;
    tx.set(rc, { n: n + aCreer.length, at: FieldValue.serverTimestamp() });
    return n;
  });
  const now = Date.now();
  await Promise.all(aCreer.map(({ a, statut }, i) => db().collection("mnt_articles").doc().set({ ...a, code: codeArticle(a.famille, debut + i + 1), statut, provisoire: false, origineDemande: null,
    remplacant: null, creeLe: now, creePar: signature(u), majLe: now, valideLe: statut === "active" ? now : null, validePar: statut === "active" ? signature(u) : null,
    histo: [entree(u, "Reprise de l'ancien catalogue", { motif: statut === "active" ? "Pièce cochée « validée » dans l'ancien catalogue" : "" })] })));
  await db().doc("mnt_config/articles").set({ importLe: now, importPar: signature(u), importes: FieldValue.increment(aCreer.length) }, { merge: true });
  return { ok: true, crees: aCreer.length };
}

/**
 * Lignes d'une demande d'achat rattachées à une fiche (soumission) : fiche déjà choisie (contrôlée : ni remplacée, ni
 * obsolète, ni suspendue), sinon fiche de même référence, sinon fiche provisoire « à valider » créée depuis la ligne
 * (annexe B : la pièce introuvable ne bloque pas la déclaration ; la fiche est validée avant l'achat). Renvoie les lignes.
 */
export async function rattacherLignes(d, u) {
  const articles = await lireArticles();
  const parId = new Map(articles.map((a) => [a.id, a]));
  const lignes = [];
  for (const l of d.lignes || []) {
    let a = l.articleId ? parId.get(l.articleId) : null;
    if (l.articleId && !a) refus(`Ligne « ${l.designation} » : fiche article introuvable, choisissez-la à nouveau.`);
    if (a && ["remplacee", "obsolete", "suspendue"].includes(a.statut)) {
      refus(`Ligne « ${l.designation} » : la fiche ${a.code} est ${STATUTS_ARTICLE[a.statut].nom.toLowerCase()}${a.remplacant ? ` (remplacée par ${a.remplacant.code})` : ""} : choisissez la fiche à jour.`);
    }
    if (!a) a = articlePourLigne(l, articles);
    if (!a) {
      const p = nettoyerArticle(articleDepuisLigne(l, { marque: d.marque }), await lireGabarits());
      const r = await creerFiche(p, u, { statut: "a_valider", provisoire: true, origineDemande: d.id, action: "Fiche provisoire créée depuis une demande d'achat" });
      a = { ...p, id: r.id, code: r.code, statut: "a_valider" };
      articles.push(a); parId.set(a.id, a);
    }
    lignes.push({ ...l, articleId: a.id, articleCode: a.code, articleStatut: a.statut });
  }
  return lignes;
}

export const COMMANDES_ARTICLES = { creerArticle, modifierArticle, changerStatutArticle, fusionnerArticles, enregistrerGabaritsArticles, importerCatalogueArticles };
