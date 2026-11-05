// Module OPÉRATIONS — lot O1 (cahier des charges V5.0 du 16/10/2026) : droits nominatifs, affectations
// exclusives (une seule localisation active par personne et par véhicule, Hors site compris), pré-enregistrement
// des chauffeurs avant départ, départ / transit, arrivée confirmée par le site d'accueil, séjours.
// Logique pure, partagée par l'application et les Cloud Functions (functions/operations.js).

export const HORS_SITE = "Hors site";
/** Contextes opérationnels : les sites réels de la liste commune, plus le contexte HORS SITE */
export const contextesOps = (sites = []) => [...sites.filter((s) => s !== HORS_SITE), HORS_SITE];

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cleNom = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");

// ---------------------------------------------------------------- Ressources (personnes, véhicules)
/** Clé d'une personne : son nom normalisé (la liste du personnel n'a pas de matricule RH) */
export const clePersonneOps = (nom) => `P_${cleNom(nom).slice(0, 80) || "X"}`;
/** Clé d'un véhicule : sa plaque sans tirets ni espaces */
export const cleVehiculeOps = (immat) => `V_${String(immat || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 30) || "X"}`;
/** Chauffeur (pré-enregistrement obligatoire avant départ) : catégorie ou poste de conduite */
// « CONDU » : conducteurs et catégories « CONDUITE POIDS LOURDS » / « CONDUITE D'ENGINS » (opérateurs de pelle, bulldozer…)
export const estChauffeur = (p) => /CONDU|CHAUFF/i.test(`${p?.categorie || ""} ${p?.poste || ""}`);

/** Personnes : liste du personnel + comptes, sans doublon ; les homonymes (même clé) sont signalés */
export function personnesOps(personnel = [], comptes = []) {
  const vues = new Map();
  for (const p of [...personnel, ...comptes]) {
    if (!p?.nom || p.actif === false) continue;
    const cle = clePersonneOps(p.nom);
    const deja = vues.get(cle);
    if (!deja) vues.set(cle, { cle, nom: texte(p.nom, 80).toUpperCase(), poste: texte(p.poste, 80), categorie: texte(p.categorie, 60), uid: p.uid || null });
    else {
      if (!deja.poste && p.poste) deja.poste = texte(p.poste, 80);
      if (!deja.categorie && p.categorie) deja.categorie = texte(p.categorie, 60);
      if (!deja.uid && p.uid) deja.uid = p.uid;
    }
  }
  return [...vues.values()].sort((a, b) => a.nom.localeCompare(b.nom));
}

// ---------------------------------------------------------------- Droits nominatifs (RBA-001)
// Responsable des opérations et coordinateur : tous les sites et Hors site. Superviseur de site : ses sites
// (Hors site seulement avec l'habilitation spécifique). Superviseur des départs : pré-enregistrements seulement.
// La Direction consulte tout (écriture seulement si elle a aussi un de ces rôles). Attribution par la Direction.
const personnes = (l) => (Array.isArray(l) ? l : []).filter((x) => x && typeof x.uid === "string" && x.uid)
  .map((x) => ({ uid: x.uid.slice(0, 128), nom: texte(x.nom, 80) }))
  .filter((x, i, t) => t.findIndex((y) => y.uid === x.uid) === i);

export function fusionnerConfigOps(c) {
  const superviseurs = (Array.isArray(c?.superviseurs) ? c.superviseurs : [])
    .filter((x) => x && typeof x.uid === "string" && x.uid)
    .map((x) => ({ uid: x.uid.slice(0, 128), nom: texte(x.nom, 80), sites: [...new Set((x.sites || []).map((s) => texte(s, 60)).filter(Boolean))], horsSite: x.horsSite === true }))
    .filter((x, i, t) => t.findIndex((y) => y.uid === x.uid) === i);
  const cfg = {
    responsables: personnes(c?.responsables), coordinateurs: personnes(c?.coordinateurs),
    preenregistreurs: personnes(c?.preenregistreurs), superviseurs,
    // Responsables Maintenance : reçoivent les tickets (camion 9 jours, panne > 48 h) et les suivent
    maintenance: personnes(c?.maintenance),
    // Responsables HSE (profil HSE, demande du SAF du 16/10/2026) : déclarent les équipes HSE sur tous les sites
    hse: personnes(c?.hse),
    // Tarif de transport par site (FCFA par tonne), réglé par la Direction : CA estimé de l'accueil (tonnage × tarif)
    tarifs: Object.fromEntries(Object.entries(c?.tarifs && typeof c.tarifs === "object" ? c.tarifs : {})
      .map(([k, v]) => [texte(k, 60), Math.round(Number(v))]).filter(([k, v]) => k && Number.isFinite(v) && v > 0).slice(0, 100)),
    // Tarif de location par site (FCFA par journée ; une demi-journée = la moitié) : CA estimé des locations
    tarifsJour: Object.fromEntries(Object.entries(c?.tarifsJour && typeof c.tarifsJour === "object" ? c.tarifsJour : {})
      .map(([k, v]) => [texte(k, 60), Math.round(Number(v))]).filter(([k, v]) => k && Number.isFinite(v) && v > 0).slice(0, 100)),
    // Formation du 19/10/2026 (lot F2) : tarif horaire, unité de production par site, sites à convoi (Tongon), dispatcheurs
    // (suivi des convois de nuit), destinataires des alertes « tonnage non renseigné » et « BL manquant »
    tarifsHeure: Object.fromEntries(Object.entries(c?.tarifsHeure && typeof c.tarifsHeure === "object" ? c.tarifsHeure : {})
      .map(([k, v]) => [texte(k, 60), Math.round(Number(v))]).filter(([k, v]) => k && Number.isFinite(v) && v > 0).slice(0, 100)),
    unites: Object.fromEntries(Object.entries(c?.unites && typeof c.unites === "object" ? c.unites : {})
      .map(([k, v]) => [texte(k, 60), String(v)]).filter(([k, v]) => k && FACTURATIONS[v]).slice(0, 100)),
    sitesConvoi: Array.isArray(c?.sitesConvoi) ? [...new Set(c.sitesConvoi.map((s) => texte(s, 60)).filter(Boolean))] : [...SITES_CONVOI_DEFAUT],
    dispatcheurs: (Array.isArray(c?.dispatcheurs) ? c.dispatcheurs : []).filter((x) => x && typeof x.uid === "string" && x.uid)
      .map((x) => ({ uid: x.uid.slice(0, 128), nom: texte(x.nom, 80), sites: [...new Set((x.sites || []).map((s) => texte(s, 60)).filter(Boolean))] }))
      .filter((x, i, t) => t.findIndex((y) => y.uid === x.uid) === i),
    destinatairesProduction: personnes(c?.destinatairesProduction),
  };
  // Comptes qui ont accès au module (règles Firestore)
  // Coordinateurs : responsables du Pointage d'office (demande de David du 05/11/2026), lus par les règles
  cfg.coordinateurUids = cfg.coordinateurs.map((x) => x.uid);
  cfg.acteurUids = [...new Set([...cfg.responsables, ...cfg.coordinateurs, ...cfg.preenregistreurs, ...cfg.superviseurs, ...cfg.maintenance, ...cfg.hse, ...cfg.dispatcheurs, ...cfg.destinatairesProduction].map((x) => x.uid))];
  return cfg;
}

