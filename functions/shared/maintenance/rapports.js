// =============================================================
// Maintenance V5 — lot M3 (cahier intégral V5.0, §19, §22) : délais de la chaîne des pièces, anomalies comparées
// OPÉRATIONS / MAINTENANCE, indicateurs par site et période (disponibilité, immobilisations, pannes, qualité des
// saisies, discipline des photos, coûts). Tout se recalcule à partir de l'historique enregistré. Aucune dépendance
// Firebase.
// =============================================================
import { ETATS, estIndisponible, etatAffiche, DELAI_CONFIRMATION_H, jourDe, cleMateriel, statutPhotos, SEUIL_PHOTO_H } from "./etats.js";
import { totalDemande, totalLigne } from "./pieces.js";
import { categorieAchat } from "./tickets.js";

const HEURE = 3600000; const JOUR = 24 * HEURE;
const ms = (t) => (typeof t === "number" ? t : t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : Date.parse(t) || null);
const moyenne = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
export const heures = (x) => (x == null ? null : Math.round((x / HEURE) * 10) / 10);
const bornes = ({ du, au }) => ({ d: Date.parse(`${du}T00:00:00Z`), f: Date.parse(`${au}T00:00:00Z`) + JOUR });

// ---------------------------------------------------------------- Délais de la chaîne des pièces (§16, §22)
/** Étapes datées d'une demande : soumission, 4 visas, commande (paiement), livraison, réception complète, montage, clôture */
export const ETAPES_DELAI = [
  ["soumission", "Soumission"], ["visa1", "Visa superviseur"], ["visa2", "Visa technique"], ["visa3", "Visa administratif"], ["visa4", "Accord DG"],
  ["commande", "Commande / paiement"], ["livraison", "Expédition"], ["reception", "Réception conforme"], ["montage", "Montage"],
];
export function datesDemande(d) {
  const visa = (n) => [...(d.visas || [])].filter((v) => v.etape === n && v.decision === "valider" && v.version === (d.version || 1)).map((v) => v.at).at(-1) ?? null;
  return { soumission: d.soumiseLe ?? null, visa1: visa(1), visa2: visa(2), visa3: visa(3), visa4: visa(4) ?? d.approuveeLe ?? null,
    commande: d.commandeeLe ?? d.paiement?.at ?? null, livraison: d.livraison?.at ?? null, reception: d.recueLe ?? null, montage: d.monteeLe ?? null };
}
/** Durée de chaque étape (depuis l'étape datée précédente) : distingue approbation, fournisseur, acheminement, montage */
export function delaisDemande(d) {
  const t = datesDemande(d); const res = {}; let prec = null;
  for (const [k] of ETAPES_DELAI) {
    if (t[k] != null && prec != null) res[k] = t[k] - prec;
    if (t[k] != null) prec = t[k];
  }
  const total = t.montage != null && t.soumission != null ? t.montage - t.soumission : null;
  const approbation = t.visa4 != null && t.soumission != null ? t.visa4 - t.soumission : null;
  return { etapes: res, total, approbation };
}
/** Moyennes des délais par critère : fournisseur, modèle (marque), site, urgence ou pièce */
export function delaisPar(demandes, critere) {
  const groupes = new Map();
  for (const d of demandes) {
    const cles = critere === "fournisseur" ? [...new Set((d.lignes || []).map((l) => l.fournisseur))] : critere === "piece" ? [...new Set((d.lignes || []).map((l) => l.designation))]
      : [critere === "modele" ? d.marque || "?" : critere === "site" ? d.site : d.urgence];
    const x = delaisDemande(d);
    for (const k of cles) {
      if (!groupes.has(k)) groupes.set(k, { cle: k || "?", n: 0, approbation: [], total: [], etapes: {} });
      const g = groupes.get(k); g.n++;
      if (x.approbation != null) g.approbation.push(x.approbation);
      if (x.total != null) g.total.push(x.total);
      for (const [e, v] of Object.entries(x.etapes)) (g.etapes[e] = g.etapes[e] || []).push(v);
    }
  }
  return [...groupes.values()].map((g) => ({ cle: g.cle, n: g.n, approbationH: heures(moyenne(g.approbation)), totalH: heures(moyenne(g.total)),
    etapesH: Object.fromEntries(Object.entries(g.etapes).map(([e, l]) => [e, heures(moyenne(l))])) })).sort((a, b) => b.n - a.n);
}
/** Étape la plus lente en moyenne : le goulot d'étranglement */
export function goulot(demandes) {
  const parEtape = {};
  for (const d of demandes) for (const [e, v] of Object.entries(delaisDemande(d).etapes)) (parEtape[e] = parEtape[e] || []).push(v);
  const l = Object.entries(parEtape).map(([e, v]) => ({ etape: e, libelle: ETAPES_DELAI.find((x) => x[0] === e)?.[1] || e, moyenneH: heures(moyenne(v)), n: v.length })).sort((a, b) => b.moyenneH - a.moyenneH);
  return l[0] || null;
}

