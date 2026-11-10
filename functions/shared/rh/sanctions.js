// =============================================================
// RH3 — sanctions disciplinaires (décision de David du 10/11/2026) :
// « la RH soumet à la Direction pour validation et, après accord de la Direction, la sanction est mise en exécution » ;
// « le planning doit signaler en rouge et rappeler la sanction ».
// Logique pure, partagée par l'application et les Cloud Functions (functions/rh-sanctions.js).
// L'avertissement reste un courrier RH (shared/rh/signalements.js) ; ici : blâme, mise à pied, licenciement.
// =============================================================
import { clePlanning, cleSansOrdre } from "../planning/index.js";

export const TYPES_SANCTION = {
  blame: { libelle: "Blâme", icone: "📝", periode: false },
  mise_a_pied: { libelle: "Mise à pied", icone: "⛔", periode: true },
  licenciement: { libelle: "Licenciement", icone: "🚫", periode: false },
};
export const STATUTS_SANCTION = {
  proposee: { libelle: "En attente de la Direction", couleur: "bg-amber-100 text-amber-800" },
  validee: { libelle: "Validée — en exécution", couleur: "bg-red-100 text-red-700" },
  refusee: { libelle: "Refusée par la Direction", couleur: "bg-slate-200 text-slate-600" },
  annulee: { libelle: "Annulée", couleur: "bg-slate-200 text-slate-600" },
};
/** Garde-fou contre une erreur de date (pas une règle du Code du travail) */
export const MAX_JOURS_MISE_A_PIED = 90;

const texte = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const estDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const ecartJours = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const ajouterJours = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const jj = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");

export function nettoyerSanction(v = {}) {
  const type = TYPES_SANCTION[v.type] ? v.type : "";
  const periode = TYPES_SANCTION[type]?.periode;
  return {
    cle: texte(v.cle, 120), type, motif: texte(v.motif, 200), faits: texte(v.faits, 3000),
    debut: estDate(v.debut) ? v.debut : "", fin: periode && estDate(v.fin) ? v.fin : "",
    courrierId: texte(v.courrierId, 60) || null, signalementId: texte(v.signalementId, 60) || null,
  };
}

/** Message d'erreur, ou null */
export function controlerSanction(s, { aujourdhui } = {}) {
  if (!s.cle) return "Choisir la personne dans la liste du personnel.";
  if (!s.type) return "Choisir la sanction (blâme, mise à pied, licenciement).";
  if (s.motif.length < 4) return "Indiquer le motif de la sanction.";
  if (!s.debut) return s.type === "mise_a_pied" ? "Indiquer le premier jour de la mise à pied." : "Indiquer la date d'effet.";
  if (aujourdhui && Math.abs(ecartJours(aujourdhui, s.debut)) > 366) return "Date trop éloignée : vérifier l'année.";
  if (s.type === "mise_a_pied") {
    if (!s.fin) return "Indiquer le dernier jour de la mise à pied.";
    if (s.fin < s.debut) return "Le dernier jour ne peut pas précéder le premier.";
    if (ecartJours(s.debut, s.fin) + 1 > MAX_JOURS_MISE_A_PIED) return `Mise à pied de plus de ${MAX_JOURS_MISE_A_PIED} jours : vérifier les dates.`;
  }
  return null;
}

/** Nombre de jours d'une mise à pied (dates comprises) */
export const joursSanction = (s) => (s?.type === "mise_a_pied" && s.debut && s.fin ? ecartJours(s.debut, s.fin) + 1 : 0);

/** « Mise à pied du 12/11/2026 au 14/11/2026 (3 jours) », « Licenciement à compter du … », « Blâme du … » */
export function libelleSanction(s) {
  const t = TYPES_SANCTION[s?.type]?.libelle || "Sanction";
  if (s?.type === "mise_a_pied") { const n = joursSanction(s); return `${t} du ${jj(s.debut)} au ${jj(s.fin)} (${n} jour${n > 1 ? "s" : ""})`; }
  if (s?.type === "licenciement") return `${t} à compter du ${jj(s.debut)}`;
  return `${t} du ${jj(s?.debut)}`;
}

/** Seule la Direction (rôle DG) décide ; jamais le compte support, jamais l'auteur de la proposition */
export const peutDeciderSanction = (u, s) => !!u && u.roleCaisse === "DG" && u.support !== true && (!s || s.par?.uid !== u.uid);