const roleCaisse = (u) => u?.roleCaisse || u?.c || "";
export const estResponsableOps = (u, cfg) => !!u?.uid && cfg.responsables.some((x) => x.uid === u.uid);
export const estCoordinateurOps = (u, cfg) => !!u?.uid && cfg.coordinateurs.some((x) => x.uid === u.uid);
export const estPreenregistreur = (u, cfg) => !!u?.uid && cfg.preenregistreurs.some((x) => x.uid === u.uid);
export const superviseurDe = (u, cfg) => cfg.superviseurs.find((x) => x.uid === u?.uid) || null;
/** Écrit partout (tous les sites et Hors site) : responsable des opérations, coordinateur */
// Décision de David (18/10/2026) : le compte support et la Direction saisissent partout, comme le responsable des opérations
export const ecritPartout = (u, cfg) => estResponsableOps(u, cfg) || estCoordinateurOps(u, cfg) || u?.support === true || roleCaisse(u) === "DG";
/** Peut saisir sur ce contexte (site ou Hors site) */
/**
 * Saisie sur un contexte. Décision de David (18/10/2026) : tout superviseur de la liste saisit sur TOUS les sites et Hors
 * site (les superviseurs changent de site) ; les sites cochés ne servent plus qu'à cibler les notifications et à proposer
 * en premier les superviseurs du site. Les actions réservées (régularisation d'une arrivée, pré-enregistrement, tickets)
 * restent à `ecritPartout`.
 */
export function peutEcrireSur(u, cfg, contexte) { // eslint-disable-line no-unused-vars
  return ecritPartout(u, cfg) || !!superviseurDe(u, cfg);
}
/** Superviseurs proposés pour un site : ceux qui ont ce site coché d'abord, puis tous les autres */
export function superviseursPour(cfg, site) {
  const du = (s) => (site === HORS_SITE ? s.horsSite : (s.sites || []).includes(site));
  return [...(cfg?.superviseurs || [])].sort((a, b) => Number(du(b)) - Number(du(a)) || String(a.nom).localeCompare(String(b.nom)));
}
export const estHseOps = (u, cfg) => !!u?.uid && (cfg.hse || []).some((x) => x.uid === u.uid);
/** Déclaration d'une équipe : saisie sur le site, ou responsable HSE pour une équipe HSE (tous les sites) */
export const peutDeclarerEquipe = (u, cfg, contexte, service) => peutEcrireSur(u, cfg, contexte) || (service === "hse" && estHseOps(u, cfg));
export const estMaintenanceOps = (u, cfg) => !!u?.uid && (cfg.maintenance || []).some((x) => x.uid === u.uid);
/** Suivi des tickets Maintenance : responsables Maintenance désignés, responsable des opérations, coordinateur */
export const peutTraiterTicket = (u, cfg) => estMaintenanceOps(u, cfg) || ecritPartout(u, cfg);
export const peutPreenregistrer = (u, cfg) => estPreenregistreur(u, cfg) || ecritPartout(u, cfg);
/** Accès au module (lecture) : acteurs, Direction, RAF, support */
// Formation du 19/10/2026 (point 3) : le service financier (RAF, comptabilité / Caisse) consulte les modules opérationnels
export const accesOps = (u, cfg) => !!u && (u.support === true || ["DG", "RAF", "CAISSE"].includes(roleCaisse(u)) || (cfg?.acteurUids || []).includes(u.uid));
export const peutParametrerOps = (u) => !!u && (u.support === true || roleCaisse(u) === "DG");
/** Sites où la personne peut saisir (pour les menus) */
export function contextesEcriture(u, cfg, sites) {
  return contextesOps(sites).filter((c) => peutEcrireSur(u, cfg, c));
}

// ---------------------------------------------------------------- Affectation exclusive (AFF-001)
/**
 * Une ressource n'a qu'une affectation active. Activer `cible` est permis si elle n'en a pas, si c'est la même,
 * ou si l'affectation active est le transit du même pré-enregistrement (arrivée). Sinon : conflit (refus 409).
 * @returns null (permis) | { origine, demande } (conflit)
 */
