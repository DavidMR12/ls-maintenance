// Module Pointage — logique métier pure (aucune dépendance Firebase), partagée entre l'application
// et les Cloud Functions. Cahier des charges « Pointage et rapport d'activité » V1.1 du 13/10/2026,
// étape 1 (pointage sans argent) ; réponses de la Direction du 14/10/2026 : photo obligatoire, GPS
// facultatif ; précisions de David : pas d'horaires de service, DEUX pointages par jour — le matin
// (8 h : situation du jour, compteur de départ) et le soir (21 h : fin de journée, compteur de fin) ;
// les superviseurs changent de site : tous les superviseurs sont responsables de tous les sites ;
// les chauffeurs ne sont pas fixes sur un site non plus (« ça tourne ») : une seule liste de personnes
// attendues, et chacun indique chaque matin le site où il se trouve.
//
// Une « journée » = une personne × une date (heure d'Abidjan = UTC, sans changement d'heure) :
//   attendu → declaree → validee | retournee (re-déclarable) ; non_renseignee à la clôture de la fenêtre.
// Le silence ne vaut jamais absence (NTF-06) : « non renseignée » reste une anomalie à traiter.

import { clePlanning, cleSansOrdre } from "../planning/index.js";

/** Responsables du pointage par leur nom, pour tout le personnel (demandes de David du 02/11/2026) ; réglages : Direction seule */
export const RESPONSABLES_POINTAGE = ["KONE TILOKENI", "TANO AXELLE MARIE-ANDREE", "YTE FATIMAH KPILE"];
export const estResponsableNomme = (nom) => RESPONSABLES_POINTAGE.some((n) => clePlanning(n) === clePlanning(nom));

/** Situations du jour (PNT-09, NTF-02) */
// `soir` : la situation appelle le pointage de fin de journée (pas pour malade ni congé)
export const SITUATIONS = [
  { k: "en_fonction_camion", libelle: "En fonction avec camion / engin", court: "Avec camion", surSite: true, vehicule: true, photo: true, soir: true },
  { k: "sans_camion", libelle: "Sur site sans camion", court: "Sans camion", surSite: true, motif: true, photo: true, soir: true },
  { k: "demi_journee", libelle: "Demi-journée", court: "Demi-journée", surSite: true, photo: true, soir: true },
  { k: "mixte", libelle: "Journée mixte (siège puis site, montée, descente, deux sites)", court: "Mixte", surSite: true, lieu: true, photo: true, soir: true },
  { k: "repos", libelle: "Repos sur site", court: "Repos", surSite: true, photo: true, soir: true },
  { k: "malade", libelle: "Malade", court: "Malade", surSite: false, photo: false, soir: false },
  { k: "conge", libelle: "Congé / permission", court: "Congé", surSite: false, photo: false, soir: false },
  { k: "mission", libelle: "Mission / déplacement", court: "Mission", surSite: false, lieu: true, photo: true, soir: true },
  { k: "autre", libelle: "Autre (préciser)", court: "Autre", surSite: false, commentaire: true, photo: true, soir: true },
];
export const situationDe = (k) => SITUATIONS.find((s) => s.k === k) || null;

/** Motifs « sur site sans camion » (VEH-03) */
export const MOTIFS_SANS_CAMION = ["Travail sans camion", "Attente", "Aide", "Formation", "Entretien"];

export const ETATS_JOUR = {
  attendu: { libelle: "Situation non déclarée", couleur: "#ED7D31" },
  declaree: { libelle: "Déclarée – à confirmer", couleur: "#FFC000" },
  validee: { libelle: "Confirmée par le responsable", couleur: "#00B050" },
  retournee: { libelle: "Retournée – à corriger", couleur: "#C00000" },
  non_renseignee: { libelle: "Non renseignée (fin de journée)", couleur: "#C00000" },
};

/** États du pointage du soir */
export const ETATS_SOIR = {
  attendu: { libelle: "Fin de journée non pointée", couleur: "#ED7D31" },
  declaree: { libelle: "Fin de journée pointée", couleur: "#00B050" },
  non_renseignee: { libelle: "Fin de journée non renseignée", couleur: "#C00000" },
};

