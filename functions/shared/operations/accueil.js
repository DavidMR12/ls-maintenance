// =============================================================
// Module Opérations — accueil « tableau de bord » (maquette transmise par David le 17/10/2026) : chiffres clés, activité
// par site et dernières transactions. Calculé uniquement à partir des sources existantes (une seule source de vérité) :
// affectations des Opérations (site), état technique de la Maintenance (mnt_parc), convois (production, tonnage, BL),
// synthèse du Pointage (malades par site), alertes et anomalies. Aucune dépendance Firebase.
// =============================================================
import { HORS_SITE, cleVehiculeOps, estChauffeur, conducteurDe, jourLocal, joursLocation, heuresLocation } from "./index.js";
import { estIndisponible, cleMateriel } from "../maintenance/etats.js";

// Formation du 19/10/2026 (point 9) : consulter les tableaux de bord des jours précédents (hier, ou un jour choisi)
export const PERIODES_ACCUEIL = { jour: "Aujourd'hui", hier: "Hier", date: "Un jour précis…", semaine: "7 derniers jours", mois: "Ce mois" };
/** Bornes [du, au] (AAAA-MM-JJ, heure d'Abidjan = UTC) d'une période de l'accueil ; `date` pour un jour précis */
export function bornesAccueil(periode, maintenant = Date.now(), date = "") {
  if (periode === "hier") { const h = jourLocal(maintenant - 86400000); return { du: h, au: h }; }
  if (periode === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) return { du: date, au: date };
  const au = jourLocal(maintenant);
  if (periode === "semaine") return { du: jourLocal(maintenant - 6 * 86400000), au };
  if (periode === "mois") return { du: `${au.slice(0, 8)}01`, au };
  return { du: au, au };
}

/** Tarif de transport d'un site (FCFA par tonne), réglé par la Direction ; null s'il n'est pas défini */
export const tarifSite = (tarifs, site) => (Number(tarifs?.[site]) > 0 ? Number(tarifs[site]) : null);

/**
 * Chiffres de l'accueil pour un site (ou tous) et une période.
 * - Camions affectés = véhicules affectés (Opérations) ; chacun compté une seule fois, dans un seul état :
 *   immobilisé (indisponible dans la Maintenance) > en production (parti en convoi dans la période) > disponible.
 * - Chauffeurs = personnes affectées dont le poste est un poste de conduite ; « en service » = conducteurs réels des
 *   convois partis dans la période.
 * - Convois réalisés = partis ou arrivés ; tonnage, CA estimé (tonnage × tarif du site de départ), BL manquants
 *   (véhicule parti sans n° de BL).
 * - Malades = journées « Malade » du Pointage du jour (synthèse par site, sans nom).
 */
