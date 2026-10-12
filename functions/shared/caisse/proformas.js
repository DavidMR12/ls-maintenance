// Proformas des demandes du service Maintenance (cahier SAF du 12/10/2026, point 3).
// Plusieurs proformas (PDF, JPG ou PNG), chacune avec son fournisseur et son montant, l'une d'elles
// « retenue » ; à défaut, la case « Demande faite sans proforma » avec un motif. Au-delà de 50 000 FCFA,
// un bandeau rouge attire l'attention, sans rien bloquer.
import { formatF } from "./outils.js";

export const SEUIL_ALERTE_MAINTENANCE = 50000;
export const COULEUR_ALERTE_MAINTENANCE = "#C00000";
export const TEXTE_ALERTE_MAINTENANCE = "Achat maintenance > 50 000 FCFA – vérifier les proformas";
export const MESSAGE_SANS_PROFORMA = "Joindre une proforma ou cocher « Demande faite sans proforma »";
export const MAX_PROFORMAS = 50;

/** Demande émise par le service Maintenance (pièces, réparations, prestations) */
export const estDemandeMaintenance = (d) => d?.service === "Maintenance";

/** Bandeau rouge : demande de maintenance strictement supérieure à 50 000 FCFA */
export const alerteAchatMaintenance = (d) => estDemandeMaintenance(d) && (Number(d.total) || 0) > SEUIL_ALERTE_MAINTENANCE;

/**
 * Proformas nettoyées : fournisseur, montant entier, une seule retenue (la première cochée).
 * Les références de fichier (path, url) sont vérifiées par le serveur avant d'arriver ici.
 */
export function nettoyerProformas(liste) {
  let retenue = false;
  return (Array.isArray(liste) ? liste : []).filter((p) => p && p.url).slice(0, MAX_PROFORMAS).map((p) => {
    const r = !!p.retenue && !retenue;
    if (r) retenue = true;
    return {
      id: String(p.id || ""), label: "Proforma", at: Number(p.at) || 0, path: String(p.path || ""), url: String(p.url),
      nom: String(p.nom || "").slice(0, 120), pdf: !!p.pdf,
      fournisseur: String(p.fournisseur || "").replace(/\s+/g, " ").trim().slice(0, 120),
      montant: Math.round(Number(p.montant) || 0), retenue: r,
    };
  });
}

/** Proforma retenue (ou null) */
export const proformaRetenue = (d) => (d?.proformas || []).find((p) => p.retenue) || null;

/** Contrôles des proformas d'une demande de maintenance (ajoutés à controlerDemande) */
export function controlerProformas(v, { ok, ko, warn }) {
  if (!estDemandeMaintenance(v)) return;
  const proformas = Array.isArray(v.proformas) ? v.proformas : [];
  if (!proformas.length) {
    if (!v.sansProforma) { ko(MESSAGE_SANS_PROFORMA); return; }
    String(v.motifSansProforma || "").trim().length >= 4
      ? warn(`Demande faite sans proforma : ${String(v.motifSansProforma).trim()}`)
      : ko("Indiquer le motif de la demande faite sans proforma");
    return;
  }
  let bon = true;
  proformas.forEach((p, i) => {
    const n = `Proforma ${i + 1}`;
    if (String(p.fournisseur || "").trim().length < 2) { ko(`${n} : fournisseur obligatoire`); bon = false; }
    if (!(Number(p.montant) > 0)) { ko(`${n} : montant obligatoire`); bon = false; }
  });
  const r = proformas.find((p) => p.retenue);
  if (!r) { ko("Indiquer la proforma retenue"); return; }
  if (bon) ok(`Proformas : ${proformas.length} · retenue : ${r.fournisseur} (${formatF(r.montant)})`);
  if (r.montant && v.montant && Math.round(r.montant) !== Math.round(v.montant)) {
    warn(`Montant de la proforma retenue (${formatF(r.montant)}) différent du montant demandé (${formatF(v.montant)})`);
  }
  if (proformas.length === 1 && alerteAchatMaintenance(v)) warn("Une seule proforma au-delà de 50 000 FCFA : comparer si possible");
}