export function conflitAffectation(active, cible) {
  if (!active || active.statut !== "actif") return null;
  if (active.contexte === cible.contexte && !active.transit) return null;
  if (active.transit && cible.preenregistrementId && active.preenregistrementId === cible.preenregistrementId) return null;
  return { origine: active.contexte + (active.lieu ? ` (${active.lieu})` : ""), demande: cible.contexte };
}
export const messageConflit = (nom, c, quand) =>
  `AFFECTATION REFUSÉE — SALARIÉ DÉJÀ ENREGISTRÉ. ${nom} : site d'origine ${c.origine}, site demandé ${c.demande}${quand ? ` (${quand})` : ""}. Contactez RH / Coordination pour demander un transfert.`;

/** Hors site : lieu réel et mission obligatoires (HRS-001) */
export function controlerHorsSite(cible) {
  if (cible.contexte !== HORS_SITE) return null;
  if (texte(cible.lieu).length < 2) return "Hors site : indiquer le lieu réel ou l'itinéraire.";
  if (texte(cible.mission).length < 3) return "Hors site : indiquer la mission ou l'activité.";
  return null;
}

// ---------------------------------------------------------------- Pré-enregistrement des chauffeurs (PRE-001)
export const ETATS_PRE = { prevu: "Prévu", parti: "Parti / en transit", arrive: "Arrivé", annule: "Annulé" };
const estDateHeure = (s) => !Number.isNaN(Date.parse(String(s || "")));

export function controlerPreenregistrement(p, { contextes, personnes: liste }) {
  const personne = liste.find((x) => x.cle === p.cle);
  if (!personne) return "Choisir le chauffeur dans la liste.";
  if (!contextes.includes(p.destination) || p.destination === HORS_SITE) return "Choisir le site de destination.";
  if (p.origine && !contextes.includes(p.origine)) return "Provenance inconnue.";
  if (p.origine && p.origine === p.destination) return "La destination doit être différente de la provenance.";
  if (!estDateHeure(p.departPrevu)) return "Date de départ prévue obligatoire.";
  if (p.arriveePrevue && Date.parse(p.arriveePrevue) < Date.parse(p.departPrevu)) return "L'arrivée prévue ne peut pas précéder le départ.";
  return null;
}
/** Un chauffeur n'a qu'un pré-enregistrement ouvert (prévu ou parti) à la fois */
export const preOuvert = (liste, cle, sauf = null) => (liste || []).find((x) => x.cle === cle && ["prevu", "parti"].includes(x.etat) && x.id !== sauf) || null;

/** Arrivée : heure réelle, pas dans le futur, pas avant le départ */
export function controlerHeureReelle(at, { apres = null, maintenant = Date.now() } = {}) {
  if (!estDateHeure(at)) return "Date et heure réelles obligatoires.";
  const t = Date.parse(at);
  if (t > maintenant + 5 * 60000) return "La date et l'heure ne peuvent pas être dans le futur.";
  if (apres && t < Date.parse(apres)) return "L'arrivée ne peut pas précéder le départ.";
  return null;
}

// ---------------------------------------------------------------- Séjours (SEJ-001, alertes au lot O3)
/** Jours de présence d'un séjour continu, jour d'arrivée compris (dates locales Abidjan = UTC) */
export function joursDeSejour(arriveeAt, maintenant = Date.now()) {
  if (arriveeAt == null || arriveeAt === "" || Number.isNaN(new Date(arriveeAt).getTime())) return null;
  const j = (t) => Math.floor(new Date(t).getTime() / 86400000);
  return j(maintenant) - j(arriveeAt) + 1;
}
export const niveauSejour = (jours) => (jours == null ? "a_documenter" : jours >= 31 ? "rouge" : jours >= 21 ? "orange" : "ok");

// =============================================================================================== Lot O2
// ---------------------------------------------------------------- Convois (CNV-001 à CNV-003)
export const STATUTS_CONVOI = { prevu: "Prévu", en_route: "En route", arrive: "Arrivé", annule: "Annulé" };
const slugSite = (s) => cleNom(s).replace(/_/g, "").slice(0, 12) || "SITE";
/** Identifiant lisible et immuable : CV-AAAAMMJJ-SITE-NN (numéro propre au site et à la journée) */
export const idConvoi = (contexte, date, n) => `CV-${String(date).replace(/-/g, "")}-${slugSite(contexte)}-${String(n).padStart(2, "0")}`;
/** Journée de production « Camion journalier » d'un site sans convoi : JR-AAAAMMJJ-SITE-NN */
export const idJournee = (contexte, date, n) => `JR-${String(date).replace(/-/g, "")}-${slugSite(contexte)}-${String(n).padStart(2, "0")}`;

/**
 * Formation du 19/10/2026 (point 5) : le module convoi ne s'applique qu'aux sites listés (Tongon) ; les autres sites
 * fonctionnent à la journée (« Camion journalier » : une ligne par camion en production, même BL et même facturation).
 */
export const SITES_CONVOI_DEFAUT = ["Tongon"];
export const estSiteConvoi = (cfg, site) => (cfg?.sitesConvoi || SITES_CONVOI_DEFAUT).includes(site);
/** Dispatcheurs (Tongon : Guide Justin MPAYOULOU, Ange Kouassi Pascal) : suivent les convois de nuit de leurs sites */
export const estDispatcheur = (u, cfg, site) => !!u?.uid && (cfg?.dispatcheurs || []).some((x) => x.uid === u.uid && (!site || x.sites.includes(site)));
/** Saisie des convois et des états des camions : droits du site, ou dispatcheur du site */
export const peutConvoyer = (u, cfg, site) => peutEcrireSur(u, cfg, site) || estDispatcheur(u, cfg, site);
/** Unité de production par défaut d'un site (tonnage par défaut) */
export const uniteDuSite = (cfg, site) => cfg?.unites?.[site] || "tonnage";

/**
 * Mode de facturation d'un véhicule du convoi (demande du 18/10/2026) : au tonnage transporté, ou en location à la
 * journée ou à la demi-journée (durée = nombre de journées ou de demi-journées).
 */
