// =============================================================
// Tableau de bord des dépenses (demande du SAF du 16/10/2026, « Tableau de bord des dépenses et alertes de seuil ») :
// dépenses de tous les services par jour, semaine (lundi → dimanche) ou mois, part de chaque service, alertes quand
// un service atteint le seuil de la période ; tableau propre à la Maintenance (par engin et par nature).
// Les dépenses sont les demandes de la Caisse (les achats de la Maintenance y sont repris depuis la v66), en attente,
// validées ou payées ; une demande refusée ou annulée n'est pas une dépense. Date : création de la demande.
// =============================================================
import { formatF } from "../caisse/outils.js";
import { estDemandeEntrainement } from "../caisse/entrainement.js";

export const SEUILS_DEPENSES_DEFAUT = { jour: 1_000_000, semaine: 2_500_000, mois: 5_000_000 };
export const PERIODES_DEPENSES = {
  jour: { nom: "Journalier", alerte: "Seuil journalier atteint" },
  semaine: { nom: "Hebdomadaire", alerte: "Seuil hebdomadaire atteint" },
  mois: { nom: "Mensuel", alerte: "Seuil mensuel atteint" },
};
export function fusionnerSeuils(s) {
  const r = {};
  for (const k of Object.keys(SEUILS_DEPENSES_DEFAUT)) {
    const n = Math.round(Number(s?.[k]));
    r[k] = Number.isFinite(n) && n > 0 ? n : SEUILS_DEPENSES_DEFAUT[k];
  }
  return r;
}

/** Service affiché : « Opération » → Opérations ; « Administration » (salaires, avances, santé…) → RH / Administration */
export function groupeService(nom) {
  const s = String(nom || "").trim();
  if (/^op[ée]ration/i.test(s)) return "Opérations";
  if (/^maintenance/i.test(s)) return "Maintenance";
  if (/^hse/i.test(s)) return "HSE";
  if (/^(administration|rh|ressources)/i.test(s)) return "RH / Administration";
  return s || "Non précisé";
}
export const ORDRE_SERVICES = ["Opérations", "HSE", "Maintenance", "RH / Administration"];

export const jourDe = (ms) => new Date(Number(ms)).toISOString().slice(0, 10); // Abidjan = UTC
const decaler = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** Période contenant la date : le jour, la semaine du lundi au dimanche, le mois */
export function bornesDepenses(type, iso) {
  if (type === "semaine") {
    const j = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = dimanche
    const lundi = decaler(iso, -((j + 6) % 7));
    return { du: lundi, au: decaler(lundi, 6) };
  }
  if (type === "mois") {
    const [a, m] = iso.split("-").map(Number);
    return { du: `${iso.slice(0, 7)}-01`, au: new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) };
  }
  return { du: iso, au: iso };
}
/** Bornes en millisecondes (UTC) d'une période [du, au] incluse */
export const msPeriode = ({ du, au }) => ({ de: Date.parse(`${du}T00:00:00Z`), a: Date.parse(`${au}T23:59:59.999Z`) });

export const estDepense = (d) => !!d && !["refuse", "annule"].includes(d.statut) && Number(d.total) > 0 && !estDemandeEntrainement(d);
export const dateDepense = (d) => jourDe(d.createdAt || d.date || 0);
export const libelleDepense = (d) => `${groupeService(d.service)} – ${d.typeNom || d.type || "Dépense"} – ${formatF(Number(d.total) || 0)}`;

/** Totaux par service sur la période ; part de chaque service ; alerte si le total du service atteint le seuil */
export function tableauDepenses(demandes, { du, au, seuil }) {
  const l = demandes.filter((d) => estDepense(d) && dateDepense(d) >= du && dateDepense(d) <= au);
  const total = l.reduce((s, d) => s + Number(d.total), 0);
  const groupes = new Map(ORDRE_SERVICES.map((s) => [s, []]));
  for (const d of l) { const g = groupeService(d.service); if (!groupes.has(g)) groupes.set(g, []); groupes.get(g).push(d); }
  const services = [...groupes].map(([service, ds]) => {
    const t = ds.reduce((s, d) => s + Number(d.total), 0);
    return { service, total: t, nb: ds.length, part: total ? Math.round((t / total) * 1000) / 10 : 0, alerte: !!seuil && t >= seuil,
      demandes: ds.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) };
  });
  return { services, total, nb: l.length };
}

