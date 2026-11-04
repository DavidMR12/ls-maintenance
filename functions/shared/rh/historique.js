// =============================================================
// Historique complet d'un collaborateur dans son dossier RH (demande transmise par David le 04/11/2026) :
// ses pointages (dates, sites), les sommes qu'il a reçues (rations, primes, avances…) et, bien à part, les dépenses
// qu'il a créées ou qui lui sont rattachées (carburant, pannes, pneus, pièces…). Lu dans les modules existants :
// aucune double saisie. Logique pure (lecture par functions/rh-dossiers.js).
//
// Règles :
//   - une personne est reconnue par son compte (uid) ou par son nom exact (sans accents ni casse) ;
//   - un lot de rations n'est JAMAIS attribué au superviseur bénéficiaire de la demande : chaque ligne va à la
//     personne nommée sur la ligne ; un paiement groupé va à chaque personne du groupe pour son montant ;
//   - une somme reçue n'est comptée que si la demande est payée (en une fois ou par acomptes) ;
//   - une demande qui est un versement à la personne n'apparaît pas aussi dans ses dépenses.
// =============================================================
import { cleNom } from "./dossiers.js";
import { totalDemande } from "../maintenance/pieces.js";

const cle = (nom) => cleNom(String(nom || "").split(" (")[0]);
const jour = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : "");
const msDe = (t) => (t == null ? null : typeof t === "number" ? t : typeof t.toMillis === "function" ? t.toMillis() : t._seconds != null ? t._seconds * 1000 : t.seconds != null ? t.seconds * 1000 : Date.parse(t) || null);
const entier = (n) => Math.round(Number(n) || 0);
const urlDe = (p) => (typeof p === "string" ? p : p?.url || null);

/** Situations du Pointage comptées comme journée de travail */
export const SITUATIONS_TRAVAIL = ["en_fonction_camion", "sans_camion", "mission", "mixte", "demi_journee"];

/** Demande de la Caisse payée (en une fois ou par acomptes) et non annulée */
export function demandePayee(d) {
  if (!d || d.annulation || d.statut === "refuse" || d.statut === "annule") return false;
  return !!d.paiement?.at || (Array.isArray(d.acomptes) && d.acomptes.length > 0);
}
const datePaiement = (d) => jour(d.paiement?.at) || jour((d.acomptes || []).map((a) => a.at).filter(Boolean).sort().pop()) || d.date || "";

/** Justificatifs d'une demande de la Caisse : photos à la création, pièce justificative, reçu de paiement */
export function justificatifsDemande(d) {
  const l = [];
  (d.photos || []).forEach((p) => { const url = urlDe(p); if (url) l.push({ libelle: p.label || "Photo", url }); });
  (d.proformas || []).forEach((p) => { const url = urlDe(p); if (url) l.push({ libelle: "Proforma", url }); });
  if (urlDe(d.justificatif?.photo)) l.push({ libelle: "Pièce justificative", url: urlDe(d.justificatif.photo) });
  if (urlDe(d.paiement?.photo)) l.push({ libelle: "Reçu de paiement", url: urlDe(d.paiement.photo) });
  return l;
}
const etatCaisse = (d) => (d.annulation ? "Annulée" : d.statut === "refuse" ? "Refusée" : demandePayee(d) ? "Payée" : d.statut === "valide" ? "Validée, à payer" : "En validation");

/**
 * @param personne { nom, uid, autresNoms? }
 * @param sources  { jours (pointage_jours), demandes (Caisse), entries (pannes, pneus, réparations), mntDemandes (pièces) }
 * @returns { pointages, versements, depenses, totaux }
 */
