// =============================================================
// Avenant V94 (§6, lot V94c) : sollicitation quotidienne de tout le service Maintenance, réponse « Ajouter une
// information » ou « Confirmer RAS », escalade des sites silencieux à la Direction générale et au responsable
// Maintenance, tableau « tous sites » de la Direction. Heures (réponse de David, 17/10/2026) : relances à 11 h et 15 h,
// heure limite 19 h, modifiables par la Direction. Heure d'Abidjan = UTC. Aucune dépendance Firebase.
// =============================================================
import { HORS_SITE } from "../operations/index.js";

export const RELANCES_DEFAUT = { heures: ["11:00", "15:00"], limite: "19:00", actif: true };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function fusionnerConfigRelances(c) {
  const heures = [...new Set((Array.isArray(c?.heures) ? c.heures : RELANCES_DEFAUT.heures).filter((h) => HHMM.test(h)))].sort().slice(0, 6);
  return { heures: heures.length ? heures : RELANCES_DEFAUT.heures, limite: HHMM.test(c?.limite || "") ? c.limite : RELANCES_DEFAUT.limite, actif: c?.actif !== false };
}
export const jourDe = (t) => new Date(t).toISOString().slice(0, 10);
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/**
 * Créneau du planificateur (toutes les 15 minutes) : relance ou heure limite tombant dans [maintenant − 15 min, maintenant].
 * Renvoie { sorte: "relance" | "limite", heure } ou null.
 */
export function creneauDu(maintenant, cfg, pas = 15) {
  if (!cfg.actif) return null;
  const d = new Date(maintenant); const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const dans = (h) => m >= minutes(h) && m < minutes(h) + pas;
  if (dans(cfg.limite)) return { sorte: "limite", heure: cfg.limite };
  const h = cfg.heures.find(dans);
  return h ? { sorte: "relance", heure: h } : null;
}

/** Comptes du service Maintenance qui saisissent (responsable ou saisie), actifs */
export const estServiceMaintenance = (c) => c?.actif !== false && ["responsable", "saisie"].includes(c?.roleMaintenance);
/**
 * Personnel attendu aujourd'hui : comptes du service Maintenance avec une affectation active sur un site (Opérations),
 * hors transit et Hors site ; pas les personnes déclarées malades, en congé ou au repos au Pointage (pas de fausse
 * déclaration demandée à un absent). Renvoie [{ uid, nom, site }].
 */
export function personnelAttendu({ comptes = [], affectations = [], pointage = [] }) {
  const absents = new Set(pointage.filter((j) => ["malade", "conge", "repos"].includes(j.situation)).map((j) => j.uid).filter(Boolean));
  const res = [];
  for (const c of comptes.filter(estServiceMaintenance)) {
    if (absents.has(c.uid)) continue;
    const a = affectations.find((x) => x.uid === c.uid && x.statut === "actif" && x.type === "personne");
    if (!a || a.transit || !a.contexte || a.contexte === HORS_SITE) continue;
    res.push({ uid: c.uid, nom: c.nom, site: a.contexte });
  }
  return res;
}
/** Sites contrôlés : ceux où du personnel Maintenance est attendu et ceux qui ont du matériel (parc de la Maintenance) */
export const sitesControles = (attendus = [], parc = []) => [...new Set([...attendus.map((p) => p.site), ...parc.map((m) => m.site).filter((s) => s && s !== HORS_SITE)])].sort();

/**
 * Statut d'un site pour une journée : « activité renseignée » (au moins une saisie : panne, intervention, contrôle,
 * entretien, pièce, journal, « aucune évolution » sur une panne…), sinon « RAS confirmé » (déclaration explicite,
 * datée, signée par le compte), sinon « aucune donnée ». RAS et activité restent distincts.
 */
export function statutSite(site, date, activites = []) {
  const l = activites.filter((a) => a.site === site && jourDe(a.at) === date);
  const ras = l.filter((a) => a.nature === "ras");
  const actions = l.filter((a) => a.nature !== "ras");
  const derniere = l.length ? Math.max(...l.map((a) => a.at)) : null;
  return { site, date, statut: actions.length ? "activite" : ras.length ? "ras" : "aucune", actions: actions.length,
    ras: ras.map((a) => ({ nom: a.par?.nom || "", at: a.at, note: a.note || "" })), derniere };
}
export const LIBELLES_STATUT = { activite: "Activité renseignée", ras: "RAS confirmé", aucune: "Aucune donnée" };

/** Dernière saisie connue d'un site (toutes dates) */
export const derniereSaisie = (site, activites = []) => activites.filter((a) => a.site === site).reduce((m, a) => Math.max(m, a.at), 0) || null;

/**
 * Tableau « tous sites » de la Direction (§6.3) : statut du jour, dernière saisie, pannes ouvertes, OT ouverts, demandes
 * de pièces en attente, pneus sans numéro de série, RAS signés. Lecture seule.
 */
export function tableauSites({ date, sites = [], activites = [], entries = [], demandes = [], lots = [], attendus = [] }) {
  return sites.map((site) => {
    const st = statutSite(site, date, activites);
    const pannes = entries.filter((e) => e.type === "panne" && e.statut !== "termine" && !e.doublon_de && e.site === site);
    const ot = entries.filter((e) => ["panne", "reparation", "vidange"].includes(e.type) && e.ot_numero && e.statut !== "termine" && e.site === site);
    const pieces = demandes.filter((d) => d.site === site && ["a_valider", "approuvee", "commandee", "en_livraison", "recue_partielle"].includes(d.statut));
    const sansSerie = lots.filter((l) => l.site === site).reduce((s, l) => s + Math.max(0, (Number(l.qte) || 0) - (l.series || []).length), 0);
    return { ...st, derniereSaisie: derniereSaisie(site, activites), pannes: pannes.length, ot: ot.length, pieces: pieces.length, sansSerie,
      attendus: attendus.filter((p) => p.site === site).map((p) => p.nom) };
  });
}
