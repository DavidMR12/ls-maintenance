// =============================================================
// Avenant V94 (17/10/2026), §2 : une panne = un ticket unique + un seul OT, quel que soit le point d'entrée
// (Maintenance, journal du jour, Opérations, bouton « Déclarer une panne / un problème » du Pointage). Cycle horodaté
// déclaration → affectation → diagnostic → attente de pièces / intervention → réparation → contrôle → clôture.
// Aucune dépendance Firebase.
// =============================================================

export const ETAPES_CYCLE = {
  declaration: "Déclaration",
  affectation: "Prise en charge (maintenancier affecté)",
  diagnostic: "Diagnostic",
  attente_pieces: "Attente de pièces",
  intervention: "Intervention",
  reparation: "Réparation terminée",
  controle: "Contrôle (1re attestation)",
  cloture: "Clôture (remise en service)",
  sans_evolution: "En attente — aucune évolution",
};
export const ORIGINES_PANNE = {
  maintenance: "Maintenance", journal: "Journal du jour", operations: "Opérations", pointage: "Pointage (conducteur)",
};
const msDe = (t) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) || null : typeof t?.toMillis === "function" ? t.toMillis()
  : typeof t?.seconds === "number" ? t.seconds * 1000 : typeof t?._seconds === "number" ? t._seconds * 1000 : null);

/** Ligne de cycle à ajouter au ticket */
export const etapeCycle = (etape, { at, par = null, note = "" } = {}) => ({ etape, at: at ?? Date.now(), par: par ? { uid: par.uid || null, nom: par.nom || "" } : null, note: String(note || "").slice(0, 200) });

/** Maintenanciers affectés à l'OT (noms sans le rôle entre parenthèses) */
export const intervenantsDe = (e) => (Array.isArray(e?.ot_intervenants) ? e.ot_intervenants : []).map((n) => String(n || "").split(" (")[0].trim()).filter(Boolean);

/** Chronologie du ticket : étapes enregistrées, complétées par les champs historiques (anciens tickets) */
export function chronologie(e) {
  const l = Array.isArray(e?.cycle) ? [...e.cycle] : [];
  const a = (etape) => l.some((x) => x.etape === etape);
  if (!a("declaration")) l.push(etapeCycle("declaration", { at: msDe(e?.ts), par: { nom: e?.maintenancier || "" } }));
  if (!a("diagnostic") && e?.diagnostic?.at) l.push(etapeCycle("diagnostic", { at: msDe(e.diagnostic.at) }));
  if (!a("reparation") && e?.statut === "termine" && e?.closed_at) l.push(etapeCycle("reparation", { at: msDe(e.closed_at), par: { nom: e.closed_by || "" } }));
  return l.filter((x) => Number.isFinite(x.at)).sort((x, y) => x.at - y.at);
}

/**
 * État lisible du ticket. Une panne ouverte sans maintenancier affecté reste « affectation Maintenance en attente »
 * (le responsable Maintenance est sollicité).
 */
export function etatTicket(e) {
  if (e?.type !== "panne") return null;
  const c = chronologie(e);
  if (c.some((x) => x.etape === "cloture")) return { cle: "cloture", nom: "Clôturée", couleur: "#375623" };
  if (e.statut === "termine") return { cle: "reparation", nom: c.some((x) => x.etape === "controle") ? "Réparée — contrôle en cours" : "Réparée — remise en service à attester", couleur: "#00B050" };
  if (!intervenantsDe(e).length) return { cle: "attente_affectation", nom: "Affectation Maintenance en attente", couleur: "#C00000" };
  const dernier = c.filter((x) => x.etape !== "sans_evolution").at(-1)?.etape;
  if (dernier === "attente_pieces") return { cle: "attente_pieces", nom: "En attente de pièces", couleur: "#ED7D31" };
  if (dernier === "diagnostic" || dernier === "intervention") return { cle: "intervention", nom: "Intervention en cours", couleur: "#2F75B5" };
  return { cle: "affectation", nom: "Prise en charge — diagnostic à faire", couleur: "#2F75B5" };
}

/** Prochain numéro d'OT de l'année à partir du plus grand numéro connu (« OT-AAAA-NNNN ») */
export function otSuivant(dernier, annee) {
  const m = String(dernier || "").match(/^OT-(\d{4})-(\d+)$/);
  const n = m && m[1] === String(annee) ? Number(m[2]) + 1 : 1;
  return `OT-${annee}-${String(n).padStart(4, "0")}`;
}

/**
 * Participation de chaque maintenancier aux tickets (§2.2, dossier RH du maintenancier) : date, site, camion, n° de
 * panne / OT, date d'affectation, intervention, temps et résultat. Aucune présomption de responsabilité : c'est une
 * trace de prise en charge, pas une imputation.
 */
export function interventionsMaintenancier(entries = [], resoudreNom) {
  const res = [];
  for (const e of entries) {
    if (!["panne", "reparation"].includes(e.type)) continue;
    const noms = intervenantsDe(e);
    if (!noms.length) continue;
    const c = chronologie(e);
    const aff = c.find((x) => x.etape === "affectation")?.at ?? msDe(e.ts);
    const fin = msDe(e.closed_at);
    for (const nom of noms) {
      const matricule = resoudreNom ? resoudreNom(nom) : null;
      if (resoudreNom && !matricule) continue;
      res.push({ id: e.id, matricule, nom, type: e.type, at: msDe(e.ts), site: e.site || "", immat: e.camion || "", ot: e.ot_numero || null, affecteLe: aff,
        description: String(e.description || "").slice(0, 200), statut: e.statut || "", etat: etatTicket(e)?.nom || (e.statut === "termine" ? "Terminé" : "En cours"),
        duree: fin && aff ? Math.max(0, fin - aff) : e.duration_ms || null, resultat: String(e.resolution_note || "").slice(0, 200) });
    }
  }
  return res.filter((x) => Number.isFinite(x.at)).sort((a, b) => b.at - a.at);
}

/**
 * Tâche ouverte (panne, réparation, attente de pièces) : modifiée et fermée par celui qui l'a ouverte (décision de David
 * du 18/10/2026). Exceptions : une panne déclarée hors de la Maintenance (Pointage, Opérations, journal) est aussi
 * fermée par les maintenanciers affectés à son OT ; le responsable Maintenance peut agir si l'auteur est absent.
 */
const nomCourt = (n) => String(n || "").split(" (")[0].trim().toUpperCase();
export function peutAgirSurTache(entry, me, responsable = false) {
  if (!entry) return false;
  if (nomCourt(entry.maintenancier) && nomCourt(entry.maintenancier) === nomCourt(me)) return true;
  if (entry.type === "panne" && ["pointage", "operations", "journal"].includes(entry.origine) && intervenantsDe(entry).some((n) => nomCourt(n) === nomCourt(me))) return true;
  return !!responsable;
}

