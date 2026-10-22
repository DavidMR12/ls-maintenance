// =============================================================
// Lot P1 — référentiel des pièces (spécification « Identification des pièces et rattachement aux tickets » du
// 19/10/2026). Logique : shared/maintenance/articles.js.
//
// Collections (écrites uniquement ici) :
//   mnt_articles/{id}   fiche article : id technique immuable (id du document), code LS (compteurs/ART), désignation,
//                       famille, références (format d'origine + forme normalisée `refsNorm`), gabarit et caractéristiques,
//                       photos, classification, statut, remplaçant, journal `histo` (ancienne / nouvelle valeur, motif)
//   mnt_config/articles gabarits de caractéristiques par famille (modifiés par les valideurs), marqueur d'import
//   mnt_materiels/{immat} fiche technique d'un matériel (lot P2) : version / motorisation, n° de série
// Les demandes d'achat (maintenance-pieces.js) rattachent chaque ligne à une fiche à la soumission : fiche de même
// référence, sinon fiche provisoire « à valider » ; le visa technique exige des fiches validées.
// Lot P2 : compatibilités (pièce ↔ matériel / modèle) et équivalences (pièce ↔ pièce) dans la fiche ; une pièce
// déclarée incompatible avec le matériel est refusée à la soumission ; le visa technique exige une compatibilité
// confirmée (directe ou par équivalence validée) ; l'état de compatibilité est gardé sur la ligne (instantané).
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { fusionnerConfigOps } from "./shared/operations/index.js";
import {
  nettoyerArticle, controlerArticle, doublonsArticle, changerStatut, differences, fusion, codeArticle, fusionnerGabarits, nettoyerGabarit,
  peutValiderArticle, peutCreerArticle, articlePourLigne, articleDepuisLigne, manquesValidation, ACTIONS_STATUT, STATUTS_ARTICLE, refsNorm,
} from "./shared/maintenance/articles.js";
import { norm } from "./shared/maintenance/pieces.js";
import {
  nettoyerCompatibilite, controlerCompatibilite, libelleCompat, STATUTS_COMPAT, nettoyerEquivalence, controlerEquivalence, avecEquivalence, RELATIONS,
  STATUTS_EQUIV, nettoyerMateriel, materielDe, compatibiliteEtendue, instantaneCompat, niveauConfirme, NIVEAUX_COMPAT,
} from "./shared/maintenance/compatibilites.js";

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
    if (!valideur && !createur) refus("Une fiche validée ne se modifie que par M. Boris Anoma (ou, en son absence, la Direction et Loïc).", "permission-denied");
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
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma (ou, en son absence, à la Direction et à Loïc).", "permission-denied");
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
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma (ou, en son absence, à la Direction et à Loïc).", "permission-denied");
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
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma (ou, en son absence, à la Direction et à Loïc).", "permission-denied");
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
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma (ou, en son absence, à la Direction et à Loïc).", "permission-denied");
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
  const m = await materielServeur(d);
  const parId = new Map(articles.map((a) => [a.id, a]));
  const lignes = [];
  for (const l of d.lignes || []) {
    // Main-d'œuvre / prestation : pas de fiche article ni de compatibilité
    if (d.typeDemande === "prestation" || l.famille === "prestation") { lignes.push({ ...l, articleId: null, articleCode: null, articleStatut: null, compat: null }); continue; }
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
    // Lot P2 : pièce déclarée incompatible avec ce matériel → refusée ; sinon l'état de compatibilité est gardé
    const c = compatibiliteEtendue(a, m, articles);
    if (c.niveau === "incompatible") refus(`Ligne « ${l.designation} » : la fiche ${a.code} est déclarée incompatible avec ${d.immat} (${c.raison}). Choisissez une autre pièce.`);
    lignes.push({ ...l, articleId: a.id, articleCode: a.code, articleStatut: a.statut, compat: instantaneCompat(c, a) });
  }
  return lignes;
}

/** Matériel d'une demande : immatriculation et libellé du registre (enregistré dans la demande) + fiche technique */
export async function materielServeur(d) {
  const t = d?.immat ? (await db().doc(`mnt_materiels/${String(d.immat).replace(/\//g, "_")}`).get()).data() : null;
  return materielDe({ id: d?.immat, marque: d?.marque }, t || {});
}
/**
 * Visa technique (lot P2) : chaque ligne rattachée à une fiche doit être compatible avec le matériel (confirmée, ou par
 * équivalence validée). Renvoie les lignes à confirmer [{ ligne, code, raison }].
 */
