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
