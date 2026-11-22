// =============================================================
// Correction et suppression d'un pointage (demande de David du 22/11/2026 : « les superviseurs se trompent parfois
// de pointage ») : réservées à la RAF, à la Direction et au support technique, toujours avec un motif.
// Logique pure, partagée par l'application et le serveur (functions/pointage.js).
// =============================================================
import { situationDe, MOTIFS_SANS_CAMION } from "./index.js";

/** Rôles Caisse autorisés (plus le compte support) */
export const ROLES_CORRECTION_POINTAGE = ["RAF", "DG"];
/** `u` = { role (rôle Caisse), support } */
export const peutCorrigerPointage = (u) => !!u && (u.support === true || ROLES_CORRECTION_POINTAGE.includes(u.role));

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nombre = (x) => (x === "" || x == null ? "" : Number(x));
const montrer = (x) => (x === "" || x == null ? "—" : String(x));

/**
 * Nouvelle version d'une journée à partir de la saisie de correction `v`
 * { situation, site, vehicule, compteur, unite, motifSansCamion, lieu, commentaire, compteurFin }.
 * Renvoie { erreurs, maj (champs à écrire), champs [{ libelle, avant, apres }], sansSoir }.
 */
export function correctionPointage(j, v = {}, sites = []) {
  const erreurs = [];
  const s = situationDe(v.situation);
  if (!s) erreurs.push("Choisissez la situation.");
  const site = texte(v.site, 80);
  if (s?.surSite && !site) erreurs.push("Indiquez le site.");
  if (site && sites.length && !sites.includes(site)) erreurs.push("Site inconnu.");
  const details = {};
  if (s?.vehicule) {
    details.vehicule = texte(v.vehicule, 40).toUpperCase();
    details.compteur = nombre(v.compteur);
    details.unite = v.unite === "h" ? "h" : "km";
    if (!details.vehicule) erreurs.push("Indiquez le camion ou l'engin.");
    if (details.compteur !== "" && (!Number.isFinite(details.compteur) || details.compteur < 0)) erreurs.push("Compteur du matin invalide.");
  }
  if (s?.motif) details.motif = MOTIFS_SANS_CAMION.includes(v.motifSansCamion) ? v.motifSansCamion : "";
  if (s?.lieu) details.lieu = texte(v.lieu, 120);
  if (s?.commentaire || texte(v.commentaire, 300)) details.commentaire = texte(v.commentaire, 300);
  if (s?.commentaire && !details.commentaire) erreurs.push("Précisez la situation.");
  const avecSoir = !!(s?.soir && j?.soir?.etat === "declaree" && s?.vehicule && j?.soir?.compteurFin != null);
  const compteurFin = avecSoir ? nombre(v.compteurFin) : null;
  if (avecSoir) {
    if (compteurFin === "" || !Number.isFinite(compteurFin) || compteurFin < 0) erreurs.push("Indiquez le compteur de fin de journée.");
    else if (details.compteur !== "" && Number.isFinite(details.compteur) && compteurFin < details.compteur && !j?.soir?.changement) {
      erreurs.push("Le compteur du soir ne peut pas être inférieur à celui du matin.");
    }
  }

  // Champs changés, pour l'historique
  const d0 = j?.details || {};
  const champs = [];
  const comparer = (libelle, avant, apres) => { if (montrer(avant) !== montrer(apres)) champs.push({ libelle, avant: montrer(avant), apres: montrer(apres) }); };
  comparer("Situation", situationDe(j?.situation)?.court || j?.situation, s?.court || v.situation);
  comparer("Site", j?.site, site);
  comparer("Camion / engin", d0.vehicule, details.vehicule);
  comparer("Compteur du matin", d0.compteur, details.compteur);
  comparer("Motif sans camion", d0.motif, details.motif);
  comparer("Lieu", d0.lieu, details.lieu);
  comparer("Précision", d0.commentaire, details.commentaire);
  if (avecSoir) comparer("Compteur du soir", j?.soir?.compteurFin, compteurFin);
  if (!erreurs.length && !champs.length) erreurs.push("Aucun changement.");

  const maj = { situation: s?.k || "", site, details, ...(avecSoir ? { "soir.compteurFin": compteurFin } : {}) };
  // Situation sans fin de journée (malade, congé) : l'ancienne fin de journée n'a plus lieu d'être
  const sansSoir = !!(s && !s.soir && j?.soir);
  return { erreurs, maj, champs, sansSoir };
}

/** Une journée engagée dans un lot de rations non libéré ne change ni de situation ni de site, et ne se supprime pas */
export function bloqueParRations(droit, champs = null) {
  if (!droit || droit.libere) return "";
  if (champs && !champs.some((c) => ["Situation", "Site"].includes(c.libelle))) return "";
  return `Journée déjà comprise dans un lot de rations${droit.lot ? ` (${droit.lot})` : ""} : rejeter ou annuler la demande de rations d'abord, ou clôturer la remise.`;
}

/** Texte de l'historique : « Situation : Repos → Avec camion ; Site : A → B » */
export const resumeCorrection = (champs = []) => champs.map((c) => `${c.libelle} : ${c.avant} → ${c.apres}`).join(" ; ");