export const FACTURATIONS = { tonnage: "Au tonnage", jour: "Location à la journée", demi_journee: "Location à la demi-journée", heure: "Location à l'heure" };
/** Heures travaillées d'une ligne facturée à l'heure */
export const heuresLocation = (l) => (l?.facturation === "heure" ? Number(l.duree) || 0 : 0);
/** Jours de location d'une ligne (une demi-journée = 0,5 jour) */
export const joursLocation = (l) => (l?.facturation === "jour" ? Number(l.duree) || 0 : l?.facturation === "demi_journee" ? (Number(l.duree) || 0) / 2 : 0);
/** Libellé court de la facturation d'une ligne : « 32 t », « 2 j », « 3 demi-j. » */
export function libelleFacturation(l) {
  if (l?.facturation === "jour") return l.duree != null ? `${l.duree} j location` : "location (jours à saisir)";
  if (l?.facturation === "demi_journee") return l.duree != null ? `${l.duree} demi-j. location` : "location (demi-journées à saisir)";
  if (l?.facturation === "heure") return l.duree != null ? `${l.duree} h` : "heures à saisir";
  return l?.tonnage != null ? `${l.tonnage} t` : "";
}
/** Photo du BL : seulement une image envoyée dans photos/bl/ */
const photoBL = (p) => (p && typeof p.path === "string" && p.path.startsWith("photos/bl/") && String(p.url || "").startsWith("https://firebasestorage.googleapis.com/")
  ? { path: p.path.slice(0, 200), url: String(p.url).slice(0, 600), at: Number(p.at) || null } : null);

/** Ligne « véhicule du convoi » nettoyée */
export function nettoyerLigneConvoi(l) {
  const nombre = (v) => (v === "" || v == null || !Number.isFinite(Number(String(v).replace(",", "."))) ? null : Number(String(v).replace(",", ".")));
  const facturation = FACTURATIONS[l?.facturation] ? l.facturation : "tonnage";
  return {
    facturation, duree: facturation === "tonnage" ? null : nombre(l?.duree), blPhoto: photoBL(l?.blPhoto),
    immat: texte(l?.immat, 30).toUpperCase(), cleVehicule: cleVehiculeOps(l?.immat),
    chauffeur: texte(l?.chauffeur, 90), chauffeurNom: texte(l?.chauffeurNom, 80),
    suppleant: texte(l?.suppleant, 90), suppleantNom: texte(l?.suppleantNom, 80), motifSuppleant: texte(l?.motifSuppleant, 200),
    kmDepart: nombre(l?.kmDepart), kmArrivee: nombre(l?.kmArrivee), tonnage: facturation === "tonnage" ? nombre(l?.tonnage) : null,
    bl: texte(l?.bl, 120), etatDepart: texte(l?.etatDepart, 120), controleHse: texte(l?.controleHse, 120), observations: texte(l?.observations, 300),
  };
}

/** Convoi saisi : contexte, date, mission, trajet, au moins un véhicule ; pas deux fois le même camion ni le même chauffeur */
export function controlerConvoi(c, { contextes }) {
  if (!contextes.includes(c.contexte)) return "Choisir le site (ou Hors site).";
  if (c.contexte === HORS_SITE && texte(c.lieu).length < 2) return "Hors site : indiquer le lieu réel ou l'itinéraire.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(c.date || ""))) return "Date du convoi obligatoire.";
  if (texte(c.mission).length < 3) return "Indiquer l'objet / la mission du convoi.";
  if (texte(c.destination).length < 2) return "Indiquer la destination.";
  const lignes = c.vehicules || [];
  if (!lignes.length) return "Ajouter au moins un véhicule.";
  for (const [i, l] of lignes.entries()) {
    if (!l.immat) return `Véhicule ${i + 1} : immatriculation obligatoire.`;
    if (!l.chauffeur) return `Véhicule ${i + 1} : chauffeur obligatoire.`;
    if (l.suppleant && texte(l.motifSuppleant).length < 3) return `Véhicule ${i + 1} : motif du remplacement obligatoire.`;
    if (l.duree != null && !(l.duree > 0)) return `Véhicule ${i + 1} : durée de location supérieure à 0.`;
  }
  const camions = lignes.map((l) => l.cleVehicule);
  if (new Set(camions).size !== camions.length) return "Le même camion figure deux fois dans le convoi.";
  const chauffeurs = lignes.map((l) => l.suppleant || l.chauffeur);
  if (new Set(chauffeurs).size !== chauffeurs.length) return "Le même chauffeur est sur deux véhicules du convoi.";
  return null;
}
/** Conducteur effectif d'une ligne (le suppléant s'il remplace le titulaire) */
export const conducteurDe = (l) => (l.suppleant ? { cle: l.suppleant, nom: l.suppleantNom } : { cle: l.chauffeur, nom: l.chauffeurNom });