/**
 * Maintenance : détail par engin (montant des lignes portant l'immatriculation ; le reste de la demande sur ses camions,
 * ou « Sans immatriculation ») et par nature de dépense.
 */
export function detailMaintenance(demandes) {
  const engins = new Map(); const natures = new Map();
  const ajouter = (m, cle, montant, d) => { const x = m.get(cle) || { cle, total: 0, demandes: [] }; x.total += montant; if (!x.demandes.includes(d)) x.demandes.push(d); m.set(cle, x); };
  for (const d of demandes) {
    const total = Number(d.total) || 0;
    ajouter(natures, d.typeNom || d.type || "Autre", total, d);
    const lignes = (d.lignes || []).filter((x) => x.engin && Number(x.mt) > 0);
    let reste = total;
    for (const x of lignes) { ajouter(engins, x.engin, Number(x.mt), d); reste -= Number(x.mt); }
    if (reste > 0) ajouter(engins, (Array.isArray(d.camions) && d.camions.length ? d.camions.join(", ") : d.camion) || "Sans immatriculation", reste, d);
  }
  const trier = (m) => [...m.values()].sort((a, b) => b.total - a.total);
  return { parEngin: trier(engins), parNature: trier(natures) };
}

/**
 * Seuils franchis par l'écriture d'une demande (avant → après) : pour chaque période contenant sa date, le total du
 * service sans elle (`autres`) plus son montant avant et après. Renvoie [{ type, du, au, service, total, seuil }].
 */
export function seuilsFranchis(avant, apres, autres, seuils) {
  const d = apres || avant;
  if (!d) return [];
  const service = groupeService(d.service);
  const mt = (x) => (estDepense(x) ? Number(x.total) : 0);
  const res = [];
  for (const type of Object.keys(PERIODES_DEPENSES)) {
    const { du, au } = bornesDepenses(type, dateDepense(d));
    const base = autres.filter((x) => estDepense(x) && groupeService(x.service) === service && dateDepense(x) >= du && dateDepense(x) <= au)
      .reduce((s, x) => s + Number(x.total), 0);
    const totalAvant = base + mt(avant); const totalApres = base + mt(apres);
    if (totalAvant < seuils[type] && totalApres >= seuils[type]) res.push({ type, du, au, service, total: totalApres, seuil: seuils[type] });
  }
  return res;
}
export const cleAlerteDepense = (a) => `${a.type}_${a.du}_${a.service.normalize("NFD").replace(/[^A-Za-z0-9]/g, "")}`;

/**
 * Module HSE (demande du SAF du 04/11/2026) : dépenses du service HSE de la période par poste de dépense HSE
 * (poste absent des anciennes demandes : « Poste non précisé ») ; [{ poste, nombre, total }] du plus gros au plus petit.
 */
export function depensesHseParPoste(demandes, { du, au }) {
  const l = (demandes || []).filter((d) => estDepense(d) && groupeService(d.service) === "HSE" && dateDepense(d) >= du && dateDepense(d) <= au);
  const m = new Map();
  for (const d of l) {
    const p = String(d.posteHse || "").trim() || "Poste non précisé";
    const g = m.get(p) || { poste: p, nombre: 0, total: 0 };
    g.nombre++; g.total += Number(d.total) || 0;
    m.set(p, g);
  }
  const postes = [...m.values()].sort((a, b) => b.total - a.total || a.poste.localeCompare(b.poste, "fr"));
  return { postes, total: postes.reduce((s, g) => s + g.total, 0), nombre: l.length };
}
