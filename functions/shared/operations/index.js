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
export const estChauffeur = (p) => /CONDUC|CHAUFF/i.test(`${p?.categorie || ""} ${p?.poste || ""}`);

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
  };
  // Comptes qui ont accès au module (règles Firestore)
  cfg.acteurUids = [...new Set([...cfg.responsables, ...cfg.coordinateurs, ...cfg.preenregistreurs, ...cfg.superviseurs].map((x) => x.uid))];
  return cfg;
}

const roleCaisse = (u) => u?.roleCaisse || u?.c || "";
export const estResponsableOps = (u, cfg) => !!u?.uid && cfg.responsables.some((x) => x.uid === u.uid);
export const estCoordinateurOps = (u, cfg) => !!u?.uid && cfg.coordinateurs.some((x) => x.uid === u.uid);
export const estPreenregistreur = (u, cfg) => !!u?.uid && cfg.preenregistreurs.some((x) => x.uid === u.uid);
export const superviseurDe = (u, cfg) => cfg.superviseurs.find((x) => x.uid === u?.uid) || null;
/** Écrit partout (tous les sites et Hors site) : responsable des opérations, coordinateur */
export const ecritPartout = (u, cfg) => estResponsableOps(u, cfg) || estCoordinateurOps(u, cfg);
/** Peut saisir sur ce contexte (site ou Hors site) */
export function peutEcrireSur(u, cfg, contexte) {
  if (ecritPartout(u, cfg)) return true;
  const s = superviseurDe(u, cfg);
  if (!s) return false;
  return contexte === HORS_SITE ? s.horsSite : s.sites.includes(contexte);
}
export const peutPreenregistrer = (u, cfg) => estPreenregistreur(u, cfg) || ecritPartout(u, cfg);
/** Accès au module (lecture) : acteurs, Direction, RAF, support */
export const accesOps = (u, cfg) => !!u && (u.support === true || ["DG", "RAF"].includes(roleCaisse(u)) || (cfg?.acteurUids || []).includes(u.uid));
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
  if (!estDateHeure(arriveeAt)) return null;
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

/** Ligne « véhicule du convoi » nettoyée */
export function nettoyerLigneConvoi(l) {
  const nombre = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    immat: texte(l?.immat, 30).toUpperCase(), cleVehicule: cleVehiculeOps(l?.immat),
    chauffeur: texte(l?.chauffeur, 90), chauffeurNom: texte(l?.chauffeurNom, 80),
    suppleant: texte(l?.suppleant, 90), suppleantNom: texte(l?.suppleantNom, 80), motifSuppleant: texte(l?.motifSuppleant, 200),
    kmDepart: nombre(l?.kmDepart), kmArrivee: nombre(l?.kmArrivee), tonnage: nombre(l?.tonnage),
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