/** Arrivée : après le départ, compteur d'arrivée ≥ départ (sauf motif de correction) */
export function controlerArriveeConvoi(convoi, { at, vehicules = [], motifCompteur = "" }) {
  if (!estDateHeure(at)) return "Date et heure d'arrivée obligatoires.";
  if (Date.parse(at) < convoi.departAt) return "L'arrivée ne peut pas précéder le départ.";
  for (const l of vehicules) {
    if (l.kmArrivee != null && l.kmDepart != null && l.kmArrivee < l.kmDepart && texte(motifCompteur).length < 4) {
      return `${l.immat} : kilométrage d'arrivée inférieur au départ (indiquer le motif : changement de compteur…).`;
    }
  }
  return null;
}
/** Durée d'un convoi (minutes), calculée à partir des deux horodatages complets : 23:20 → 01:10 = 110 min */
export const dureeConvoi = (departAt, arriveeAt) => (departAt && arriveeAt ? Math.round((arriveeAt - departAt) / 60000) : null);
export const formatDuree = (min) => (min == null ? "—" : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`);

/** Chevauchement d'intervalles [début, fin) ; fin absente = toujours en cours */
export const chevauche = (a1, a2, b1, b2) => a1 < (b2 ?? Infinity) && b1 < (a2 ?? Infinity);

// ---------------------------------------------------------------- États des camions (CAM-002)
export const ETATS_CAMION = {
  service: "En service", maintenance: "Maintenance quotidienne", lavage: "Lavage", panne: "Panne", arret: "Arrêt complet / repos",
};
/** États qui rendent le camion indisponible pendant leur créneau (départ interdit) */
export const ETATS_INDISPONIBLES = ["maintenance", "lavage", "panne", "arret"];

export function controlerEtatCamion(e, { contextes }) {
  if (!ETATS_CAMION[e.etat]) return "Choisir l'état du camion.";
  if (!e.immat) return "Choisir le camion.";
  if (!contextes.includes(e.contexte)) return "Choisir le site (ou Hors site).";
  if (!estDateHeure(e.debut)) return "Date et heure de début obligatoires.";
  if (e.fin && Date.parse(e.fin) <= Date.parse(e.debut)) return "La fin doit être après le début.";
  if (e.etat === "panne" && texte(e.motif).length < 4) return "Panne : décrire la défaillance constatée.";
  if (e.etat === "arret" && !e.fin) return "Arrêt complet : indiquer la fin (journée entière).";
  return null;
}
/** Créneaux incompatibles d'un même camion : deux états d'indisponibilité ne se chevauchent pas */
export function conflitEtat(e, existants) {
  if (!ETATS_INDISPONIBLES.includes(e.etat)) return null;
  const d = Date.parse(e.debut); const f = e.fin ? Date.parse(e.fin) : null;
  return existants.find((x) => x.id !== e.id && ETATS_INDISPONIBLES.includes(x.etat) && chevauche(d, f, x.debut, x.fin)) || null;
}
/** Indisponibilité en cours à l'instant `t` (créneau déclaré qui le contient) */
export const indisponibiliteA = (etats, t) => etats.find((x) => ETATS_INDISPONIBLES.includes(x.etat) && x.debut <= t && (x.fin == null || t < x.fin)) || null;

// ---------------------------------------------------------------- Équipes Maintenance et HSE (EQP-001, EQP-002)
export const SERVICES_EQUIPE = { maintenance: "Maintenance", hse: "HSE" };
export const PRESENCES = { present: "Présent", repos: "Repos", malade: "Malade", mission: "En mission", absent: "Absent" };
export const ACTIVITES_EQUIPE = {
  maintenance: ["Inspection", "Dépannage", "Entretien préventif", "Panne"],
  hse: ["EPI", "Pneus", "Chargement", "Départ", "Anomalies", "Habilitations"],
};
const heureValide = (s) => /^\d{2}:\d{2}$/.test(String(s || ""));

export function controlerEquipe(eq, { contextes, affectes }) {
  if (!SERVICES_EQUIPE[eq.service]) return "Choisir le service : Maintenance ou HSE.";
  if (!contextes.includes(eq.contexte) || eq.contexte === HORS_SITE) return "Choisir le site.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(eq.date || ""))) return "Date obligatoire.";
  if (!eq.membres?.length) return "Ajouter au moins un membre.";
  const vus = new Set();
  for (const m of eq.membres) {
    if (!PRESENCES[m.presence]) return `${m.nom || "Membre"} : choisir la présence.`;
    if (m.presence === "present" && (!heureValide(m.debut) || !heureValide(m.fin))) return `${m.nom} : heures de début et de fin obligatoires.`;
    if (vus.has(m.cle)) return `${m.nom} figure deux fois dans l'équipe.`;
    vus.add(m.cle);
    // AFF-001 : un membre vient du personnel affecté au site (pas d'un autre site)
    if (!affectes.includes(m.cle)) return `${m.nom} n'est pas affecté(e) à ${eq.contexte} : enregistrer d'abord son arrivée (ou son transfert).`;
  }
  return null;
}
/** Créneau d'un membre présent (ms) ; une fin avant le début passe au lendemain (rotation de nuit) */
export function creneauMembre(date, m) {
  const d = Date.parse(`${date}T${m.debut}:00Z`); let f = Date.parse(`${date}T${m.fin}:00Z`);
  if (f <= d) f += 86400000;
  return [d, f];
}
/**
 * Couverture d'un départ (EQP-002) : pour chaque service, une équipe déclarée du site dont un membre présent couvre
 * l'heure de départ (équipe du jour, ou de la veille pour une rotation de nuit). Hors site : non exigé.
 * @returns services manquants ([] = couvert)
 */
export function servicesManquants(equipes, contexte, departAt) {
  if (contexte === HORS_SITE) return [];
  const jour = new Date(departAt).toISOString().slice(0, 10);
  const veille = new Date(departAt - 86400000).toISOString().slice(0, 10);
  const couvre = (eq) => (eq.membres || []).some((m) => {
    if (m.presence !== "present") return false;
    const [d, f] = creneauMembre(eq.date, m);
    return d <= departAt && departAt < f;
  });
  return Object.keys(SERVICES_EQUIPE).filter((service) => !equipes.some((eq) => eq.contexte === contexte && eq.service === service
    && [jour, veille].includes(eq.date) && couvre(eq)));
}

// =============================================================================================== Lot O3
const JOUR_MS = 86400000;
/** Date locale AAAA-MM-JJ (Abidjan = UTC) */
export const jourLocal = (t) => new Date(t).toISOString().slice(0, 10);
const debutJour = (d) => Date.parse(`${d}T00:00:00Z`);

// ---------------------------------------------------------------- Rapports journaliers et attestation (LCT-001)
export const STATUTS_RAPPORT = { soumis: "Soumis — à lire", lu: "Lu (attesté)", non_soumis: "Non soumis" };

