// =============================================================
// Module Planning (demande du SAF du 29/10/2026, point 1) : inscription du personnel au planning des sites, passage
// en activité / en repos, changement de site, retrait. Écritures réservées aux gestionnaires (Mme YTE FATIMAH KPILE,
// dite Mme SORO, Mme KONE TILOKENI, Mme TANO AXELLE) ; réglages (gestionnaire, interrupteur du blocage) : Direction et support. Chaque changement est
// gardé dans l'historique de la fiche (date, auteur). Logique : shared/planning/index.js.
// =============================================================
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import {
  nettoyerInscription, controlerInscription, clePlanning, estGestionnairePlanning, peutReglerPlanning, fusionnerConfigPlanning,
  POSTES_PLANNING, SITUATIONS_PLANNING, rubriqueDe, indexPlanning,
} from "./shared/planning/index.js";
import {
  nettoyerSaisie, controlerSaisie, casesDeSaisie, appliquerCases, depassement, placerReposObligatoires, moisAutour, joursDesLignes, lignesParMois,
  CODES_GRILLE, EFFACER, casesParPersonne,
} from "./shared/planning/grille.js";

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
  if (!estGestionnairePlanning(u, await lireConfigPlanning())) refus("Seules les gestionnaires du planning le renseignent.", "permission-denied");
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

/** Inscription de plusieurs personnes avec les mêmes site et dates ; le poste est propre à chacune ; les déjà inscrites sont laissées */
async function inscrirePlanningGroupe(request) {
  const u = await gestionnaire(request);
  const liste = Array.isArray(request.data?.personnes) ? request.data.personnes : [];
  if (!liste.length) refus("Cocher au moins une personne.", "invalid-argument");
  if (liste.length > 400) refus("400 personnes au maximum par inscription.", "invalid-argument");
  const commun = request.data?.commun || {};
  const fiches = liste.map((x) => nettoyerInscription({ ...commun, nom: x?.nom, poste: x?.poste }));
  for (const p of fiches) {
    const err = controlerInscription(p);
    if (err) refus(p.nom ? `${p.nom} : ${err}` : err, "invalid-argument");
  }
  const now = Date.now();
  return db().runTransaction(async (tx) => {
    const refs = fiches.map((p) => db().doc(`planning/${clePlanning(p.nom)}`));
    const lus = await Promise.all(refs.map((r) => tx.get(r)));
    const deja = [];
    let inscrits = 0;
    fiches.forEach((p, i) => {
      if (lus[i].exists && !lus[i].data().retire) { deja.push(p.nom); return; }
      const histo = [...(lus[i].exists ? lus[i].data().histo || [] : []), { at: now, par: signature(u), action: `Inscription : ${resume(p)}`, note: p.note }];
      tx.set(refs[i], { ...p, rubrique: rubriqueDe(p.poste), retire: false, inscritLe: now, inscritPar: signature(u), majLe: now, majPar: signature(u), histo });
      inscrits++;
    });
    return { inscrits, deja };
  });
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

/** Réglages : gestionnaire ajoutée (une personne, en plus des trois habituelles) et interrupteur du blocage — Direction et support */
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
    : `Gestionnaire ajoutée : ${cfg.gestionnaires[0]?.nom || "aucune"}`;
  await db().doc("planning_config/config").set({ ...cfg, majLe: now, majPar: signature(u), journal: FieldValue.arrayUnion({ at: now, par: signature(u), action }) }, { merge: true });
  return { ok: true, ...cfg };
}

/** Index des inscriptions actives, lu seulement si le blocage est actif (sinon null) */
export async function planningSiBlocage() {
  const cfg = await lireConfigPlanning();
  if (!cfg.blocage) return null;
  return { cfg, index: indexPlanning((await db().collection("planning").get()).docs.map((x) => x.data())) };
}
/** Cases du calendrier pour ces mois : Map clé → cases */
export async function casesDesMois(mois) {
  if (!mois.length) return new Map();
  return casesParPersonne((await db().collection("planning_lignes").where("mois", "in", mois.slice(0, 30)).get()).docs.map((x) => x.data()));
}

/**
 * Grille du planning (dossier RH du 31/10/2026) : planning_lignes/{AAAA-MM}_{clé} { cle, nom, mois, j: { JJ: { c, s, n, par, at } } }.
 * Réservée à la RH, personnes inscrites seulement. Un 23e jour de travail d'affilée n'est pas enregistré : la commande renvoie
 * `refus` [{ nom, date }] sans rien écrire ; avec `placerRepos`, un repos est posé à cette date et le reste est enregistré.
 */
async function saisirPlanning(request) {
  const u = await gestionnaire(request);
  const s = nettoyerSaisie(request.data);
  const err = controlerSaisie(s);
  if (err) refus(err, "invalid-argument");
  const mois = moisAutour(s.du, s.au);
  const now = Date.now();
  const cases = casesDeSaisie(s).map((x) => ({ date: x.date, case: x.case && { ...x.case, par: u.nom, at: now } }));
  return db().runTransaction(async (tx) => {
    const fiches = await Promise.all(s.cles.map((c) => tx.get(db().doc(`planning/${c}`))));
    const absent = fiches.find((f) => !f.exists || f.data().retire);
    if (absent) refus(`${absent.id} n'est pas inscrit(e) au planning.`, "not-found");
    const refs = s.cles.flatMap((c) => mois.map((m) => db().doc(`planning_lignes/${m}_${c}`)));
    const lus = await Promise.all(refs.map((r) => tx.get(r)));
    const ecritures = []; const refuses = []; let poses = 0;
    s.cles.forEach((cle, i) => {
      const lignes = mois.map((m, k) => lus[i * mois.length + k]).filter((x) => x.exists).map((x) => x.data());
      const avant = joursDesLignes(lignes);
      let { jours, ecrits } = appliquerCases(avant, cases, { ecraser: s.ecraser });
      const jourDeTrop = depassement(jours, ecrits);
      if (jourDeTrop) {
        if (!s.placerRepos) { refuses.push({ nom: fiches[i].data().nom, date: jourDeTrop }); return; }
        const r = placerReposObligatoires(jours, ecrits);
        jours = r.jours; poses += r.poses.length;
        r.poses.forEach((d) => { jours[d] = { ...jours[d], par: u.nom, at: now }; });
      }
      const parMois = lignesParMois(jours, mois);
      mois.forEach((m, k) => {
        if (JSON.stringify(parMois[m]) === JSON.stringify(lus[i * mois.length + k].data()?.j || {})) return;
        ecritures.push([refs[i * mois.length + k], { cle, nom: fiches[i].data().nom, mois: m, j: parMois[m], majLe: now, majPar: signature(u) }]);
      });
    });
    if (refuses.length) return { refus: refuses };
    ecritures.forEach(([ref, d]) => tx.set(ref, d));
    tx.set(db().collection("planning_journal").doc(), { at: now, par: signature(u), du: s.du, au: s.au, code: s.code, site: s.site, personnes: s.cles.length, noms: s.cles.slice(0, 20), rotation: s.rotation, poses,
      action: s.code === EFFACER ? "Jours effacés" : CODES_GRILLE[s.code].libelle });
    return { ok: true, poses };
  });
}

export const COMMANDES_PLANNING = { inscrirePlanning, inscrirePlanningGroupe, modifierPlanning, retirerPlanning, enregistrerConfigPlanning, saisirPlanning };