export const MOMENTS = ["matin", "soir"];

export const CONFIG_POINTAGE_DEFAUT = {
  heure: "08:00", // pointage du matin
  fin: "20:00", // clôture des rappels du matin
  heureSoir: "21:00", // pointage du soir (fin de journée)
  finSoir: "23:30", // clôture des rappels du soir
  actif: false, // pointage en service (rappels, accès des personnes attendues)
  sitesPilotes: [], // pilote sur tous les sites à la fois (décision de David du 08/11/2026) : attendus = inscrits du planning
  superviseurs: [], // responsables de TOUS les sites [{ uid, nom }] : les superviseurs changent de site
  rhUids: [], // destinataires RH du point de fin de journée
};

const hhmm = (s, defaut) => (/^\d{2}:\d{2}$/.test(String(s || "")) ? String(s) : defaut);
const minutes = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

/** Configuration complète et propre */
export function fusionnerConfigPointage(c) {
  const x = { ...CONFIG_POINTAGE_DEFAUT, ...(c || {}) };
  x.heure = hhmm(x.heure, CONFIG_POINTAGE_DEFAUT.heure);
  x.fin = hhmm(x.fin, CONFIG_POINTAGE_DEFAUT.fin);
  if (minutes(x.fin) <= minutes(x.heure)) x.fin = CONFIG_POINTAGE_DEFAUT.fin;
  x.heureSoir = hhmm(x.heureSoir, CONFIG_POINTAGE_DEFAUT.heureSoir);
  x.finSoir = hhmm(x.finSoir, CONFIG_POINTAGE_DEFAUT.finSoir);
  if (minutes(x.heureSoir) < minutes(x.fin)) x.heureSoir = CONFIG_POINTAGE_DEFAUT.heureSoir;
  if (minutes(x.finSoir) <= minutes(x.heureSoir)) x.finSoir = CONFIG_POINTAGE_DEFAUT.finSoir;
  // Ancienne configuration par site (v62-v63) : en service dès qu'un site était coché
  x.actif = c?.actif !== undefined ? c.actif === true : Array.isArray(c?.sitesActifs) && c.sitesActifs.length > 0;
  delete x.sitesActifs;
  const vus = new Set();
  x.superviseurs = (Array.isArray(x.superviseurs) ? x.superviseurs : [])
    .filter((s) => s?.uid && !vus.has(s.uid) && vus.add(s.uid))
    .map((s) => ({ uid: String(s.uid), nom: String(s.nom || "").trim().slice(0, 80) }));
  x.superviseurUids = x.superviseurs.map((s) => s.uid);
  x.rhUids = [...new Set((Array.isArray(x.rhUids) ? x.rhUids : []).map(String).filter(Boolean))];
  // Tous les sites en service (08/11/2026) : un ancien choix d'un seul site enregistré est ignoré
  x.sitesPilotes = [];
  return x;
}

/**
 * Coordinateurs des Opérations = responsables du Pointage (demande de David du 05/11/2026, TRAORE IBRAHIMA) : ajoutés
 * aux responsables (Équipe du jour, pointage assisté, confirmation, rappels, alertes) sans être enregistrés dans les
 * Réglages du Pointage ; retirés d'office s'ils ne sont plus coordinateurs.
 */
export function avecCoordinateurs(config, cfgOps) {
  const coord = (Array.isArray(cfgOps?.coordinateurs) ? cfgOps.coordinateurs : []).filter((x) => x?.uid);
  const deja = new Set(config.superviseurUids || []);
  const ajouts = coord.filter((x) => !deja.has(x.uid)).map((x) => ({ uid: String(x.uid), nom: String(x.nom || "").trim().slice(0, 80), coordinateur: true }));
  if (!ajouts.length) return config;
  return { ...config, superviseurs: [...(config.superviseurs || []), ...ajouts], superviseurUids: [...(config.superviseurUids || []), ...ajouts.map((x) => x.uid)] };
}

