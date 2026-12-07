// Historique des achats de pièces et liste des fournisseurs (rapport d'évolution du 15/10/2026, point 5).
// Calculés à partir des demandes : les demandes refusées ou annulées ne comptent pas.
import { norm } from "./outils.js";
import { enginDeLigne } from "./lignes.js";
import { etatDe } from "./etat.js";
import { estDemandeEntrainement } from "./entrainement.js";

const retenue = (d) => d && d.statut !== "refuse" && d.statut !== "annule" && !estDemandeEntrainement(d); // sites d'entraînement exclus (v376)

/** Une ligne par pièce achetée : { cle, nom, engin, qte, pu, mt, date, id, num, fournisseur, etat, paye } */
export function achatsDePieces(demandes = []) {
  const out = [];
  for (const d of demandes.filter(retenue)) {
    (d.lignes || []).forEach((l, i) => {
      const nom = String(l.piece?.nom || "").trim();
      if (!nom) return;
      out.push({
        cle: norm(nom), nom, engin: enginDeLigne(l) || "", qte: Number(l.piece.qte) || 0, pu: Number(l.piece.pu) || 0,
        mt: Math.round(Number(l.mt) || 0), date: d.date || "", id: d.id, num: d.num, ligne: i,
        fournisseur: String(d.fournisseur || "").trim(), etat: etatDe(d), paye: !!d.paiement,
      });
    });
  }
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/**
 * Historique par pièce : nombre d'achats, quantité, montant, engins concernés (avec le nombre d'achats par engin),
 * prix unitaires (dernier, plus bas, plus haut), fournisseurs, achats du plus récent au plus ancien.
 */
export const historiquePieces = (demandes = []) => grouperAchats(achatsDePieces(demandes));

/** Regroupe des achats (achatsDePieces, éventuellement filtrés) par pièce */
export function grouperAchats(achats = []) {
  const parPiece = new Map();
  for (const a of achats) {
    const p = parPiece.get(a.cle) || { cle: a.cle, nom: a.nom, achats: [] };
    p.achats.push(a);
    parPiece.set(a.cle, p);
  }
  return [...parPiece.values()].map((p) => {
    const engins = new Map();
    for (const a of p.achats) if (a.engin) engins.set(a.engin, (engins.get(a.engin) || 0) + 1);
    const prix = p.achats.map((a) => a.pu).filter((x) => x > 0);
    return {
      ...p,
      nombre: p.achats.length,
      quantite: p.achats.reduce((s, a) => s + a.qte, 0),
      montant: p.achats.reduce((s, a) => s + a.mt, 0),
      engins: [...engins.entries()].map(([engin, n]) => ({ engin, n })).sort((a, b) => b.n - a.n || a.engin.localeCompare(b.engin)),
      dernier: p.achats[0]?.date || "",
      dernierPrix: prix[0] || 0, prixMin: prix.length ? Math.min(...prix) : 0, prixMax: prix.length ? Math.max(...prix) : 0,
      fournisseurs: [...new Set(p.achats.map((a) => a.fournisseur).filter(Boolean))],
    };
  }).sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom));
}

/** Combien de fois cette pièce a déjà été achetée, et combien de fois pour cet engin */
export function dejaAchetee(demandes, nom, engin = "") {
  const cle = norm(nom);
  const achats = achatsDePieces(demandes).filter((a) => a.cle === cle);
  const cleEngin = (x) => norm(x).replace(/[^a-z0-9]/g, "");
  return { total: achats.length, pourEngin: engin ? achats.filter((a) => cleEngin(a.engin) === cleEngin(engin)).length : 0, achats };
}

/** Fournisseurs : nombre de demandes, montant engagé (validées ou en attente), montant payé, dernière demande */
export function listeFournisseurs(demandes = []) {
  const parNom = new Map();
  for (const d of demandes.filter(retenue)) {
    const nom = String(d.fournisseur || "").trim();
    if (!nom) continue;
    const cle = norm(nom);
    const f = parNom.get(cle) || { cle, nom, demandes: [], engage: 0, paye: 0, types: new Set(), sites: new Set() };
    f.demandes.push(d);
    f.engage += Math.round(Number(d.total) || 0);
    if (d.paiement) f.paye += Math.round(Number(d.total) || 0);
    if (d.typeNom) f.types.add(d.typeNom);
    for (const s of d.sites || [d.site]) if (s) f.sites.add(s);
    parNom.set(cle, f);
  }
  return [...parNom.values()].map((f) => ({
    ...f, nombre: f.demandes.length, types: [...f.types], sites: [...f.sites],
    demandes: f.demandes.sort((a, b) => String(b.date).localeCompare(String(a.date))),
    dernier: f.demandes.map((d) => d.date).sort().pop() || "",
  })).sort((a, b) => b.engage - a.engage || a.nom.localeCompare(b.nom));
}
