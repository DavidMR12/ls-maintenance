import { describe, it, expect } from "vitest";
import { historiquePieces, listeFournisseurs, dejaAchetee, fusionnerConfig, typeDe } from "./index.js";

// Rapport d'évolution du 15/10/2026 : historique par pièce, fournisseurs, « Prestation de service »
const piece = (nom, engin, qte, pu) => ({ mt: qte * pu, piece: { nom, engin, qte, pu } });
const d = (id, date, lignes, o = {}) => ({ id, num: `LS-${id}`, date, statut: "valide", fournisseur: "CFAO", total: lignes.reduce((s, l) => s + l.mt, 0), lignes, ...o });
const demandes = [
  d("1", "2026-09-01", [piece("Filtre à huile", "1791LR01", 2, 12000)]),
  d("2", "2026-10-02", [piece("Filtre à huile", "1791LR01", 1, 13000), piece("Ampoule", "1745KE01", 4, 1000)], { paiement: { at: 1 }, fournisseur: "Garage Ali" }),
  d("3", "2026-10-05", [piece("filtre a huile", "443WWCI01", 1, 11000)], { statut: "attente" }),
  d("4", "2026-10-06", [piece("Filtre à huile", "1791LR01", 1, 99000)], { statut: "refuse" }),
  d("5", "2026-10-07", [{ lib: "Ration", mt: 3000 }], { fournisseur: "Maquis" }),
];

describe("historique des achats de pièces", () => {
  it("par pièce : nombre d'achats, engins (avec répétitions), prix, fournisseurs ; refusées non comptées", () => {
    const [filtre, ampoule] = historiquePieces(demandes);
    expect(filtre).toMatchObject({ nom: "filtre a huile", nombre: 3, quantite: 4, montant: 48000, dernier: "2026-10-05", dernierPrix: 11000, prixMin: 11000, prixMax: 13000 });
    expect(filtre.engins).toEqual([{ engin: "1791LR01", n: 2 }, { engin: "443WWCI01", n: 1 }]);
    expect(filtre.fournisseurs).toEqual(["CFAO", "Garage Ali"]);
    expect(ampoule.nombre).toBe(1);
  });
  it("déjà achetée : au total et pour cet engin", () => {
    expect(dejaAchetee(demandes, "FILTRE À HUILE", "1791 lr01")).toMatchObject({ total: 3, pourEngin: 2 });
  });
  it("fournisseurs : demandes, montant engagé et payé", () => {
    const f = listeFournisseurs(demandes);
    expect(f.map((x) => [x.nom, x.nombre, x.engage, x.paye])).toEqual([["CFAO", 2, 35000, 0], ["Garage Ali", 1, 17000, 17000], ["Maquis", 1, 3000, 0]]);
  });
  it("nature « Prestation de service » ajoutée, même aux configurations déjà enregistrées", () => {
    const c = fusionnerConfig({ types: [{ k: "ration", nom: "Ration", service: "Opération" }, { k: "autre", nom: "Autre", service: "Opération" }] });
    expect(typeDe("prestation", c).nom).toBe("Prestation de service");
    expect(c.types.at(-1).k).toBe("autre");
  });
});