/** Fenêtre d'un pointage (matin ou soir) en minutes depuis minuit */
export function fenetre(config, moment = "matin") {
  const c = fusionnerConfigPointage(config);
  return moment === "soir" ? { debut: minutes(c.heureSoir), fin: minutes(c.finSoir) } : { debut: minutes(c.heure), fin: minutes(c.fin) };
}

/** Période de service du pointage, fixée par le serveur : chaque remise en service repart de ce jour */
export function periodeService(avant, actif, date) {
  if (actif) return { enServiceDepuis: (avant?.actif && avant.enServiceDepuis) || date, arreteLe: null };
  return { enServiceDepuis: avant?.enServiceDepuis || null, arreteLe: avant?.actif ? date : avant?.arreteLe || null };
}

/**
 * Cadence des sollicitations (section 22) : à l'heure prévue, +30 min, +1 h, puis toutes les 2 h
 * jusqu'à la fin de la fenêtre. Rang 2 (2e rappel) : alerte nominative aux responsables.
 * @returns minutes depuis minuit de chaque envoi
 */
export function cadenceRappels(config, moment = "matin") {
  const { debut, fin } = fenetre(config, moment);
  const l = [debut, debut + 30, debut + 60];
  for (let t = debut + 180; t < fin; t += 120) l.push(t);
  return l.filter((t) => t < fin);
}
export const RANG_ESCALADE = 2;