export function syntheseAccueil({ contexte = "", du, au, actives = [], parc = [], convois = [], personnes = [], pointage = null, alertes = [], anomalies = [], tarifs = {}, tarifsJour = {}, tarifsHeure = {} }) {
  const duSite = (c) => !contexte || c === contexte;
  const etatParc = new Map(parc.map((m) => [m.cle || cleMateriel(m.immat), m]));
  const cv = convois.filter((c) => c.date >= du && c.date <= au && ["en_route", "arrive"].includes(c.statut));
  const lignes = cv.flatMap((c) => (c.vehicules || []).map((l) => ({ ...l, contexte: c.contexte, convoi: c.id })));
  const enProduction = new Set(lignes.map((l) => l.cleVehicule || cleVehiculeOps(l.immat)));
  const posteDe = new Map(personnes.map((p) => [p.cle, p]));

  const ligneSite = (site) => ({ site, camions: 0, sousTraitants: 0, engins: 0, production: 0, disponibles: 0, immobilises: 0, personnel: 0, chauffeurs: 0, malades: 0, tonnage: 0, location: 0, heures: 0, ca: 0, caInconnu: false, convois: 0, blManquants: 0 });
  const sites = new Map();
  const de = (site) => { const k = site || HORS_SITE; if (!sites.has(k)) sites.set(k, ligneSite(k)); return sites.get(k); };

  const vehicules = actives.filter((a) => a.statut !== "clos" && a.type === "vehicule" && duSite(a.contexte));
  for (const a of vehicules) {
    const l = de(a.contexte); l.camions++;
    if (a.sousTraitant) l.sousTraitants++;
    if (a.nature === "engin") l.engins++;
    const m = etatParc.get(cleMateriel(a.nom));
    if (m && estIndisponible(m.etat)) l.immobilises++;
    else if (enProduction.has(a.cle || cleVehiculeOps(a.nom))) l.production++;
    else l.disponibles++;
  }
  const gens = actives.filter((a) => a.statut !== "clos" && a.type === "personne" && !a.transit && duSite(a.contexte));
  for (const a of gens) {
    const l = de(a.contexte); l.personnel++;
    if (estChauffeur(posteDe.get(a.cle) || a)) l.chauffeurs++;
  }
  for (const [site, n] of Object.entries(pointage?.parSite || {})) if (duSite(site) && n.malades) de(site).malades += n.malades;
  for (const c of cv.filter((x) => duSite(x.contexte))) {
    const l = de(c.contexte); l.convois++;
    const t = tarifSite(tarifs, c.contexte);
    const tj = tarifSite(tarifsJour, c.contexte);
    const th = tarifSite(tarifsHeure, c.contexte);
    for (const v of c.vehicules || []) {
      const jours = joursLocation(v);
      if (v.facturation === "heure") {
        const h = heuresLocation(v);
        l.heures += h;
        if (h) { if (th) l.ca += h * th; else l.caInconnu = true; }
      } else if (v.facturation === "jour" || v.facturation === "demi_journee") {
        // Location à la journée / demi-journée (demande du 18/10/2026) : CA = jours × tarif de location du site
        l.location += jours;
        if (jours) { if (tj) l.ca += jours * tj; else l.caInconnu = true; }
      } else {
        const tonnes = Number(v.tonnage) || 0;
        l.tonnage += tonnes;
        if (tonnes) { if (t) l.ca += tonnes * t; else l.caInconnu = true; }
      }
      if (!String(v.bl || "").trim()) l.blManquants++;
    }
  }
  const lignesSites = [...sites.values()].map((l) => ({ ...l, tonnage: Math.round(l.tonnage * 10) / 10, ca: Math.round(l.ca) }))
    .sort((a, b) => (a.site === HORS_SITE) - (b.site === HORS_SITE) || b.camions - a.camions || a.site.localeCompare(b.site));
  const somme = (k) => lignesSites.reduce((s, l) => s + l[k], 0);
  const camions = somme("camions");
  const pct = (n) => (camions ? Math.round((n / camions) * 1000) / 10 : 0);
  const conducteursEnService = new Set(lignes.filter((l) => duSite(l.contexte)).map((l) => conducteurDe(l).cle).filter(Boolean));
  const anomaliesOuvertes = alertes.filter((a) => a.statut === "active" && duSite(a.contexte)).length
    + anomalies.filter((a) => !a.resoluLe && duSite(a.site)).length;
  return {
    camions, sousTraitants: somme("sousTraitants"), engins: somme("engins"), production: somme("production"), disponibles: somme("disponibles"), immobilises: somme("immobilises"),
    pctProduction: pct(somme("production")), pctDisponibles: pct(somme("disponibles")), pctImmobilises: pct(somme("immobilises")),
    chauffeurs: somme("chauffeurs"), chauffeursEnService: conducteursEnService.size, personnel: somme("personnel"), malades: somme("malades"),
    convois: somme("convois"), tonnage: Math.round(somme("tonnage") * 10) / 10, location: somme("location"), heures: somme("heures"), ca: somme("ca"), caIncomplet: lignesSites.some((l) => l.caInconnu),
    blManquants: somme("blManquants"), anomalies: anomaliesOuvertes, sites: lignesSites,
  };
}

/**
 * Synthèse du Pointage d'une journée par site (sans nom) : déclarés, au travail (camion, sans camion, mission), repos,
 * malades, congés, autres. Le site est celui déclaré, sinon l'affectation des Opérations enregistrée dans la journée.
 */
export function synthesePointageJour(jours = []) {
  const parSite = {};
  for (const j of jours) {
    if (!j.situation) continue;
    const site = j.site || j.affectationOps?.siteAffecte || "Non indiqué";
    const n = (parSite[site] ||= { declares: 0, travail: 0, repos: 0, malades: 0, conges: 0, autres: 0 });
    n.declares++;
    if (["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"].includes(j.situation)) n.travail++;
    else if (j.situation === "repos") n.repos++;
    else if (j.situation === "malade") n.malades++;
    else if (j.situation === "conge") n.conges++;
    else n.autres++;
  }
  return parSite;
}