// ---------------------------------------------------------------- Anomalies OPÉRATIONS / MAINTENANCE (§19)
export const NATURES_ANOMALIE = {
  indisponible: "Matériel indisponible pour l'exploitation", disponible: "Matériel en état d'être exploité", defaut: "Défaut constaté (bruit, fuite, voyant…)",
  affectation: "Emplacement / affectation incohérent", autre: "Autre",
};
/** Disponibilité affirmée par l'anomalie : non (indisponible), oui (disponible), inconnue (défaut, autre) */
const dispoOps = (a) => (a.nature === "indisponible" ? "non" : a.nature === "disponible" ? "oui" : null);
/**
 * Comparaison d'une anomalie avec l'état Maintenance courant : divergence (rouge) si l'une dit indisponible et l'autre
 * opérationnel, divergence d'affectation si les sites diffèrent, « à vérifier » si la Maintenance n'a pas confirmé
 * depuis 48 h ou si sa confirmation est antérieure au signalement.
 */
export function comparerAnomalie(a, m, maintenant = Date.now()) {
  const etat = m ? etatAffiche(m, maintenant) : "a_confirmer";
  const dm = ETATS[etat]?.dispo;
  const dop = dispoOps(a);
  const divergence = !!dop && ((dop === "non" && dm === "oui") || (dop === "oui" && dm === "non"));
  const siteDivergent = !!m?.site && !!a.site && m.site !== a.site;
  const aVerifier = !m?.confirmeLe || maintenant - m.confirmeLe > DELAI_CONFIRMATION_H * HEURE || (a.at && m.confirmeLe < a.at);
  return { etat, divergence, siteDivergent, aVerifier, niveau: divergence || siteDivergent ? "rouge" : aVerifier ? "a_verifier" : "ok" };
}

// ---------------------------------------------------------------- Indicateurs par site et période (§22)
/** Heures d'indisponibilité d'épisodes dans la période (épisodes clos + épisode courant) */
function heuresIndispo(episodes, d, f, maintenant) {
  return episodes.reduce((s, e) => s + Math.max(0, Math.min(e.fin ?? maintenant, f, maintenant) - Math.max(e.debut, d)), 0);
}
/**
 * Indicateurs d'un site (ou de tous) sur [du, au] : disponibilité moyenne (temps hors immobilisation), nombre et
 * durées des immobilisations, pannes, entretiens, lavages, accidents, incidents de pneus, types de panne récurrents
 * (par système), coûts des pièces (demandes de pièces par matériel et par famille).
 */
export function indicateursSite({ parc = [], episodes = [], entries = [], demandes = [], du, au, site = "", maintenant = Date.now() }) {
  const { d, f } = bornes({ du, au });
  const fin = Math.min(f, maintenant);
  const duSite = (s) => !site || s === site;
  const materiels = parc.filter((m) => duSite(m.site) && m.categorie !== "attelage");
  const cles = new Set(materiels.map((m) => m.cle));
  const eps = [...episodes.filter((e) => cles.has(e.cle)), ...materiels.filter((m) => m.episode?.debut).map((m) => ({ cle: m.cle, debut: m.episode.debut, fin: null, motifs: m.episode.motifs }))]
    .filter((e) => e.debut < fin && (e.fin ?? maintenant) > d);
  const periode = Math.max(0, fin - d);
  const indispo = heuresIndispo(eps, d, fin, maintenant);
  const dansP = (e) => { const t = ms(e.ts); return t >= d && t < f && duSite(e.site); };
  const saisies = entries.filter(dansP);
  const compte = (type) => saisies.filter((e) => e.type === type).length;
  const pannes = saisies.filter((e) => e.type === "panne");
  const systemes = {};
  for (const p of pannes) systemes[p.diag_systeme || "non_diagnostique"] = (systemes[p.diag_systeme || "non_diagnostique"] || 0) + 1;
  const dem = demandes.filter((x) => duSite(x.site) && x.soumiseLe >= d && x.soumiseLe < f && !["refusee", "annulee", "brouillon"].includes(x.statut));
  const coutsMateriel = {}; const coutsFamille = {};
  for (const x of dem) {
    coutsMateriel[x.immat] = (coutsMateriel[x.immat] || 0) + totalDemande(x);
    for (const l of x.lignes || []) coutsFamille[l.famille] = (coutsFamille[l.famille] || 0) + totalLigne(l);
  }
  const durees = eps.map((e) => Math.min(e.fin ?? maintenant, maintenant) - e.debut);
  return {
    materiels: materiels.length,
    disponibilite: materiels.length && periode ? Math.round((1 - indispo / (materiels.length * periode)) * 1000) / 10 : null,
    immobilisations: eps.length, dureeMoyenneH: heures(moyenne(durees)), plus48: durees.filter((x) => x > 48 * HEURE).length,
    pannes: pannes.length, entretiens: compte("maintenance_journaliere") + compte("vidange"), lavages: compte("lavage"), accidents: compte("accident"), incidentsPneus: compte("incident_pneu"),
    systemes: Object.entries(systemes).sort((a, b) => b[1] - a[1]),
    coutsMateriel: Object.entries(coutsMateriel).sort((a, b) => b[1] - a[1]), coutsFamille: Object.entries(coutsFamille).sort((a, b) => b[1] - a[1]),
    coutTotal: dem.reduce((s, x) => s + totalDemande(x), 0),
    // Entretien ≠ panne (04/11/2026)
    coutPannes: dem.filter((x) => categorieAchat(x) === "panne").reduce((s, x) => s + totalDemande(x), 0),
    coutEntretiens: dem.filter((x) => categorieAchat(x) === "entretien").reduce((s, x) => s + totalDemande(x), 0),
    coutAutres: dem.filter((x) => categorieAchat(x) === "autre").reduce((s, x) => s + totalDemande(x), 0),
  };
}