/** Date métier (AAAA-MM-JJ) et minutes depuis minuit, heure d'Abidjan (UTC+0) */
export function horloge(ms = Date.now()) {
  const d = new Date(ms);
  const date = d.toISOString().slice(0, 10);
  return { date, minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** Prochain rang de sollicitation dû (ou null), sachant les rangs déjà envoyés */
export function rangDu(config, minutesMaintenant, dejaEnvoyes = [], moment = "matin") {
  const cad = cadenceRappels(config, moment);
  let dernier = -1;
  cad.forEach((t, i) => { if (t <= minutesMaintenant) dernier = i; });
  if (dernier < 0 || dejaEnvoyes.includes(dernier)) return null;
  return dernier;
}

/** La fenêtre (matin ou soir) est-elle close ? */
export const fenetreClose = (config, minutesMaintenant, moment = "matin") => minutesMaintenant >= fenetre(config, moment).fin;

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

/** Clé d'une personne : son compte, sinon son nom (personnel sans compte, pointé par son responsable) */
export const clePersonne = (m) => (m?.uid ? `u:${m.uid}` : `n:${norm(m?.nom).replace(/[^a-z0-9]+/g, "-")}`);
/** Clé d'un site (identifiant de document) */
export const cleSite = (site) => norm(site).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
/** Identifiant du document d'une journée */
export const idJour = (date, cle) => `${date}_${cle}`.replace(/[^\w:.-]/g, "-");

/** Document de la liste unique des personnes attendues (pointage_equipes/tous) */
export const ID_PARTICIPANTS = "tous";

/** Personnes attendues au pointage, nettoyées, sans doublon. Les responsables sont dans la configuration. */
export function nettoyerEquipe(e) {
  const vus = new Set();
  const membres = (Array.isArray(e?.membres) ? e.membres : [])
    .map((m) => ({ nom: String(m?.nom || "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 80), uid: m?.uid ? String(m.uid) : null, fonction: String(m?.fonction || "").trim().slice(0, 60) }))
    .filter((m) => m.nom.length >= 3)
    .map((m) => ({ ...m, cle: clePersonne(m) }))
    .filter((m) => !vus.has(m.cle) && vus.add(m.cle));
  return { membres };
}

/**
 * Liste des personnes attendues à partir des documents `pointage_equipes` : la liste unique « tous »,
 * ou à défaut l'union des anciennes équipes par site (v62-v63).
 */
export function participantsDe(docs) {
  const tous = (docs || []).find((d) => d.id === ID_PARTICIPANTS);
  if (tous) return tous.membres || [];
  const vus = new Set();
  return (docs || []).flatMap((d) => d.membres || []).filter((m) => m?.cle && !vus.has(m.cle) && vus.add(m.cle));
}

/**
 * Chauffeurs ajoutés au personnel → Pointage (demande de David du 04/11/2026, cas de KONATE OUMAR) : la liste du pointage
 * est celle des chauffeurs et conducteurs d'engins du personnel ; tout chauffeur ajouté ensuite dans Caisse > Paramètres >
 * Personnel est attendu tout de suite, sans retoucher les Réglages (même clé que s'il y avait été ajouté à la main).
 */
export const CATEGORIES_POINTAGE = ["CONDUITE POIDS LOURDS", "CONDUITE D'ENGINS"];
/**
 * Débâcheurs (décision de David du 10/11/2026, signalement de Tongon) : attendus d'office comme les chauffeurs, avec droit
 * à la ration. Reconnus par la catégorie MANUTENTION ou par le poste (« DEBACHEUR », « Bâcheur », « aide chauffeur (bâcheur) »).
 */
export const CATEGORIES_POINTAGE_AUTRES = ["MANUTENTION"];
const POSTE_DEBACHEUR = /B[AÂ]CH/i;
/**
 * Maintenanciers de terrain (signalement de Tongon du 10/11/2026 : 11 maintenanciers absents du pointage, donc sans ration) :
 * catégorie MAINTENANCE attendue d'office (mécaniciens, pneumaticiens, graisseurs, aides…), sauf l'encadrement
 * (responsable, assistant, superviseur) et le coursier, qui ne font pas de journée sur site.
 */
export const CATEGORIES_POINTAGE_MAINTENANCE = ["MAINTENANCE"];
const POSTE_ENCADREMENT = /RESPONSABLE|ASSISTANT|SUPERVISEUR|COURSIER/i;
export const attenduDOffice = (p) => {
  const cat = String(p?.categorie || "").toUpperCase();
  const poste = String(p?.poste || "");
  return CATEGORIES_POINTAGE.includes(cat) || CATEGORIES_POINTAGE_AUTRES.includes(cat) || POSTE_DEBACHEUR.test(poste)
    || (CATEGORIES_POINTAGE_MAINTENANCE.includes(cat) && !POSTE_ENCADREMENT.test(poste));
};
/** Mêmes mots dans n'importe quel ordre (« KONATE OUMAR » = « OUMAR KONATE ») */
export const cleMotsPointage = (nom) => String(nom || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
const FONCTION_CONDUITE = /CHAUFF|CONDUC|OP[EÉ]RAT/i;
/**
 * Synchro complète (demande de David du 04/11/2026, deux KONATE OUMAR) : la liste du pointage suit la liste du personnel.
 * 1. Un nom n'apparaît qu'une fois, quel que soit l'ordre des mots : on garde la ligne reliée à un compte, sinon celle qui
 *    porte le nom exact du personnel, sinon la première.
 * 2. Un chauffeur / conducteur sans compte retiré du personnel n'est plus attendu (seulement si la liste du personnel est lue).
 * 3. Les chauffeurs et conducteurs d'engins du personnel absents de la liste sont ajoutés.
 * Les journées déjà enregistrées ne sont jamais touchées.
 */
export function avecChauffeursDuPersonnel(participants = [], personnel = []) {
  const pers = (Array.isArray(personnel) ? personnel : []).filter((p) => p?.nom);
  const exacts = new Set(pers.map((p) => clePlanning(p.nom)));
  const mots = new Set(pers.map((p) => cleMotsPointage(p.nom)));
  const rang = (m) => (m.uid ? 0 : exacts.has(clePlanning(m.nom)) ? 1 : 2);
  const garde = new Map();
  for (const m of participants) {
    if (!m?.nom) continue;
    if (pers.length && !m.uid && FONCTION_CONDUITE.test(String(m.fonction || "")) && !mots.has(cleMotsPointage(m.nom))) continue;
    const k = cleMotsPointage(m.nom);
    const avant = garde.get(k);
    if (!avant || rang(m) < rang(avant)) garde.set(k, m);
  }
  const retenus = participants.filter((m) => m?.nom && garde.get(cleMotsPointage(m.nom)) === m);
  const vus = new Set(retenus.map((m) => cleMotsPointage(m.nom)));
  const ajouts = pers
    .filter((p) => attenduDOffice(p) && !vus.has(cleMotsPointage(p.nom)) && vus.add(cleMotsPointage(p.nom)))
    .map((p) => ({ nom: String(p.nom).replace(/\s+/g, " ").trim().toUpperCase(), uid: null, fonction: String(p.poste || "").slice(0, 60), cle: clePersonne({ nom: p.nom }) }));
  return [...retenus, ...ajouts];
}

/**
 * Planning → Pointage (demande du 04/11/2026) : une personne attendue sans compte relié reçoit le compte actif portant
 * exactement son nom (un seul), sans changer sa clé : elle se pointe elle-même, voit sa journée et reçoit les rappels.
 */
export function avecComptes(participants, comptes = []) {
  const parNom = new Map();
  comptes.filter((c) => c?.uid && c.actif !== false).forEach((c) => { const k = clePlanning(c.nom); parNom.set(k, parNom.has(k) ? null : c.uid); });
  const pris = new Set(participants.map((m) => m.uid).filter(Boolean));
  return participants.map((m) => {
    if (m.uid) return m;
    const uid = parNom.get(clePlanning(m.nom));
    if (!uid || pris.has(uid)) return m;
    pris.add(uid);
    return { ...m, uid };
  });
}

/**
 * Superviseurs dans la liste du pointage (signalement du 09/11/2026 : OUATTARA IBRAHIMA, superviseur, introuvable dans
 * l'Équipe du jour) : chaque responsable du Pointage (superviseurs et coordinateurs des Réglages) qui n'est ni chauffeur de la
 * liste ni inscrit au planning y est ajouté sous la clé de son compte (`u:{uid}`, la même que « Ma journée ») ; un autre
 * responsable peut ainsi le retrouver, le pointer et confirmer sa journée. Les responsables nommés du siège (RH, finances)
 * ne sont pas ajoutés : ils ne sont pas attendus sur site.
 */
export function avecSuperviseurs(participants = [], config = {}) {
  const l = [...(participants || [])];
  const uids = new Set(l.map((m) => m.uid).filter(Boolean));
  const noms = new Set(l.map((m) => cleSansOrdre(m.nom)));
  for (const s of config?.superviseurs || []) {
    if (!s?.uid || !s.nom || uids.has(s.uid) || estResponsableNomme(s.nom) || noms.has(cleSansOrdre(s.nom))) continue;
    const nom = String(s.nom).replace(/\s+/g, " ").trim().toUpperCase();
    l.push({ cle: clePersonne({ uid: s.uid }), nom, uid: String(s.uid), fonction: s.coordinateur ? "Coordinateur" : "Superviseur" });
    uids.add(s.uid); noms.add(cleSansOrdre(nom));
  }
  return l;
}

/** La personne connectée dans la liste : par son compte ; un superviseur du Pointage peut toujours se pointer lui-même */
export function membreConnecte(participants, u, config) {
  const m = participants.find((x) => x.uid && x.uid === u.uid);
  if (m) return m;
  return (config?.superviseurUids || []).includes(u.uid) ? { cle: clePersonne({ uid: u.uid }), nom: u.nom, uid: u.uid, fonction: "Superviseur" } : null;
}

/** Lecture de tous les pointages (demande du 04/11/2026) : RH habilités et service financier, sans pointer pour autrui */
export const ROLES_LECTURE_POINTAGE = ["RAF", "CAISSE"];
export const lecteurPointage = (u, habiliteUids = []) => !!u && (ROLES_LECTURE_POINTAGE.includes(u.roleCaisse) || habiliteUids.includes(u.uid));

/**
 * Personnes attendues au pointage = inscrits du planning (processus de Mme SOULAMA, 08/11/2026 : la RH planifie, le superviseur
 * pointe), même absents de la liste ; `sites` vide = tous les sites (pilote sur tous les sites à la fois)
 */
export function attendusPilote(participants, planningDocs, sites = []) {
  const parCle = new Map((participants || []).map((m) => [clePlanning(m.nom), m]));
  // Même personne avec les mots dans un autre ordre (« KONATE OUMAR » au planning, « OUMAR KONATE » dans la liste)
  const parMots = new Map();
  for (const m of participants || []) { const k = cleSansOrdre(m.nom); parMots.set(k, parMots.has(k) ? null : m); }
  return (planningDocs || []).filter((d) => d && !d.retire && (!sites?.length || sites.includes(d.site)))
    .map((d) => parCle.get(clePlanning(d.nom)) || parMots.get(cleSansOrdre(d.nom)) || { cle: clePersonne({ nom: d.nom }), nom: d.nom, uid: null, fonction: d.poste || "" });
}

/**
 * Personnes proposées aux superviseurs pour le pointage (décision de David du 08/11/2026) : tout le personnel de la liste,
 * planifié ou non, en repos ou non, plus les inscrits du planning absents de la liste. Le planning ne bloque plus le
 * pointage ; il sert aux rappels et la ration reste liée au pointage confirmé.
 */
export function attendusTous(participants = [], planningDocs = []) {
  const l = [...(participants || [])];
  const cles = new Set(l.map((m) => clePlanning(m.nom)));
  const mots = new Set(l.map((m) => cleSansOrdre(m.nom)));
  for (const d of planningDocs || []) {
    if (!d?.nom || d.retire || cles.has(clePlanning(d.nom)) || mots.has(cleSansOrdre(d.nom))) continue;
    l.push({ cle: clePersonne({ nom: d.nom }), nom: d.nom, uid: null, fonction: d.poste || "" });
    cles.add(clePlanning(d.nom)); mots.add(cleSansOrdre(d.nom));
  }
  return l;
}

/** Dernier site déclaré par la personne (pour proposer le même le lendemain) */
export const dernierSite = (jours) => (jours || []).find((j) => j.site)?.site || "";

/**
 * Contrôle d'une déclaration (PNT-09, VEH-01 à VEH-03, NTF-07) ; `dernierCompteur` = dernière valeur
 * connue du véhicule (VEH-04). @returns liste d'erreurs (vide = recevable)
 */
export function controlerDeclaration(v, { dernierCompteur = null, assiste = false } = {}) {
  const e = [];
  const s = situationDe(v?.situation);
  if (!s) return ["Choisir la situation du jour."];
  if (!String(v.site || "").trim()) e.push("Indiquer le site où vous êtes aujourd'hui (ou « Hors site »).");
  if (s.vehicule) {
    if (!String(v.vehicule || "").trim()) e.push("Choisir le camion ou l'engin.");
    const n = Number(v.compteur);
    if (v.compteur === "" || v.compteur === null || v.compteur === undefined || !Number.isFinite(n) || n < 0) {
      e.push(v.unite === "h" ? "Saisir l'horamètre de départ." : "Saisir le kilométrage de départ.");
    } else if (dernierCompteur !== null && n < dernierCompteur) {
      e.push(`Compteur inférieur au dernier relevé de ce véhicule (${dernierCompteur} ${v.unite === "h" ? "h" : "km"}) : vérifiez, ou déclarez un incident compteur à la maintenance.`);
    }
  }
  if (s.motif && !MOTIFS_SANS_CAMION.includes(v.motif)) e.push("Indiquer ce que vous faites sans camion (travail, attente, aide…).");
  if (s.lieu && String(v.lieu || "").trim().length < 3) e.push("Indiquer le lieu ou le trajet.");
  if (s.commentaire && String(v.commentaire || "").trim().length < 4) e.push("Préciser la situation (commentaire obligatoire).");
  if (s.photo && !v.photo) e.push(s.vehicule ? "Photo du compteur obligatoire." : "Photo obligatoire.");
  if (assiste && String(v.motifAssistance || "").trim().length < 4) e.push("Indiquer pourquoi vous pointez à la place de la personne.");
  return e;
}

/** Le pointage du soir est-il attendu pour cette journée ? (situation du matin déclarée, hors malade / congé) */
export const soirAttendu = (j) => !!situationDe(j?.situation)?.soir && ["declaree", "validee", "retournee"].includes(j?.etat);
/** Fin de journée pas encore pointée */
export const soirOuvert = (j) => soirAttendu(j) && j?.soir?.etat !== "declaree";

/**
 * Service de nuit (remarque d'un superviseur du 08/11/2026 : service de 18 h à 4 h le lendemain) : la fin de journée de
 * la veille se pointe le lendemain matin, jusqu'à midi ; au-delà, elle se régularise avec les RH.
 */
export const HEURE_LIMITE_VEILLE = 12;
export const veilleDe = (date) => new Date(Date.parse(`${date}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
export const finDeVeillePossible = (ms = Date.now()) => horloge(ms).minutes < HEURE_LIMITE_VEILLE * 60;

const plaque = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const nombreSaisi = (x) => (x === "" || x === null || x === undefined ? NaN : Number(x));

/**
 * Changement de camion pendant la journée (signalement d'un superviseur du 13/11/2026 : chauffeurs partis de Fonondara
 * pour Hors site sur un camion plateau) : compteur de l'ancien camion à la remise, nouveau camion et son compteur à la
 * prise. Le compteur de fin est alors celui du nouveau camion. @returns changement nettoyé, ou null
 */
export function nettoyerChangement(c) {
  if (!c || typeof c !== "object" || !String(c.vehicule || "").trim()) return null;
  const n = (x) => (x === "" || x === null || x === undefined || !Number.isFinite(Number(x)) ? "" : Number(x));
  return { vehicule: String(c.vehicule).trim().toUpperCase().slice(0, 40), unite: c.unite === "h" ? "h" : "km", compteurRemise: n(c.compteurRemise), compteurPrise: n(c.compteurPrise) };
}

/**
 * Contrôle du pointage du soir (PNT-04, VEH-02) : compteur de fin ≥ départ (même valeur acceptée avec
 * un motif : attente, pas de déplacement), photo obligatoire. Avec un changement de camion : remise de l'ancien ≥ départ,
 * prise du nouveau ≥ son dernier relevé connu (`dernierNouveau`), fin ≥ prise. @returns liste d'erreurs
 */
export function controlerFinDeJournee(v, jour, { assiste = false, dernierNouveau = null } = {}) {
  const e = [];
  const s = situationDe(jour?.situation);
  if (!s?.soir) return ["Aucun pointage du soir pour cette situation."];
  const ch = s.vehicule ? nettoyerChangement(v.changement) : null;
  if (s.vehicule && v.changement && !ch) e.push("Choisir le nouveau camion.");
  if (ch) {
    const depart = Number(jour.details?.compteur);
    const h0 = jour.details?.unite === "h";
    const remise = nombreSaisi(ch.compteurRemise);
    const prise = nombreSaisi(ch.compteurPrise);
    const h = ch.unite === "h";
    if (plaque(ch.vehicule) === plaque(jour.details?.vehicule)) e.push("Le nouveau camion est le même que celui du matin.");
    if (!Number.isFinite(remise) || remise < 0) e.push(`Saisir ${h0 ? "l'horamètre" : "le kilométrage"} de ${jour.details?.vehicule || "l'ancien camion"} quand vous l'avez laissé.`);
    else if (Number.isFinite(depart) && remise < depart) e.push(`${jour.details?.vehicule} : le compteur à la remise ne peut pas être inférieur au départ du matin (${depart} ${h0 ? "h" : "km"}).`);
    if (!Number.isFinite(prise) || prise < 0) e.push(`Saisir ${h ? "l'horamètre" : "le kilométrage"} de ${ch.vehicule} quand vous l'avez pris.`);
    else if (dernierNouveau !== null && prise < dernierNouveau) e.push(`${ch.vehicule} : compteur à la prise inférieur au dernier relevé de ce véhicule (${dernierNouveau} ${h ? "h" : "km"}) : vérifiez, ou demandez au superviseur de corriger ce relevé.`);
    const n = Number(v.compteurFin);
    if (v.compteurFin === "" || v.compteurFin == null || !Number.isFinite(n) || n < 0) e.push(h ? "Saisir l'horamètre de fin du nouveau camion." : "Saisir le kilométrage de fin du nouveau camion.");
    else if (Number.isFinite(prise) && n < prise) e.push(`${ch.vehicule} : le compteur de fin ne peut pas être inférieur à la prise (${prise} ${h ? "h" : "km"}).`);
    else if (Number.isFinite(prise) && n === prise && remise === depart && String(v.motifEcart || "").trim().length < 4) e.push("Compteurs inchangés : indiquez pourquoi (attente, pas de déplacement…).");
  } else if (s.vehicule) {
    const depart = Number(jour.details?.compteur);
    const n = Number(v.compteurFin);
    const h = jour.details?.unite === "h";
    if (v.compteurFin === "" || v.compteurFin == null || !Number.isFinite(n) || n < 0) e.push(h ? "Saisir l'horamètre de fin." : "Saisir le kilométrage de fin.");
    else if (Number.isFinite(depart) && n < depart) e.push(`Le compteur de fin ne peut pas être inférieur au départ (${depart} ${h ? "h" : "km"}) : si vous avez changé de camion pendant la journée, cochez « J'ai changé de camion ».`);
    else if (Number.isFinite(depart) && n === depart && String(v.motifEcart || "").trim().length < 4) e.push("Compteur inchangé : indiquez pourquoi (attente, pas de déplacement…).");
  }
  if (!v.photo) e.push(s.vehicule ? "Photo du compteur obligatoire." : "Photo obligatoire.");
  if (assiste && String(v.motifAssistance || "").trim().length < 4) e.push("Indiquer pourquoi vous pointez à la place de la personne.");
  return e;
}

/** Distance (km) ou durée (h) de la journée, calculée, jamais saisie (VEH-02) */
export function ecartCompteur(j) {
  const a = Number(j?.details?.compteur);
  const b = Number(j?.soir?.compteurFin);
  const ch = j?.soir?.changement;
  if (ch) {
    // Changement de camion : distance sur l'ancien (départ → remise) + sur le nouveau (prise → fin)
    const r = nombreSaisi(ch.compteurRemise);
    const p = nombreSaisi(ch.compteurPrise);
    return [a, r, p, b].every(Number.isFinite) && r >= a && b >= p ? (r - a) + (b - p) : null;
  }
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? b - a : null;
}

/** Résumé d'une journée pour la liste de l'équipe */
export function resumeJour(j) {
  const s = situationDe(j?.situation);
  if (!s) return "";
  const d = j.details || {};
  if (s.vehicule) {
    const ecart = ecartCompteur(j);
    const ch = j.soir?.changement;
    if (ch) return `${s.court} · ${d.vehicule || ""} → ${ch.vehicule} (changement de camion)${ecart !== null ? ` · ${ecart} ${d.unite === "h" ? "h" : "km"}` : ""}`;
    return `${s.court} · ${d.vehicule || ""} · ${d.compteur ?? ""} ${d.unite === "h" ? "h" : "km"}${ecart !== null ? ` → ${j.soir.compteurFin} (${ecart} ${d.unite === "h" ? "h" : "km"})` : ""}`;
  }
  if (s.motif) return `${s.court} · ${d.motif || ""}`;
  if (s.lieu) return `${s.court} · ${d.lieu || ""}`;
  if (s.commentaire) return `${s.court} · ${d.commentaire || ""}`;
  return s.court;
}

/** Comptes de l'équipe du jour : attendus, déclarés, confirmés, manquants */
export function bilanEquipe(membres, jours) {
  const parCle = new Map((jours || []).map((j) => [j.cle, j]));
  const b = { attendus: membres.length, declares: 0, valides: 0, manquants: 0, aCorriger: 0, soirAttendus: 0, soirPointes: 0 };
  for (const m of membres) {
    const j = parCle.get(m.cle);
    if (soirAttendu(j)) { b.soirAttendus += 1; if (j.soir?.etat === "declaree") b.soirPointes += 1; }
    const etat = j?.etat || "attendu";
    if (etat === "validee") { b.valides += 1; b.declares += 1; } else if (etat === "declaree") b.declares += 1;
    else if (etat === "retournee") { b.aCorriger += 1; b.declares += 1; } else b.manquants += 1;
  }
  return b;
}