export const FICHES_BLOQUANTES = ["remplacee", "obsolete", "suspendue"];
export async function compatibilitesAConfirmer(d) {
  const lignes = (d.lignes || []).filter((l) => l.articleId);
  if (!lignes.length) return [];
  const [articles, m] = [await lireArticles(), await materielServeur(d)];
  const parId = new Map(articles.map((a) => [a.id, a]));
  // D'abord les fiches à valider (lot P1), puis la compatibilité
  // Une fiche remplacée, obsolète ou suspendue bloque ; une fiche encore « à valider » (provisoire) ne bloque plus
  const inactives = lignes.map((l) => parId.get(l.articleId)).filter((a) => a && FICHES_BLOQUANTES.includes(a.statut));
  if (inactives.length) refus(`Fiche à remplacer dans la demande : ${[...new Set(inactives.map((a) => `${a.code} (${a.designation}) « ${STATUTS_ARTICLE[a.statut]?.nom || a.statut} »`))].join(", ")}. Renvoyez la demande pour choisir une fiche active.`);
  return lignes.map((l) => {
    const a = parId.get(l.articleId);
    const c = a ? compatibiliteEtendue(a, m, articles) : { niveau: "inconnue", raison: "Fiche introuvable" };
    return niveauConfirme(c.niveau) ? null : { ligne: l.designation, code: l.articleCode, raison: c.raison, niveau: c.niveau };
  }).filter(Boolean);
}

/**
 * Visa technique en un seul geste (demande de David du 21/10/2026, après le blocage de M. Boris sur PDR-2026-000011) :
 * quand le valideur des fiches (M. Boris, ou ses suppléants) donne le visa technique, les fiches provisoires « à valider »
 * de la demande sont validées et, quand aucune compatibilité n'est renseignée, celle du modèle du matériel est enregistrée
 * « validée LS », tracées à son nom avec la demande comme source. Restent bloquantes : une fiche incomplète (référence…),
 * remplacée, obsolète ou suspendue, et une règle de compatibilité existante non confirmée (version, équivalence…). Renvoie le nombre de fiches validées et de compatibilités ajoutées.
 */
export async function validerPourVisa(d, u) {
  const lignes = (d.lignes || []).filter((l) => l.articleId);
  if (!lignes.length) return { fiches: 0, compat: 0 };
  const [gabarits, m] = [await lireGabarits(), await materielServeur(d)];
  const source = `Visa technique de la demande ${d.num || d.id}`;
  let fiches = 0; let compat = 0; const incompletes = [];
  for (const id of [...new Set(lignes.map((l) => l.articleId))]) {
    await db().runTransaction(async (tx) => {
      const s = await tx.get(ref(id));
      if (!s.exists) return;
      const a = { id, ...s.data() };
      const maj = {}; const lignesHisto = [];
      if (["brouillon", "a_valider"].includes(a.statut)) {
        // Fiche incomplète (ex. sans référence) : elle reste « à valider », le visa n'est pas bloqué (signalement du 22/10/2026)
        let c = null;
        try { c = changerStatut(a, "valider", { gabarits }); } catch (e) { incompletes.push(`${a.code} (${e.message.replace(/^Fiche incomplète : /, "")})`); }
        if (c) {
          Object.assign(maj, c, { valideLe: Date.now(), validePar: signature(u), provisoire: false });
          lignesHisto.push(entree(u, "Valider la fiche → Active", { motif: source }));
          fiches++;
        }
      } else if (a.statut !== "active") refus(`${a.code} (${a.designation}) est « ${STATUTS_ARTICLE[a.statut]?.nom || a.statut} » : choisissez une fiche active dans la ligne.`);
      const articles = (await tx.get(db().collection("mnt_articles"))).docs.map((x) => ({ id: x.id, ...x.data() }));
      const ce = compatibiliteEtendue({ ...a, ...maj }, m, articles);
      // Seulement quand rien n'est renseigné : une règle existante (version, à confirmer, équivalence, incompatibilité) reste à traiter
      const regles = (a.compatibilites || []).filter((c) => !c.archivee && (c.portee === "materiel" ? c.immat === m.id : c.modele === m.modele));
      if (ce.niveau === "inconnue" && !regles.length) {
        const e = nettoyerCompatibilite(m.modele ? { portee: "modele", modele: m.modele, statut: "validee_ls", source } : { portee: "materiel", immat: m.id || d.immat, statut: "validee_ls", source });
        const pb = controlerCompatibilite(e);
        if (pb.length) refus(`${a.code} : ${pb[0]}`);
        maj.compatibilites = [...(a.compatibilites || []), { ...e, par: signature(u), at: Date.now(), creePar: signature(u), creeLe: Date.now() }];
        maj.versionCompat = (a.versionCompat || 0) + 1;
        lignesHisto.push(entree(u, "Compatibilité ajoutée", { motif: source, changements: [{ champ: "compatibilites", libelle: "Compatibilité", avant: "", apres: `${libelleCompat(e)} — ${STATUTS_COMPAT[e.statut].nom}` }] }));
        compat++;
      }
      if (lignesHisto.length) tx.update(ref(id), { ...maj, majLe: Date.now(), histo: FieldValue.arrayUnion(...lignesHisto) });
    });
  }
  return { fiches, compat, incompletes };
}