/** JSON stable (clés triées) : base de l'empreinte du contenu d'une version */
export function jsonStable(o) {
  if (Array.isArray(o)) return `[${o.map(jsonStable).join(",")}]`;
  if (o && typeof o === "object") return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${jsonStable(o[k])}`).join(",")}}`;
  return JSON.stringify(o ?? null);
}

/**
 * Contenu d'un rapport (photographie au moment de la soumission) : convois du jour, personnel présent, véhicules,
 * équipes Maintenance / HSE, créneaux des camions, alertes du site, observations ; ou « AUCUNE ACTIVITÉ / NÉANT ».
 */
export function contenuRapport({ contexte, date, convois = [], affectations = [], equipes = [], etats = [], alertes = [], observations = "", neant = false, motifNeant = "" }) {
  const finJour = debutJour(date) + JOUR_MS;
  if (neant) return { contexte, date, neant: true, motifNeant: texte(motifNeant, 300), observations: texte(observations, 1000) };
  return {
    contexte, date, neant: false, observations: texte(observations, 1000),
    convois: convois.filter((c) => c.contexte === contexte && c.date === date).map((c) => ({
      id: c.id, statut: c.statut, mission: c.mission, destination: c.destination, departAt: c.departAt || null, arriveeAt: c.arriveeAt || null,
      vehicules: (c.vehicules || []).map((l) => ({ immat: l.immat, conducteur: (l.suppleant ? l.suppleantNom : l.chauffeurNom) || "", bl: l.bl || "", tonnage: l.tonnage ?? null })),
    })),
    personnel: affectations.filter((a) => a.type === "personne" && a.contexte === contexte && !a.transit && a.depuis < finJour)
      .map((a) => ({ nom: a.nom, poste: a.poste || "", depuis: a.depuis })).sort((x, y) => x.nom.localeCompare(y.nom)),
    vehicules: affectations.filter((a) => a.type === "vehicule" && a.contexte === contexte && a.depuis < finJour).map((a) => a.nom).sort(),
    equipes: equipes.filter((e) => e.contexte === contexte && e.date === date).map((e) => ({
      service: e.service, rotation: e.rotation || "", chef: e.chefNom || "", membres: (e.membres || []).map((m) => `${m.nom} (${m.presence}${m.presence === "present" ? ` ${m.debut}-${m.fin}` : ""})`),
    })),
    camions: etats.filter((e) => e.contexte === contexte && e.debut < finJour && (e.fin == null || e.fin > debutJour(date)))
      .map((e) => ({ immat: e.immat, etat: e.etat, debut: e.debut, fin: e.fin ?? null, motif: e.motif || "" })),
    alertes: alertes.filter((a) => a.contexte === contexte && a.statut === "active").map((a) => ({ regle: a.regle, niveau: a.niveau, titre: a.titre })),
  };
}

/** État de lecture d'un rapport : lu seulement si l'attestation vise la version ET l'empreinte actuelles */
export function etatLecture(rapport, attestations = []) {
  if (!rapport) return "non_soumis";
  const ok = attestations.some((a) => a.rapport === rapport.id && a.version === rapport.version && a.hash === rapport.hash);
  if (ok) return "lu";
  return attestations.some((a) => a.rapport === rapport.id) ? "a_relire" : "a_lire";
}
export const LIBELLES_LECTURE = { lu: "Lu", a_lire: "À lire", a_relire: "Nouvelle version à relire", non_soumis: "Non soumis" };

/** Contextes actifs un jour donné (personnel ou véhicule affecté, ou convoi) : un rapport y est attendu */
export function contextesActifs(date, { affectations = [], convois = [] }) {
  const finJour = debutJour(date) + JOUR_MS;
  const s = new Set();
  affectations.filter((a) => a.statut === "actif" && !a.transit && a.depuis < finJour).forEach((a) => s.add(a.contexte));
  convois.filter((c) => c.date === date && c.statut !== "annule").forEach((c) => s.add(c.contexte));
  return [...s].sort();
}

// ---------------------------------------------------------------- Camion : jours consécutifs en service (CAM-001)
/**
 * Statut d'un camion pour une journée : « service » si un convoi réellement parti couvre la journée ou si un
 * créneau « en service » est déclaré ; « arret » si la journée entière est couverte par des créneaux sans
 * exploitation (arrêt, lavage, maintenance, panne) ; sinon « inconnu » (ni preuve d'arrêt ni de continuité).
 */
export function statutJourCamion(date, { convois = [], etats = [], maintenant = Date.now() }) {
  const d = debutJour(date); const f = d + JOUR_MS;
  const enService = convois.some((c) => c.departAt && ["en_route", "arrive"].includes(c.statut) && chevauche(d, f, c.departAt, c.arriveeAt ?? maintenant))
    || etats.some((e) => e.etat === "service" && chevauche(d, f, e.debut, e.fin ?? maintenant));
  if (enService) return "service";
  // Journée entière couverte par des créneaux sans exploitation
  const creneaux = etats.filter((e) => ETATS_INDISPONIBLES.includes(e.etat)).map((e) => [Math.max(e.debut, d), Math.min(e.fin ?? maintenant, f)])
    .filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let couvert = d;
  for (const [a, b] of creneaux) { if (a > couvert) break; couvert = Math.max(couvert, b); }
  return couvert >= f ? "arret" : "inconnu";
}
/** Série de jours consécutifs en service se terminant `date` (incluse) ; un jour d'arrêt ou inconnu l'interrompt */
export function serieService(date, donnees, max = 60) {
  let n = 0; let premier = null;
  for (let i = 0; i < max; i++) {
    const jour = jourLocal(debutJour(date) - i * JOUR_MS);
    if (statutJourCamion(jour, donnees) !== "service") break;
    n++; premier = jour;
  }
  return { jours: n, debut: premier };
}
export const SEUIL_CAMION = 9;