export function historiqueSalarie(personne, { jours = [], demandes = [], entries = [], mntDemandes = [] } = {}) {
  const noms = new Set([personne?.nom, ...(personne?.autresNoms || [])].map(cle).filter(Boolean));
  const uid = personne?.uid || null;
  const estLui = (nom) => noms.has(cle(nom));

  // ---- Pointages (une ligne par journée)
  const pointages = jours.filter((j) => j?.date && ((uid && j.uid === uid) || estLui(j.nom)))
    .map((j) => ({ id: j.id || `${j.cle}_${j.date}`, date: j.date, site: j.site || j.affectationOps?.siteAffecte || "", situation: j.situation || "",
      travail: SITUATIONS_TRAVAIL.includes(j.situation), vehicule: j.vehicule || "", etat: j.etat || j.statut || "", assiste: !!j.assiste }))
    .sort((a, b) => b.date.localeCompare(a.date));

  // ---- Sommes reçues
  const versements = [];
  const versees = new Set();
  for (const d of demandes) {
    if (!demandePayee(d)) continue;
    const base = { demande: d.id, num: d.num || "", nature: d.typeNom || d.type || "", mode: d.paiement?.mode || d.mode || "", datePaiement: datePaiement(d), site: d.site || "" };
    let trouve = false;
    if (Array.isArray(d.groupe) && d.groupe.length) {
      d.groupe.forEach((p, i) => { if (estLui(p.nom)) { trouve = true; versements.push({ ...base, id: `${d.id}_g${i}`, date: d.date || base.datePaiement, libelle: p.lib || d.objet || base.nature, montant: entier(p.montant) }); } });
    } else if (d.type === "ration" || d.type === "transport_admin") {
      // Lignes nominatives (jamais au superviseur bénéficiaire de la demande)
      (d.lignes || []).forEach((l, i) => { if (estLui(l.benef)) { trouve = true; versements.push({ ...base, id: `${d.id}_l${i}`, date: l.date || d.date || base.datePaiement, libelle: l.lib || base.nature, montant: entier(l.mt) }); } });
    } else if (estLui(d.benef)) {
      trouve = true;
      versements.push({ ...base, id: d.id, date: d.date || base.datePaiement, libelle: d.objet || base.nature, montant: entier(d.total ?? d.montant) });
    }
    if (trouve) versees.add(d.id);
  }
  versements.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  // ---- Dépenses créées ou rattachées
  const depenses = [];
  for (const d of demandes) {
    if (versees.has(d.id) || d.annulation) continue;
    const cree = (uid && d.demandeur?.uid === uid) || (!d.demandeur?.uid && estLui(d.demandeur?.nom));
    const carburant = (d.lignes || []).filter((l) => estLui(l.chauffeur));
    if (!cree && !carburant.length) continue;
    depenses.push({ id: `caisse_${d.id}`, source: "Caisse", lien: cree ? "Créée" : "Chauffeur bénéficiaire", num: d.num || "", date: d.date || jour(msDe(d.createdAt)),
      nature: d.typeNom || d.type || "", motif: d.objet || d.cause || (d.lignes || []).map((l) => l.lib).filter(Boolean).slice(0, 3).join(" · "),
      camion: d.camion || "", site: d.site || "", etat: etatCaisse(d),
      montant: cree ? entier(d.total ?? d.montant) : carburant.reduce((s, l) => s + entier(l.mt), 0), justificatifs: justificatifsDemande(d) });
  }
  const TYPES_MNT = { panne: "Panne", incident_pneu: "Incident de pneu", reparation: "Réparation" };
  for (const e of entries) {
    if (!TYPES_MNT[e?.type] || e.doublon_de || !estLui(e.chauffeur_nom)) continue;
    const at = msDe(e.type === "incident_pneu" ? e.date_incident || e.ts : e.ts);
    depenses.push({ id: `mnt_${e.id}`, source: "Maintenance", lien: "Chauffeur présent", num: e.ot_numero || "", date: jour(at), nature: TYPES_MNT[e.type],
      motif: [e.incident_type, e.description].filter(Boolean).join(" · "), camion: e.camion || "", site: e.site || "", etat: e.statut || "",
      montant: e.cout_incident != null && e.cout_incident !== "" ? entier(e.cout_incident) : null, justificatifs: e.photoURL ? [{ libelle: "Photo", url: e.photoURL }] : [] });
  }
  // Demande de pièces déjà passée à la Caisse et listée ci-dessus : pas deux fois
  const dejaCaisse = new Set(depenses.filter((x) => x.source === "Caisse").map((x) => x.id.slice(7)));
  for (const m of mntDemandes) {
    const cree = uid && m.demandeur?.uid === uid;
    if ((!cree && !estLui(m.chauffeur)) || (m.caisseId && dejaCaisse.has(m.caisseId))) continue;
    const lignes = m.lignes || [];
    const total = totalDemande(m);
    depenses.push({ id: `pieces_${m.id}`, source: "Pièces (Maintenance)", lien: cree ? "Créée" : "Chauffeur présent", num: m.num || m.numero || "",
      date: m.date || jour(msDe(m.createdAt || m.creeLe)), nature: m.typeDemande === "prestation" ? "Prestation" : "Demande de pièces",
      motif: m.motif || lignes.map((l) => l.designation || l.lib).filter(Boolean).slice(0, 3).join(" · "), camion: m.immat || "", site: m.site || "", etat: m.statut || "",
      montant: total || null, justificatifs: lignes.flatMap((l) => (l.photos || []).map(urlDe).filter(Boolean).map((url) => ({ libelle: "Photo de la pièce", url }))) });
  }
  depenses.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return {
    pointages, versements, depenses,
    totaux: {
      journees: pointages.length, travail: pointages.filter((p) => p.travail).length, sites: [...new Set(pointages.map((p) => p.site).filter(Boolean))],
      verse: versements.reduce((s, v) => s + v.montant, 0), depenses: depenses.reduce((s, x) => s + (x.montant || 0), 0),
    },
  };
}