// ---------------------------------------------------------------- Lot P2 : compatibilités, équivalences, matériels
/**
 * Ajout ou modification d'une compatibilité. Tout créateur de fiche peut proposer « à confirmer » ; les valideurs
 * donnent les autres statuts (confirmée constructeur, validée LS, incompatible) et modifient. Journal + versionCompat.
 */
async function enregistrerCompatibilite(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutCreerArticle(u, cfg)) refus("Réservé à la Maintenance, aux superviseurs et aux valideurs.", "permission-denied");
  const valideur = peutValiderArticle(u, cfg);
  const e = nettoyerCompatibilite({ ...request.data?.entree, archivee: false, preuve: photosPropres([request.data?.entree?.preuve])[0] || null });
  const pb = controlerCompatibilite(e);
  if (pb.length) refus(pb[0]);
  if (!valideur && e.statut !== "a_confirmer") refus("Seul M. Boris Anoma (ou, en son absence, la Direction et Loïc) confirme une compatibilité ou déclare une incompatibilité. Proposez-la « à confirmer ».", "permission-denied");
  const id = texte(request.data?.articleId, 60);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref(id));
    if (!s.exists) refus("Fiche introuvable.", "not-found");
    const a = s.data();
    const liste = a.compatibilites || [];
    const ancienne = liste.find((x) => x.id === e.id);
    if (ancienne && !valideur && !(ancienne.par?.uid === u.uid && ancienne.statut === "a_confirmer")) refus("Seuls les valideurs modifient une compatibilité enregistrée.", "permission-denied");
    const ligne = { ...e, par: signature(u), at: Date.now(), ...(ancienne ? { creePar: ancienne.creePar || ancienne.par, creeLe: ancienne.creeLe || ancienne.at } : { creePar: signature(u), creeLe: Date.now() }) };
    const nouvelle = ancienne ? liste.map((x) => (x.id === e.id ? ligne : x)) : [...liste, ligne];
    const avant = ancienne ? `${libelleCompat(ancienne)} — ${STATUTS_COMPAT[ancienne.statut].nom}` : "";
    tx.update(ref(id), { compatibilites: nouvelle, versionCompat: (a.versionCompat || 0) + 1, majLe: Date.now(),
      histo: FieldValue.arrayUnion(entree(u, ancienne ? "Compatibilité modifiée" : "Compatibilité ajoutée", { motif: e.source,
        changements: [{ champ: "compatibilites", libelle: "Compatibilité", avant, apres: `${libelleCompat(e)} — ${STATUTS_COMPAT[e.statut].nom}` }] })) });
    return { ok: true, id: e.id };
  });
}

/** Retrait d'une compatibilité : archivée (jamais supprimée), motif obligatoire */
async function archiverCompatibilite(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma (ou, en son absence, à la Direction et à Loïc).", "permission-denied");
  const motif = texte(request.data?.motif, 300);
  if (motif.length < 4) refus("Indiquer le motif.");
  const id = texte(request.data?.articleId, 60);
  const cle = texte(request.data?.entreeId, 40);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref(id));
    if (!s.exists) refus("Fiche introuvable.", "not-found");
    const a = s.data();
    const x = (a.compatibilites || []).find((y) => y.id === cle);
    if (!x) refus("Compatibilité introuvable.", "not-found");
    tx.update(ref(id), { compatibilites: a.compatibilites.map((y) => (y.id === cle ? { ...y, archivee: true, archiveePar: signature(u), archiveeLe: Date.now(), motifArchive: motif } : y)),
      versionCompat: (a.versionCompat || 0) + 1, majLe: Date.now(), histo: FieldValue.arrayUnion(entree(u, "Compatibilité retirée (archivée)", { motif, changements: [{ champ: "compatibilites", libelle: "Compatibilité", avant: libelleCompat(x), apres: "" }] })) });
    return { ok: true };
  });
}