// ---------------------------------------------------------------- Panne > 48 h (PAN-001)
export const SEUIL_PANNE_MS = 48 * 3600000;
/** Strictement plus de 48 h : 48 h 00 exactement ne déclenche pas */
export const panneDepasse = (debut, maintenant = Date.now()) => maintenant - debut > SEUIL_PANNE_MS;

// ---------------------------------------------------------------- Alertes (ALT-001)
export const REGLES = {
  "AFF-001": "Double affectation", "SEJ-001": "Séjour prolongé", "CAM-001": "Camion 9 jours sans arrêt", "PAN-001": "Panne > 48 h",
};
/** Clé d'idempotence : une alerte par règle, épisode et niveau (une escalade orange → rouge est un nouvel événement) */
export const cleAlerte = (regle, episode, niveau) => `${regle}_${String(episode).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120)}_${niveau}`;
export const STATUTS_TICKET = { a_traiter: "À traiter", pris_en_charge: "Pris en charge", attente_justificatif: "En attente justificatif", cloture: "Clôturé" };

// =============================================================================================== Lot O4
// ---------------------------------------------------------------- Lien avec le Pointage (§5.2, §7.3)
/**
 * Site proposé au pointage du matin d'après l'affectation Opérations, et écart entre le site déclaré et l'affectation :
 * { siteAffecte, transit, ecart } ; sans affectation active : null (rien à comparer).
 */
export function rapprochementPointage(affectation, siteDeclare) {
  if (!affectation || affectation.statut !== "actif") return null;
  if (affectation.transit) return { siteAffecte: HORS_SITE, transit: true, ecart: !!siteDeclare && siteDeclare !== HORS_SITE };
  return { siteAffecte: affectation.contexte, transit: false, ecart: !!siteDeclare && siteDeclare !== affectation.contexte };
}

// ---------------------------------------------------------------- Tableau de bord (§13.1)
const dansPeriode = (date, du, au) => !!date && date >= du && date <= au;
const finDe = (au) => debutJour(au) + JOUR_MS;
/**
 * Indicateurs d'une période [du, au] (dates AAAA-MM-JJ), pour un site ou tous (contexte vide).
 * Les données de production (distance, tonnage, BL) ne viennent que des lignes des convois réellement partis :
 * chaque voyage n'est compté qu'une fois.
 */
export function indicateursOps({ du, au, contexte = "", convois = [], etats = [], alertes = [], tentatives = [], rapports = [], attestations = [],
  preenregistrements = [], affectations = [], equipes = [], maintenant = Date.now() }) {
  const duSite = (c) => !contexte || c === contexte;
  const cv = convois.filter((c) => dansPeriode(c.date, du, au) && duSite(c.contexte));
  const partis = cv.filter((c) => ["en_route", "arrive"].includes(c.statut));
  const lignes = partis.flatMap((c) => (c.vehicules || []).map((l) => ({ ...l, convoi: c.id })));
  const bls = new Set(lignes.map((l) => String(l.bl || "").trim()).filter(Boolean));
  const debutP = debutJour(du); const finP = Math.min(finDe(au), maintenant);
  // Heures par état des camions dans la période (créneaux coupés aux bornes)
  const heures = {};
  for (const e of etats.filter((x) => duSite(x.contexte))) {
    const d = Math.max(e.debut, debutP); const f = Math.min(e.fin ?? maintenant, finP);
    if (f > d) heures[e.etat] = (heures[e.etat] || 0) + (f - d) / 3600000;
  }
  const actives = affectations.filter((a) => a.statut === "actif" && duSite(a.contexte));
  const sejours = actives.filter((a) => a.type === "personne" && !a.transit && a.contexte !== HORS_SITE).map((a) => niveauSejour(joursDeSejour(a.depuis, maintenant)));
  const alertesP = alertes.filter((a) => duSite(a.contexte) && a.at >= debutP && a.at < finDe(au));
  const rapportsP = rapports.filter((r) => dansPeriode(r.date, du, au) && duSite(r.contexte));
  const lectures = { lu: 0, a_lire: 0, a_relire: 0 };
  rapportsP.forEach((r) => { lectures[etatLecture(r, attestations)]++; });
  // Non soumis : pour chaque jour de la période, les sites où un convoi a eu lieu (passé) ou du personnel est affecté (aujourd'hui)
  let nonSoumis = 0;
  for (let t = debutP; t < finP; t += JOUR_MS) {
    const j = jourLocal(t);
    const actifs = contextesActifs(j, { affectations: j === jourLocal(maintenant) ? affectations : [], convois }).filter(duSite);
    nonSoumis += actifs.filter((c) => !rapports.some((r) => r.contexte === c && r.date === j)).length;
  }
  const pre = preenregistrements.filter((p) => dansPeriode(String(p.departPrevu || "").slice(0, 10), du, au) && (!contexte || p.destination === contexte));
  const eqP = equipes.filter((e) => dansPeriode(e.date, du, au) && duSite(e.contexte));
  return {
    convois: { total: cv.length, prevu: cv.filter((c) => c.statut === "prevu").length, en_route: cv.filter((c) => c.statut === "en_route").length,
      arrive: cv.filter((c) => c.statut === "arrive").length, annule: cv.filter((c) => c.statut === "annule").length,
      aCompleter: cv.filter((c) => c.statut === "prevu" && c.aCompleter?.length).length },
    camionsActifs: new Set(lignes.map((l) => l.cleVehicule || l.immat)).size,
    production: { voyages: lignes.length, distance: lignes.reduce((s, l) => s + (l.distance > 0 ? l.distance : 0), 0),
      tonnage: Math.round(lignes.reduce((s, l) => s + (Number(l.tonnage) || 0), 0) * 10) / 10, bl: bls.size },
    sejours: { orange: sejours.filter((n) => n === "orange").length, rouge: sejours.filter((n) => n === "rouge").length },
    affectationsRefusees: tentatives.filter((t) => t.at >= debutP && t.at < finDe(au) && (!contexte || t.demande === contexte || String(t.origine).startsWith(contexte))).length,
    camions9j: alertesP.filter((a) => a.regle === "CAM-001").length,
    pannes48: alertes.filter((a) => a.regle === "PAN-001" && a.statut === "active" && duSite(a.contexte)).length,
    couverture: { maintenance: eqP.filter((e) => e.service === "maintenance").length, hse: eqP.filter((e) => e.service === "hse").length },
    lectures: { ...lectures, nonSoumis },
    preenregistrements: { prevu: pre.filter((p) => p.etat === "prevu").length, parti: pre.filter((p) => p.etat === "parti").length,
      arrive: pre.filter((p) => p.etat === "arrive").length, annule: pre.filter((p) => p.etat === "annule").length },
    heuresEtats: Object.fromEntries(Object.entries(heures).map(([k, v]) => [k, Math.round(v * 10) / 10])),
    horsSite: { personnes: actives.filter((a) => a.type === "personne" && a.contexte === HORS_SITE && !a.transit).length,
      transit: actives.filter((a) => a.transit).length, vehicules: actives.filter((a) => a.type === "vehicule" && a.contexte === HORS_SITE).length,
      convois: cv.filter((c) => c.contexte === HORS_SITE).length },
  };
}

