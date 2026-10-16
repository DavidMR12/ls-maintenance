// Calcul des montants d'une demande : lignes, frais de transfert, total.
import { formatF } from "./outils.js";

const MOBILE_MONEY = /mobile|wave|orange|mtn|moov/i;

/** Le mode de paiement est-il du mobile money (frais de transfert, numéro obligatoire) ? */
export const estMobileMoney = (mode) => MOBILE_MONEY.test(String(mode || ""));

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