/** Qualité des saisies (§22) : jours avec journal signé, jours sans, confirmations RAS, corrections après signature */
export function qualiteSaisies({ journaux = [], du, au, site }) {
  const jours = [];
  for (let t = Date.parse(`${du}T00:00:00Z`); t <= Date.parse(`${au}T00:00:00Z`); t += JOUR) jours.push(jourDe(t));
  const js = journaux.filter((j) => j.site === site && j.date >= du && j.date <= au);
  const signes = new Set(js.map((j) => j.date));
  return { jours: jours.length, signes: signes.size, sansSaisie: jours.filter((x) => !signes.has(x)), corrections: js.filter((j) => (j.version || 1) > 1).length,
    ras: js.filter((j) => (j.lignes || []).every((l) => l.confirme === true)).length, derniere: js.map((j) => j.date).sort().at(-1) || null };
}

/** Discipline des justificatifs (§22) : dossiers à photo de la période, complets à temps, en retard (rouges), régularisés, encore manquants */
export function disciplinePhotos({ entries = [], suivis = {}, du, au, site = "", maintenant = Date.now() }) {
  const { d, f } = bornes({ du, au });
  const l = entries.filter((e) => ["panne", "accident", "incident_pneu"].includes(e.type) && (!site || e.site === site) && (e.t0 ?? ms(e.ts)) >= d && (e.t0 ?? ms(e.ts)) < f);
  const st = l.map((e) => ({ e, s: statutPhotos(e, maintenant) }));
  const regul = st.filter((x) => x.s === "regularise");
  const retards = regul.map((x) => (suivis[x.e.id]?.regulariseLe ?? maintenant) - (x.e.t0 ?? 0)).filter((x) => x > 0);
  return { dossiers: l.length, complets: st.filter((x) => x.s === "complet").length, regularises: regul.length, orange: st.filter((x) => x.s === "orange").length,
    rouges: st.filter((x) => x.s === "rouge").length, retardMoyenH: heures(moyenne(retards)), seuilH: SEUIL_PHOTO_H };
}

/** Anomalies interservices (§22) : nombre, divergences, délai moyen de résolution */
export function statsAnomalies(anomalies, { du, au, site = "" }) {
  const { d, f } = bornes({ du, au });
  const l = anomalies.filter((a) => a.at >= d && a.at < f && (!site || a.site === site));
  const resolues = l.filter((a) => a.resoluLe);
  return { total: l.length, divergentes: l.filter((a) => a.comparaison?.divergence || a.comparaison?.siteDivergent).length, ouvertes: l.filter((a) => !a.resoluLe).length,
    delaiMoyenH: heures(moyenne(resolues.map((a) => a.resoluLe - a.at))) };
}

/** Chronologie d'un matériel (§22) : états, saisies, demandes de pièces, mouvements de pneus, triés du plus récent */
export function chronologieMateriel(immat, { historique = [], entries = [], demandes = [], journalPneus = [] }) {
  const k = cleMateriel(immat);
  const l = [
    ...historique.filter((h) => h.cle === k).map((h) => ({ at: h.effectifLe, quoi: "État", detail: `${ETATS[h.de]?.nom || h.de} → ${ETATS[h.vers]?.nom || h.vers}${h.motif ? ` · ${h.motif}` : ""}`, par: h.par?.nom, site: h.site })),
    ...entries.filter((e) => cleMateriel(e.camion) === k).map((e) => ({ at: ms(e.ts), quoi: e.type, detail: e.description || e.piece || "", par: e.maintenancier, site: e.site, id: e.id })),
    ...demandes.filter((x) => cleMateriel(x.immat) === k).map((x) => ({ at: x.soumiseLe || x.creeLe, quoi: "Demande de pièces", detail: `${x.id} · ${x.lignes?.length || 0} pièce(s) · ${x.statut}`, par: x.demandeur?.nom, site: x.site })),
    ...journalPneus.filter((j) => cleMateriel(j.camion || j.vehicule) === k).map((j) => ({ at: ms(j.date || j.createdAt), quoi: "Pneu", detail: `${j.type || ""} ${j.serial || ""} ${j.position || ""}`.trim(), par: j.par || j.maintenancier, site: j.site })),
  ];
  return l.filter((x) => x.at).sort((a, b) => b.at - a.at);
}
export { estIndisponible };