/** Équivalence proposée entre deux fiches (écrite sur les deux) ; un valideur peut la valider directement */
async function proposerEquivalence(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutCreerArticle(u, cfg)) refus("Réservé à la Maintenance, aux superviseurs et aux valideurs.", "permission-denied");
  const valider = request.data?.valider === true && peutValiderArticle(u, cfg);
  const [ia, ib] = [texte(request.data?.articleId, 60), texte(request.data?.autreId, 60)];
  const q = nettoyerEquivalence({ ...request.data?.equivalence, articleId: ib });
  return db().runTransaction(async (tx) => {
    const [sa, sb] = [await tx.get(ref(ia)), await tx.get(ref(ib))];
    if (!sa.exists) refus("Fiche introuvable.", "not-found");
    const pb = controlerEquivalence(q, { id: ia }, sb.exists ? { id: ib } : null);
    if (pb.length) refus(pb[0]);
    const now = Date.now();
    const commun = { relation: q.relation, conditions: q.conditions, source: q.source, statut: valider ? "validee" : "a_valider", proposePar: signature(u), proposeLe: now,
      ...(valider ? { validePar: signature(u), valideLe: now } : {}) };
    const [a, b] = [sa.data(), sb.data()];
    const libelle = `${RELATIONS[q.relation]}${q.conditions ? ` (${q.conditions})` : ""} — ${STATUTS_EQUIV[commun.statut]}`;
    tx.update(ref(ia), { equivalences: avecEquivalence(a.equivalences, { ...commun, articleId: ib, code: b.code, designation: b.designation }), versionCompat: (a.versionCompat || 0) + 1, majLe: now,
      histo: FieldValue.arrayUnion(entree(u, `Équivalence avec ${b.code}`, { motif: q.source, changements: [{ champ: "equivalences", libelle: "Équivalence", avant: "", apres: libelle }] })) });
    tx.update(ref(ib), { equivalences: avecEquivalence(b.equivalences, { ...commun, articleId: ia, code: a.code, designation: a.designation }), versionCompat: (b.versionCompat || 0) + 1, majLe: now,
      histo: FieldValue.arrayUnion(entree(u, `Équivalence avec ${a.code}`, { motif: q.source, changements: [{ champ: "equivalences", libelle: "Équivalence", avant: "", apres: libelle }] })) });
    return { ok: true };
  });
}

/** Validation technique d'une équivalence (obligatoire avant qu'elle serve à un achat) ou rejet motivé */
async function deciderEquivalence(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma (ou, en son absence, à la Direction et à Loïc).", "permission-denied");
  const decision = request.data?.decision === "valider" ? "validee" : request.data?.decision === "rejeter" ? "rejetee" : null;
  if (!decision) refus("Décision inconnue.", "invalid-argument");
  const motif = texte(request.data?.motif, 300);
  if (decision === "rejetee" && motif.length < 4) refus("Indiquer le motif du rejet.");
  const [ia, ib] = [texte(request.data?.articleId, 60), texte(request.data?.autreId, 60)];
  return db().runTransaction(async (tx) => {
    const [sa, sb] = [await tx.get(ref(ia)), await tx.get(ref(ib))];
    if (!sa.exists || !sb.exists) refus("Fiche introuvable.", "not-found");
    const now = Date.now();
    for (const [s, autre] of [[sa, sb], [sb, sa]]) {
      const a = s.data();
      const q = (a.equivalences || []).find((x) => x.articleId === autre.id);
      if (!q) refus("Équivalence introuvable.", "not-found");
      tx.update(ref(s.id), { equivalences: avecEquivalence(a.equivalences, { ...q, statut: decision, validePar: signature(u), valideLe: now, ...(motif ? { motifDecision: motif } : {}) }),
        versionCompat: (a.versionCompat || 0) + 1, majLe: now,
        histo: FieldValue.arrayUnion(entree(u, `Équivalence avec ${autre.data().code} ${decision === "validee" ? "validée" : "rejetée"}`, { motif })) });
    }
    return { ok: true };
  });
}

/** Fiche technique d'un matériel (version / motorisation, n° de série) : base des compatibilités par version */
async function enregistrerMateriel(request) {
  const u = utilisateur(request);
  const cfg = await lireCfgOps();
  if (!peutValiderArticle(u, cfg)) refus("Réservé à M. Boris Anoma (ou, en son absence, à la Direction et à Loïc).", "permission-denied");
  const id = texte(request.data?.id, 30).toUpperCase().replace(/\//g, "_");
  if (!id) refus("Matériel manquant.", "invalid-argument");
  const v = nettoyerMateriel(request.data);
  const r = db().doc(`mnt_materiels/${id}`);
  const avant = (await r.get()).data() || {};
  const changements = ["version", "motorisation", "serie"].filter((k) => (avant[k] || "") !== v[k]).map((k) => ({ champ: k, avant: avant[k] || "", apres: v[k] }));
  if (!changements.length) return { ok: true, inchange: true };
  await r.set({ ...v, majLe: Date.now(), majPar: signature(u), histo: FieldValue.arrayUnion(entree(u, "Fiche technique modifiée", { changements })) }, { merge: true });
  return { ok: true };
}

export const COMMANDES_ARTICLES = {
  creerArticle, modifierArticle, changerStatutArticle, fusionnerArticles, enregistrerGabaritsArticles, importerCatalogueArticles,
  enregistrerCompatibilite, archiverCompatibilite, proposerEquivalence, deciderEquivalence, enregistrerMateriel,
};