/** Ce que le planning reçoit (aucun motif ni fait : seulement la sanction et ses dates) */
export function sanctionPlanning(s) {
  if (s?.statut !== "validee" || !["mise_a_pied", "licenciement"].includes(s.type)) return null;
  return { cle: clePlanning(s.personne?.nom), nom: s.personne?.nom || "", type: s.type, libelle: libelleSanction(s), debut: s.debut, fin: s.type === "mise_a_pied" ? s.fin : null, valideeLe: s.decision?.at || null };
}

/** La sanction du planning qui couvre ce jour, pour cette personne (même nom, ou mêmes mots dans un autre ordre) */
export function sanctionLe(liste, nomOuCle, jour) {
  const k = clePlanning(nomOuCle); const ks = cleSansOrdre(nomOuCle);
  return (liste || []).find((s) => s && (s.cle === k || cleSansOrdre(s.nom) === ks) && jour >= s.debut && (s.type === "licenciement" || jour <= s.fin)) || null;
}

/** Jours d'une mise à pied (pour la grille et les tests) */
export function joursDeMiseAPied(s) {
  const n = joursSanction(s);
  return Array.from({ length: n }, (_, i) => ajouterJours(s.debut, i));
}

/** État d'exécution d'une sanction validée à une date : a_venir | en_cours | terminee | null */
export function executionSanction(s, aujourdhui) {
  if (s?.statut !== "validee") return null;
  if (aujourdhui < s.debut) return "a_venir";
  if (s.type === "mise_a_pied" && aujourdhui > s.fin) return "terminee";
  return s.type === "blame" ? "terminee" : "en_cours";
}
export const LIBELLES_EXECUTION = { a_venir: "À venir", en_cours: "En cours", terminee: "Exécutée" };

/** Sanctions validées par personne (compteurs) */
export function compteursSanctions(liste, { annee } = {}) {
  const m = new Map();
  for (const s of liste || []) {
    if (s.statut !== "validee" || (annee && !String(s.debut).startsWith(annee))) continue;
    const k = s.personne?.cle || s.personne?.nom;
    const l = m.get(k) || { cle: k, nom: s.personne?.nom, blame: 0, mise_a_pied: 0, licenciement: 0, joursMiseAPied: 0 };
    l[s.type]++; l.joursMiseAPied += joursSanction(s);
    m.set(k, l);
  }
  return [...m.values()];
}

// ---------------------------------------------------------------- Blocage (décision de David du 10/11/2026)
// « Il faut bloquer toute opération en cas de sanction d'un chauffeur » : pendant une mise à pied validée (et à partir de
// la date d'effet d'un licenciement), aucune opération au nom de la personne : pointage, rations et frais de route,
// convois et journées de production, jours de travail au planning. Le blâme ne bloque rien.
/** entrees : [{ nom, date }] → personnes bloquées [{ nom, date, libelle }] (une ligne par personne) */
export function bloquesParSanction(liste, entrees) {
  const r = new Map();
  for (const e of entrees || []) {
    if (!e?.nom || !e?.date) continue;
    const s = sanctionLe(liste, e.nom, e.date);
    const k = clePlanning(e.nom);
    if (s && !r.has(k)) r.set(k, { nom: e.nom, date: e.date, libelle: s.libelle });
  }
  return [...r.values()];
}
export function texteBlocageSanction(bloques) {
  return `Opération bloquée : sanction validée par la Direction — ${bloques.map((b) => `${b.nom} (${b.libelle})`).join(" ; ")}.`;
}

/** Personnes et dates d'une demande de la Caisse concernées par le blocage : rations, plats, transport du personnel, frais de route */
export const TYPES_BLOQUES_PAR_SANCTION = ["ration", "repas", "transport", "transport_admin", "route"];
export function personnesSousSanction(v) {
  if (!TYPES_BLOQUES_PAR_SANCTION.includes(v?.type)) return [];
  const jour = (t) => (typeof t === "number" ? new Date(t).toISOString().slice(0, 10) : String(t || "").slice(0, 10));
  const date = jour(v.date) || new Date().toISOString().slice(0, 10);
  return [
    ...(v.lignes || []).filter((l) => l?.benef).map((l) => ({ nom: l.benef, date: jour(l.date) || date })),
    ...(v.lignes || []).filter((l) => l?.chauffeur).map((l) => ({ nom: l.chauffeur, date: jour(l.date) || date })),
    ...(v.groupe || []).filter((g) => g?.nom).map((g) => ({ nom: g.nom, date })),
    ...(v.beneficiaires || []).filter(Boolean).map((nom) => ({ nom, date })),
  ];
}