// ---------------------------------------------------------------- Formation du 19/10/2026 : alertes de production (point 10)
/** Production attendue d'une ligne (tonnage, ou jours / heures de location) */
export const productionRenseignee = (l) => (l?.facturation && l.facturation !== "tonnage" ? l.duree != null && l.duree !== "" : l?.tonnage != null && l.tonnage !== "");
/**
 * Lignes d'opérations réalisées (convois partis ou arrivés, journées de production) dont la production n'est pas saisie
 * `jours` jours après l'opération (TON-001, 3 jours) ou dont le BL manque (BL-001, tous les 7 jours : `rang` = nombre de
 * périodes de 7 jours écoulées, une alerte par rang).
 */
export function lignesARelancer(convois = [], aujourdhui, { sorte = "tonnage", jours = 3 } = {}) {
  const j = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86400000);
  const res = [];
  for (const c of convois) {
    if (!["en_route", "arrive"].includes(c.statut) || !c.date) continue;
    const ecart = j(aujourdhui) - j(c.date);
    if (ecart < jours) continue;
    for (const l of c.vehicules || []) {
      const manque = sorte === "tonnage" ? !productionRenseignee(l) : !String(l.bl || "").trim();
      if (manque) res.push({ convoi: c.id, contexte: c.contexte, date: c.date, immat: l.immat, cle: l.cleVehicule || cleVehiculeOps(l.immat), jours: ecart, rang: Math.floor(ecart / jours) });
    }
  }
  return res;
}
/** Retard d'arrivée (point 10) : jours entre la date d'arrivée prévue et l'arrivée réelle (0 si à l'heure ou sans date prévue) */
export function joursDeRetard(arriveePrevue, arriveeAt) {
  if (!arriveePrevue || !arriveeAt) return 0;
  const j = (t) => Math.floor(new Date(t).getTime() / 86400000);
  const prevue = /^\d{4}-\d{2}-\d{2}$/.test(String(arriveePrevue)) ? Date.parse(`${arriveePrevue}T00:00:00Z`) : Date.parse(arriveePrevue);
  if (!Number.isFinite(prevue)) return 0;
  return Math.max(0, j(arriveeAt) - j(prevue));
}
/** Destinataires des alertes de production par défaut (réponse de David du 21/10/2026) : Mme TANO et Mme KONE */
export const NOMS_DESTINATAIRES_PRODUCTION = ["TANO AXELLE MARIE-ANDREE", "KONE TILOKENI"];

// ---------------------------------------------------------------- Formation du 19/10/2026, point 8 : parc déclaré par les Opérations
/**
 * Tout véhicule (camion ou engin) se déclare par son affectation à un site, y compris ceux qui ne sont pas dans le
 * registre (engins oubliés) et ceux des sous-traitants, affichés entre parenthèses. La Maintenance compte le parc d'un
 * site à partir de ces affectations.
 */
export const NATURES_VEHICULE = { camion: "Camion", engin: "Engin / machine" };
export function infosVehicule(v = {}) {
  const t = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  return {
    nature: NATURES_VEHICULE[v.nature] ? v.nature : "camion",
    sousTraitant: v.sousTraitant === true || (typeof v.sousTraitant === "string" && t(v.sousTraitant, 80)) ? (t(v.nomSousTraitant ?? v.sousTraitant, 80) || "Sous-traitant") : null,
    modele: t(v.modele, 80),
  };
}
/** « 1791LR01 (sous-traitant : KONE TRANSPORT) » */
export const libelleVehicule = (a) => `${a?.nom || a?.immat || ""}${a?.sousTraitant ? (a.sousTraitant === "Sous-traitant" ? " (sous-traitant)" : ` (sous-traitant : ${a.sousTraitant})`) : ""}`;

/**
 * Camions des sous-traitants (demande des Opérations du 21/10/2026) : immatriculation précédée de « ST » pour ne pas
 * les confondre avec les camions LS (ex. « ST 215 LC 01 », « ST 52460 WWCI »).
 */
export function immatSousTraitant(immat) {
  const x = String(immat || "").toUpperCase().replace(/\s+/g, " ").trim();
  if (!x) return "";
  return /^ST[\s-]/.test(x) || /^ST\d/.test(x) ? x.replace(/^ST[\s-]*/, "ST ") : `ST ${x}`;
}
