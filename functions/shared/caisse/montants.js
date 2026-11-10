// Calcul des montants d'une demande : lignes, frais de transfert, total.
import { formatF } from "./outils.js";

const MOBILE_MONEY = /mobile|wave|orange|mtn|moov/i;

/** Le mode de paiement est-il du mobile money (frais de transfert, numéro obligatoire) ? */
export const estMobileMoney = (mode) => MOBILE_MONEY.test(String(mode || ""));

// Rations : paiement par Wave seulement (décision de David du 10/11/2026 : toutes les rations se paient par Wave)
// Frais de route : comme les rations (David, 10/11/2026)
export const TYPES_WAVE_SEUL = ["ration", "route"];
export const MESSAGE_RATION_WAVE = "Les rations et les frais de route se paient uniquement par Wave (mobile money).";
/** Modes de paiement proposés pour une nature de demande */
export function modesPermis(type, modes = []) {
  if (!TYPES_WAVE_SEUL.includes(type)) return modes;
  const m = (modes || []).filter(estMobileMoney);
  return m.length ? m : modes;
}
/** Mode retenu : celui choisi s'il est permis, sinon le premier mode permis */
export function modeImpose(type, mode, modes = []) {
  const p = modesPermis(type, modes);
  return p.includes(mode) ? mode : p[0] || mode;
}
/** Le mode est-il permis pour cette nature de demande ? */
export const modePermis = (type, mode) => !TYPES_WAVE_SEUL.includes(type) || estMobileMoney(mode);

/** Ligne « pièce » : libellé descriptif et montant = arrondi(quantité × prix unitaire) */
export function lignePiece(piece) {
  const p = {
    fam: piece.fam || "", nom: piece.nom || "", pos: piece.pos || "", spec: piece.spec || "",
    ref: String(piece.ref || "").toUpperCase(), qual: piece.qual || "",
    qte: Number(piece.qte) || 0, pu: Number(piece.pu) || 0,
    engin: String(piece.engin || "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 40),
  };
  const lib = `${p.qte} × ${p.nom || "pièce à préciser"}`
    + (p.spec ? ` · ${p.spec}` : "")
    + (p.ref ? ` · réf. ${p.ref}` : "")
    + (p.pos ? ` · localisation de la pièce : ${p.pos}` : "")
    + ` · ${p.qual} · PU ${formatF(p.pu)}`;
  return { lib, mt: Math.round(p.qte * p.pu), piece: p };
}

/**
 * Totaux d'une demande.
 * montant = somme des lignes ; frais = arrondi(montant × fraisPct %) en mobile money, sinon 0.
 */
export function calculerTotaux(lignes, mode, fraisPct) {
  const montant = (lignes || []).reduce((s, l) => s + (Math.round(Number(l.mt)) || 0), 0);
  const pct = Number(fraisPct) || 0;
  const frais = estMobileMoney(mode) ? Math.round((montant * pct) / 100) : 0;
  return { montant, frais, total: montant + frais };
}
