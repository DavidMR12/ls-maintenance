// =============================================================
// Registre modifiable du parc (demande du 04/11/2026 : les superviseurs ajoutent, modifient ou retirent un camion ou un
// engin de la flotte). Base : parc-base.js ; changements : mnt_config/parc { fiches: { [cle]: { fiche, retire, par, at } },
// journal } écrit uniquement par functions/parc-registre.js. `cle` = clé de l'immatriculation d'origine, immuable :
// une nouvelle immatriculation (ex. LS-005 immatriculé) garde l'ancienne en alias, l'historique reste rattaché.
// Retirer n'efface rien : le matériel disparaît des listes, ses saisies et son historique restent lisibles.
// =============================================================
import { FAMILLES, ENGINS_BASE, plateKey } from "./parc-base.js";

export const COMPTEURS = { km: "Kilomètres", h: "Heures moteur" };
const texte = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plaque = (s) => texte(s, 30).toUpperCase();

/** Superviseurs, responsables et coordinateurs des Opérations, responsable Maintenance, Direction, support */
export const peutGererParc = (u, cfg) => !!u && (u.support === true || u.roleCaisse === "DG" || u.roleMaintenance === "responsable"
  || ["superviseurs", "responsables", "coordinateurs", "maintenance"].some((k) => (cfg?.[k] || []).some((x) => x.uid === u.uid)));

/**
 * Sortie d'un matériel du site que lui donne la Maintenance (demande du 09/11/2026) : quand aucune affectation des
 * Opérations ne l'y rattache (site repris d'une ancienne déclaration de panne). Réservé à la RAF, à la Direction, au
 * responsable Maintenance et au support.
 */
export const peutSortirDuSite = (u, cfg) => !!u && (u.support === true || ["DG", "RAF"].includes(u.roleCaisse) || u.roleMaintenance === "responsable"
  || (cfg?.maintenance || []).some((x) => x.uid === u.uid));

/** Fiche saisie nettoyée : immatriculation, famille, marque et modèle, compteur, autres écritures, attelage */
export function nettoyerFiche(v = {}) {
  const id = plaque(v.id);
  const alias = [...new Set((Array.isArray(v.alias) ? v.alias : String(v.alias || "").split(/[,;\n]/)).map(plaque).filter((a) => a && plateKey(a) !== plateKey(id)))].slice(0, 10);
  const famille = FAMILLES.some((f) => f.id === v.famille) ? v.famille : "";
  const compteur = famille === "ATTELAGES" ? null : COMPTEURS[v.compteur] ? v.compteur : null;
  return { id, famille, marque: texte(v.marque, 80), compteur, alias, ...(plaque(v.attelage) ? { attelage: plaque(v.attelage) } : {}) };
}

/** Registre complet (retirés compris) : base modifiée par les fiches, puis les matériels ajoutés */
export function fusionnerRegistre(fiches = {}) {
  const vus = new Set();
  const tous = ENGINS_BASE.map((e) => {
    const cle = plateKey(e.id);
    vus.add(cle);
    const f = fiches[cle];
    return f ? { ...e, ...f.fiche, cle, origine: "registre", modifie: true, retire: f.retire || null } : { ...e, cle, origine: "registre" };
  });
  Object.entries(fiches).filter(([cle]) => !vus.has(cle))
    .forEach(([cle, f]) => tous.push({ ...f.fiche, cle, origine: "ajout", ajoutePar: f.creePar || null, retire: f.retire || null }));
  return tous;
}

/** Contrôle avant enregistrement : `cle` = matériel modifié (absent pour un ajout) */
export function controlerFiche(f, tous, cle = null) {
  if (!f.id || plateKey(f.id).length < 3) return "Indiquer l'immatriculation (ou un code provisoire, ex. LS-080).";
  if (!f.famille) return "Choisir la famille du matériel.";
  if (!f.marque) return "Indiquer la marque et le modèle.";
  if (f.famille !== "ATTELAGES" && !f.compteur) return "Choisir le compteur (kilomètres ou heures moteur).";
  for (const k of [f.id, ...f.alias].map(plateKey)) {
    const autre = tous.find((e) => e.cle !== cle && [e.id, ...(e.alias || [])].some((x) => plateKey(x) === k));
    if (autre) return `${k === plateKey(f.id) ? f.id : "Une autre écriture"} : déjà utilisé par ${autre.id}${autre.retire ? " (retiré : le restaurer plutôt que le recréer)" : ""}.`;
  }
  return null;
}

/** Changement d'immatriculation : l'ancienne devient une autre écriture, pour que les saisies passées restent rattachées */
export function avecAncienneImmat(f, avant) {
  if (!avant || plateKey(avant.id) === plateKey(f.id)) return f;
  return { ...f, alias: [...new Set([...f.alias, avant.id, ...(avant.alias || [])].filter((a) => plateKey(a) !== plateKey(f.id)))].slice(0, 12) };
}

/** Différences lisibles pour le journal */
export function differencesFiche(avant = {}, apres = {}) {
  const champs = [["id", "Immatriculation"], ["famille", "Famille"], ["marque", "Marque et modèle"], ["compteur", "Compteur"], ["attelage", "Attelage"]];
  const l = champs.filter(([k]) => (avant[k] || "") !== (apres[k] || "")).map(([k, n]) => `${n} : ${avant[k] || "—"} → ${apres[k] || "—"}`);
  if ((avant.alias || []).join(",") !== (apres.alias || []).join(",")) l.push(`Autres écritures : ${(apres.alias || []).join(", ") || "—"}`);
  return l;
}

/** Catégorie de l'état du parc (mnt_parc) d'après la famille */
export const categorieParc = (famille) => (famille === "CHANTIER" ? "engin" : famille === "ATTELAGES" ? "attelage" : "camion");
