// =============================================================
// Module Maintenance V5 — lot M1 (cahier intégral V5.0 du 17/10/2026, §2, §6–§10, §17–§18, §20) : état principal
// unique de chaque matériel, épisodes d'immobilisation, journal quotidien, preuves photo non bloquantes, tableau de
// disponibilité et activité de saisie sur 24 h. Aucune dépendance Firebase (application et Cloud Functions).
// Réponses de David (17/10/2026) : la Maintenance est la seule source de l'état technique (les Opérations
// l'affichent) ; le site d'un matériel est celui des affectations des Opérations ; les superviseurs Maintenance sont les
// superviseurs de site des Opérations ; le retour en service exige DEUX attestations (superviseur du site et
// responsable Maintenance) ; fonctionnement hors connexion conservé ; notifications push actuelles.
// =============================================================

const HEURE = 3600000;
const JOUR = 24 * HEURE;
export const jourDe = (ms) => new Date(Number(ms)).toISOString().slice(0, 10); // Africa/Abidjan = UTC
export const cleMateriel = (immat) => String(immat || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// ---------------------------------------------------------------- États principaux (§7)
export const ETATS = {
  operationnel: { nom: "Opérationnel", dispo: "oui", couleur: "#00B050" },
  // Formation du 19/10/2026 (point 7) : journée de repos, travail suspendu (ni opérationnel ni indisponible)
  repos: { nom: "En repos", dispo: "repos", couleur: "#8E7CC3" },
  entretien: { nom: "En entretien", dispo: "non", couleur: "#2F75B5" },
  panne: { nom: "En panne", dispo: "non", couleur: "#C00000" },
  attente_piece: { nom: "En attente de pièce", dispo: "non", couleur: "#ED7D31" },
  lavage: { nom: "Au lavage", dispo: "non", couleur: "#5B9BD5" },
  arret: { nom: "À l'arrêt complet", dispo: "non", couleur: "#7F7F7F" },
  a_confirmer: { nom: "À confirmer", dispo: "inconnu", couleur: "#FFC000" },
};
export const ORDRE_ETATS = ["operationnel", "repos", "entretien", "panne", "attente_piece", "lavage", "arret", "a_confirmer"];
export const estIndisponible = (etat) => ETATS[etat]?.dispo === "non";
/** Créneau miroir dans les Opérations (états camions) : la Maintenance est la source, les Opérations s'en servent */
export const ETAT_OPERATIONS = { entretien: "maintenance", panne: "panne", attente_piece: "panne", lavage: "lavage", arret: "arret" };
/** Sans confirmation depuis plus de 48 h : affiché « À confirmer », jamais opérationnel par supposition (ETAT-07) */
export const DELAI_CONFIRMATION_H = 48;

/** État affiché d'un matériel à un instant : l'état enregistré, sauf « opérationnel » non confirmé récemment */
export function etatAffiche(m, maintenant = Date.now()) {
  if (!m?.etat) return "a_confirmer";
  if (m.etat === "operationnel" && (!m.confirmeLe || maintenant - m.confirmeLe > DELAI_CONFIRMATION_H * HEURE)) return "a_confirmer";
  return m.etat;
}

/**
 * Changement d'état demandé (journal, panne, accident, entretien…) : renvoie le nouvel état enregistré, l'événement
 * d'historique et la notification à envoyer, ou une erreur.
 * - opérationnel / à confirmer → indisponible : nouvel épisode d'immobilisation (début = heure réelle), notification
 *   « indisponibilité » (Opérations + DG) ;
 * - indisponible → autre indisponibilité : même épisode, date de début conservée (ETAT-05), notification « mise à
 *   jour » seulement si l'état change ;
 * - indisponible → opérationnel : jamais directement, seulement par le retour en service attesté (deux visas) ;
 * - même état confirmé : simple confirmation (pas d'événement, pas de notification : ALR-02).
 */
/** Épisode qui exige la remise en service attestée : il a connu une panne, une attente de pièce ou un arrêt complet */
export const RETOUR_ATTESTE = ["panne", "attente_piece", "arret"];
export const exigeAttestations = (m) => RETOUR_ATTESTE.includes(m?.etat) || (m?.episode?.motifs || []).some((x) => RETOUR_ATTESTE.includes(x.etat));

export function appliquerEtat(m, { etat, at, motif = "", source, par }) {
  if (!ETATS[etat]) throw new Error("État inconnu.");
  const avant = m?.etat || "a_confirmer";
  const now = at;
  if (avant === etat) return { materiel: { ...m, confirmeLe: now, confirmePar: par }, evenement: null, notification: null };
  if (estIndisponible(avant) && etat === "operationnel") {
    // Fin d'un lavage ou d'un entretien seul : directe ; après panne, attente de pièce ou arrêt : deux attestations
    if (exigeAttestations(m)) throw new Error("Remise en service : attestations du superviseur du site et du responsable Maintenance requises.");
    const episode = m.episode ? { ...m.episode, fin: now } : null;
    return { materiel: { ...m, etat, depuis: now, motif: motif || "Fin d'entretien / lavage", episode: null, dernierEpisode: episode, retour: null, confirmeLe: now, confirmePar: par },
      evenement: { de: avant, vers: etat, effectifLe: now, source, par, motif }, notification: "retour", episodeClos: episode };
  }
  const evenement = { de: avant, vers: etat, effectifLe: now, source, par, motif };
  const ouvre = estIndisponible(etat) && !estIndisponible(avant);
  const episode = ouvre ? { id: `${cleMateriel(m?.immat)}_${now}`, debut: now, motifs: [{ etat, at: now, motif }] }
    : estIndisponible(etat) ? { ...m.episode, motifs: [...(m.episode?.motifs || []), { etat, at: now, motif }] } : m?.episode || null;
  return {
    materiel: { ...m, etat, depuis: now, motif, episode, retour: null, confirmeLe: now, confirmePar: par },
    evenement,
    notification: ouvre ? "indisponibilite" : estIndisponible(etat) ? "mise_a_jour" : null,
  };
}

/**
 * Attestation de remise en service : le superviseur du site et le responsable Maintenance attestent chacun (essai,
 * contrôle) ; au second visa le matériel redevient opérationnel, l'épisode est clos et Opérations / DG sont prévenus.
 */
export function attesterRetour(m, { role, par, at, note = "" }) {
  if (!estIndisponible(m?.etat)) throw new Error("Ce matériel n'est pas immobilisé.");
  if (!["superviseur", "responsable"].includes(role)) throw new Error("Attestation réservée au superviseur du site et au responsable Maintenance.");
  const retour = { ...(m.retour || {}) };
  if (retour[role]) throw new Error("Cette attestation est déjà donnée.");
  const autre = role === "superviseur" ? "responsable" : "superviseur";
  if (retour[autre]?.par?.uid && retour[autre].par.uid === par.uid) throw new Error("Les deux attestations doivent venir de deux personnes différentes.");
  retour[role] = { par, at, note };
  if (!retour[autre]) return { materiel: { ...m, retour }, termine: false };
  const episode = m.episode ? { ...m.episode, fin: at } : null;
  return {
    materiel: { ...m, etat: "operationnel", depuis: at, motif: "Remise en service attestée", retour, episode: null, dernierEpisode: episode, confirmeLe: at, confirmePar: par },
    evenement: { de: m.etat, vers: "operationnel", effectifLe: at, source: "retour_service", par, motif: "Remise en service attestée" },
    episodeClos: episode,
    termine: true,
  };
}

/** Durée d'un épisode : heures exactes et jours calendaires inclusifs (J1 le jour du début) */
export function dureeImmobilisation(debut, fin = Date.now()) {
  const ms = Math.max(0, fin - debut);
  const j = Math.round((Date.parse(`${jourDe(fin)}T00:00:00Z`) - Date.parse(`${jourDe(debut)}T00:00:00Z`)) / JOUR) + 1;
  return { heures: Math.floor(ms / HEURE), minutes: Math.floor((ms % HEURE) / 60000), jour: j, libelle: `J${j} · ${Math.floor(ms / HEURE)} h ${String(Math.floor((ms % HEURE) / 60000)).padStart(2, "0")}` };
}
/** Panne > 48 h : durée réelle strictement supérieure (pas « J3 ») */
export const plusDe48h = (debut, maintenant = Date.now()) => maintenant - debut > 48 * HEURE;

// ---------------------------------------------------------------- Preuves photographiques (§10)
export const TYPES_A_PHOTO = ["panne", "accident", "incident_pneu"];
export const SEUIL_PHOTO_H = 168;
const aUnePhoto = (e) => !!(e.photoURL || (Array.isArray(e.photos) && e.photos.length));
/**
 * Statut des photos d'un dossier : complet, orange (moins de 168 h sans photo), rouge (dès 168 h, à la seconde),
 * régularisé (photo arrivée après escalade). T0 = création serveur du dossier, jamais réinitialisé.
 */
export function statutPhotos(e, maintenant = Date.now()) {
  if (!TYPES_A_PHOTO.includes(e?.type)) return null;
  const t0 = e.t0 ?? null;
  if (aUnePhoto(e)) return e.photoRouge ? "regularise" : "complet";
  if (t0 == null) return "orange";
  return maintenant - t0 >= SEUIL_PHOTO_H * HEURE ? "rouge" : "orange";
}
export const LIBELLES_PHOTO = { complet: "Photos complètes", orange: "Photos à compléter", rouge: "Photos manquantes - retard critique", regularise: "Régularisé" };

// ---------------------------------------------------------------- Accidents / incidents (§9)
export const TYPES_ACCIDENT = {
  accident: "Accident", accrochage: "Accrochage", collision: "Collision", renversement: "Renversement", choc: "Choc", incendie: "Incendie",
  fuite: "Fuite", deterioration: "Détérioration", quasi_accident: "Quasi-accident", pneu: "Pneu", autre: "Autre",
};
export const GRAVITES = { faible: "Faible", moyenne: "Moyenne", grave: "Grave", critique: "Critique" };

// ---------------------------------------------------------------- Diagnostic guidé (§8)
export const SYSTEMES = {
  moteur: ["Bloc moteur", "Alimentation / carburant", "Refroidissement", "Lubrification", "Échappement / turbo", "Courroies"],
  transmission: ["Embrayage", "Boîte de vitesses", "Arbre / cardan", "Pont / différentiel"],
  freinage: ["Freins de service", "Frein de parc", "Circuit d'air", "ABS / EBS"],
  direction: ["Boîtier / crémaillère", "Pompe de direction", "Rotules / biellettes"],
  suspension: ["Ressorts / lames", "Amortisseurs", "Coussins d'air", "Essieux"],
  electricite: ["Batterie / charge", "Démarrage", "Éclairage / signalisation", "Faisceaux", "Électronique / capteurs"],
  hydraulique: ["Pompe", "Vérins", "Flexibles / raccords", "Distributeur"],
  pneumatiques: ["Pneu", "Jante", "Moyeu / roulement"],
  carrosserie: ["Cabine", "Benne / plateau", "Châssis", "Vitrage"],
  autre: ["Autre"],
};
export const NOMS_SYSTEMES = { moteur: "Moteur", transmission: "Transmission", freinage: "Freinage", direction: "Direction", suspension: "Suspension",
  electricite: "Électricité", hydraulique: "Hydraulique", pneumatiques: "Pneumatiques", carrosserie: "Carrosserie / châssis", autre: "Autre" };
/** Diagnostic à compléter : système, sous-système et symptôme manquants */
export const diagnosticComplet = (e) => !!(e?.diag_systeme && e?.diag_sous_systeme && String(e?.diag_symptome || "").trim());

// ---------------------------------------------------------------- Journal quotidien (§6)
/**
 * Contrôle d'un journal avant signature : chaque matériel du site confirmé (même état OUI, ou nouvel état + motif),
 * équipe confirmée, récapitulatif lu. Renvoie la liste des problèmes (vide = signable).
 */
export function controlerJournal(j) {
  const pb = [];
  if (!j?.site) pb.push("Choisir le site.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(j?.date || ""))) pb.push("Date du journal invalide.");
  for (const l of j?.lignes || []) {
    if (l.confirme == null) pb.push(`${l.immat} : confirmer l'état (même état aujourd'hui ? oui / non).`);
    else if (l.confirme === false) {
      if (!ETATS[l.nouveau] || l.nouveau === l.ancien) pb.push(`${l.immat} : choisir le nouvel état.`);
      else if (String(l.motif || "").trim().length < 3 && l.nouveau !== "operationnel") pb.push(`${l.immat} : indiquer le motif du changement.`);
      else if (l.nouveau === "operationnel" && RETOUR_ATTESTE.includes(l.ancien)) pb.push(`${l.immat} : la remise en service passe par les deux attestations (superviseur et responsable Maintenance).`);
    }
  }
  if (!j?.equipeConfirmee) pb.push("Confirmer l'équipe du jour.");
  if (!j?.recapLu) pb.push("Relire le récapitulatif avant de signer.");
  return pb;
}
/** Récapitulatif d'un journal : nombre par état (après confirmation), sans double comptage */
export function recapJournal(lignes = []) {
  const r = Object.fromEntries(ORDRE_ETATS.map((e) => [e, 0]));
  for (const l of lignes) r[l.confirme === false ? l.nouveau : l.ancien || "a_confirmer"] = (r[l.confirme === false ? l.nouveau : l.ancien || "a_confirmer"] || 0) + 1;
  return r;
}

// ---------------------------------------------------------------- Tableau de disponibilité (§17)
/**
 * Comptage par site : chaque matériel compté une fois, sur son seul site, dans un seul état principal (la somme des états
 * = total du site) ; HORS SITE séparé ; filtre camions / engins.
 */
export function tableauDisponibilite(materiels, { site = "", categorie = "", maintenant = Date.now() } = {}) {
  const parSite = new Map();
  for (const m of materiels) {
    if (categorie && m.categorie !== categorie) continue;
    const s = m.site || "Non affecté";
    if (site && s !== site) continue;
    if (!parSite.has(s)) parSite.set(s, { site: s, total: 0, sousTraitants: 0, etats: Object.fromEntries(ORDRE_ETATS.map((e) => [e, 0])), pannesActives: 0, attentePanne: 0, plus48: 0, materiels: [] });
    const x = parSite.get(s);
    const etat = etatAffiche(m, maintenant);
    x.total++; x.etats[etat]++; if (m.sousTraitant) x.sousTraitants++; x.materiels.push({ ...m, etatAffiche: etat });
    if (m.panneActive) x.pannesActives++;
    if (etat === "attente_piece" && m.panneActive) x.attentePanne++;
    if (m.episode?.debut && estIndisponible(etat) && plusDe48h(m.episode.debut, maintenant)) x.plus48++;
  }
  return [...parSite.values()].map((x) => ({ ...x, taux: x.total ? Math.round((x.etats.operationnel / x.total) * 1000) / 10 : 0 }))
    .sort((a, b) => (a.site === "Hors site") - (b.site === "Hors site") || a.site.localeCompare(b.site));
}

// ---------------------------------------------------------------- Activité de saisie sur 24 h (§18)
/**
 * Événements métier des 24 dernières heures d'un site : créations, mises à jour validées, confirmations RAS (journal
 * signé sans changement), matériels distincts, dernière saisie. Ouvrir ou préremplir une page ne compte jamais.
 * `evenements` : [{ site, at, nature: "creation" | "mise_a_jour" | "ras", materiel, cle }] (cle = anti-double comptage).
 */
export function activite24h(evenements, site, maintenant = Date.now()) {
  const l = evenements.filter((e) => e.site === site && e.at > maintenant - JOUR && e.at <= maintenant);
  const vus = new Set(); const uniques = [];
  for (const e of l) { const k = e.cle || `${e.nature}_${e.materiel}_${e.at}`; if (!vus.has(k)) { vus.add(k); uniques.push(e); } }
  const n = (nat) => uniques.filter((e) => e.nature === nat).length;
  return { creations: n("creation"), misesAJour: n("mise_a_jour"), ras: n("ras"), total: uniques.length,
    materiels: new Set(uniques.map((e) => e.materiel).filter(Boolean)).size, derniere: uniques.length ? Math.max(...uniques.map((e) => e.at)) : null };
}
