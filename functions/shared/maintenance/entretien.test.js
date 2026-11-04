// Entretien ≠ panne (demande du service Maintenance du 04/11/2026)
import { describe, it, expect } from "vitest";
import { categorieAchat, ressembleEntretien, origineApresLien, controlerTicketSoumission, piecesEtCoutsTicket } from "./tickets.js";
import { coutsPieces } from "./stock-pose.js";
import { indicateursSite } from "./rapports.js";

const ticket = { id: "t1", numero: "PAN-2026-11-0001", type: "panne", site: "Tongon", immat: "443WWCI01" };
const ligne = (designation, qte, pu) => ({ designation, qte, pu });
const NOW = Date.parse("2026-11-04T12:00:00Z");

describe("achats d'entretien séparés des pannes", () => {
  it("catégorie d'un achat : entretien prime sur un ancien ticket de panne", () => {
    expect(categorieAchat({ origine: "entretien", ticket })).toBe("entretien");
    expect(categorieAchat({ origine: "panne", motifSansTicket: { code: "preventif" } })).toBe("entretien");
    expect(categorieAchat({ ticket, origine: "panne" })).toBe("panne");
    expect(categorieAchat({ origine: "autre", motifSansTicket: { code: "stock" } })).toBe("autre");
    expect(ressembleEntretien({ lignes: [ligne("Filtre à huile", 1, 1)] })).toBe(true);
    expect(ressembleEntretien({ lignes: [ligne("Disque d'embrayage", 1, 1)] })).toBe(false);
  });
  it("saisie : un entretien ne se rattache pas à un ticket de panne", () => {
    expect(controlerTicketSoumission({ origine: "preventif", ticket })[0]).toMatch(/entretien préventif/);
    expect(controlerTicketSoumission({ origine: "panne", motifSansTicket: { code: "preventif" } })[0]).toMatch(/origine Entretien/);
    expect(controlerTicketSoumission({ origine: "entretien", motifSansTicket: { code: "preventif", precision: "" } })).toEqual([]);
  });
  it("origine après un changement de lien (reclassement)", () => {
    expect(origineApresLien("panne", null, { code: "preventif" })).toBe("entretien");
    expect(origineApresLien("entretien", ticket, null)).toBe("panne");
    expect(origineApresLien("accident", ticket, null)).toBe("accident");
    expect(origineApresLien("panne", null, { code: "stock" })).toBe("panne");
  });
  it("coûts : ticket de panne sans l'entretien ; ventilation pannes / entretien / autres", () => {
    const at = NOW - 86400000;
    const demandes = [
      { id: "a", ticket, origine: "panne", site: "Tongon", immat: "443WWCI01", statut: "payee", paiement: { at }, soumiseLe: at, lignes: [ligne("Embrayage", 1, 200000)] },
      { id: "b", ticket, origine: "entretien", site: "Tongon", immat: "443WWCI01", statut: "payee", paiement: { at }, soumiseLe: at, lignes: [ligne("Filtre à huile", 2, 10000)] },
      { id: "c", motifSansTicket: { code: "stock" }, origine: "autre", site: "Tongon", immat: "443WWCI01", statut: "payee", paiement: { at }, soumiseLe: at, lignes: [ligne("Gants", 10, 1000)] },
    ];
    expect(piecesEtCoutsTicket({ id: "t1" }, demandes, []).total).toBe(200000);
    const c = coutsPieces(demandes, [], { du: NOW - 30 * 86400000, au: NOW });
    expect(c.parCategorie).toEqual({ panne: 200000, entretien: 20000, autre: 10000 });
    expect(c.parTicket).toEqual([{ cle: "t1", montant: 200000 }]);
    const ind = indicateursSite({ demandes, du: "2026-10-01", au: "2026-11-04", maintenant: NOW });
    expect([ind.coutPannes, ind.coutEntretiens, ind.coutAutres, ind.coutTotal]).toEqual([200000, 20000, 10000, 230000]);
  });
});
