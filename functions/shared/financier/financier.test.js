import { vi, describe, it, expect } from "vitest";
import {
  fusionnerConfigFin, nettoyerOperation, controlerOperation, doublonsCheque, appliquerTransition, statutInitial, tableauBanque,
  filtrerOperations, accesFinancier, peutGererFin, modeDepuisCaisse, controlerSaisieAvancee, relevesAttendus,
} from "./index.js";

// Règles complètes (après la tolérance sur les justificatifs, qui finit le 25/10/2026 à 6 h) : voir tolerance-justificatifs.test.js
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-10-26T08:00:00Z"));

const cfg = fusionnerConfigFin({ banques: [{ id: "sgbci", nom: "SGBCI", soldeDepart: 10_000_000, dateDepart: "2026-10-01" }, { id: "nsia", nom: "NSIA" }] });
const RAF = { uid: "raf", roleCaisse: "RAF" }; const CAISSE = { uid: "c", roleCaisse: "CAISSE" };

describe("Financier — saisie et contrôles", () => {
  it("chèque client : champs obligatoires, dates cohérentes, statut déduit des dates", () => {
    const op = nettoyerOperation({ categorie: "client", dateReception: "2026-10-10", client: "ENDEAVOUR", numero: "0012", montant: "1 500 000" });
    expect(op.montant).toBe(1_500_000);
    expect(controlerOperation(op, cfg)).toBeNull();
    expect(controlerOperation({ ...op, numero: "" }, cfg)).toMatch(/numéro/);
    expect(controlerOperation({ ...op, montant: 0 }, cfg)).toMatch(/montant/);
    expect(controlerOperation({ ...op, dateDepot: "2026-10-09" }, cfg)).toMatch(/précéder/);
    expect(statutInitial(op)).toBe("recu");
    expect(statutInitial({ ...op, dateDepot: "2026-10-11", banque: "sgbci" })).toBe("depose");
  });
  it("chèque fournisseur : banque tirée obligatoire (sauf reprise de la Caisse) ; virement de la Caisse = débité", () => {
    const op = nettoyerOperation({ categorie: "fournisseur", dateEmission: "2026-10-12", fournisseur: "CFAO", numero: "77", montant: 300000 });
    expect(controlerOperation(op, cfg)).toMatch(/banque/);
    expect(controlerOperation({ ...op, banque: "sgbci" }, cfg)).toBeNull();
    const v = nettoyerOperation({ categorie: "fournisseur", dateEmission: "2026-10-12", fournisseur: "CFAO", montant: 300000, mode: "virement" });
    expect(controlerOperation(v, cfg, { depuisCaisse: true })).toBeNull();
    expect(statutInitial(v, { depuisCaisse: true })).toBe("debite");
    expect([modeDepuisCaisse("Chèque"), modeDepuisCaisse("Virement bancaire"), modeDepuisCaisse("Wave")]).toEqual(["cheque", "virement", null]);
  });
  it("CNPS / impôt : période, nature, mode ; banque exigée pour un chèque ou un virement, pas pour les espèces", () => {
    const op = nettoyerOperation({ categorie: "cnps", datePaiement: "2026-10-15", periode: "septembre 2026", nature: "Cotisation", montant: 800000, mode: "virement" });
    expect(controlerOperation(op, cfg)).toMatch(/banque/);
    expect(controlerOperation({ ...op, banque: "sgbci" }, cfg)).toBeNull();
    expect(controlerOperation(nettoyerOperation({ ...op, mode: "especes", banque: "sgbci" }), cfg)).toBeNull();
    expect(nettoyerOperation({ ...op, mode: "especes", banque: "sgbci" }).banque).toBeNull();
  });
  it("doublon : même numéro et même banque → alerte (non bloquante), autre banque → rien", () => {
    const a = { id: "a", categorie: "client", numero: "00 12", banqueEmettrice: "SGBCI" };
    expect(doublonsCheque({ id: "b", categorie: "client", numero: "0012", banqueEmettrice: "sgbci" }, [a])).toHaveLength(1);
    expect(doublonsCheque({ id: "b", categorie: "client", numero: "0012", banqueEmettrice: "BICICI" }, [a])).toHaveLength(0);
  });
});

describe("Financier — statuts et droits", () => {
  const op = { categorie: "client", statut: "recu", dateReception: "2026-10-10" };
  it("reçu → déposé (assistant, photo obligatoire) → encaissé (RAF) ; annulation réservée à la RAF / Direction, avec motif", () => {
    expect(() => appliquerTransition(op, "encaisser", { date: "2026-10-12" }, { u: RAF, cfg })).toThrow(/Impossible/);
    expect(() => appliquerTransition(op, "deposer", { date: "2026-10-11", banque: "sgbci" }, { u: CAISSE, cfg })).toThrow(/photo/);
    const d = appliquerTransition(op, "deposer", { date: "2026-10-11", banque: "sgbci", piece: { path: "fin/pieces/x.jpg" } }, { u: CAISSE, cfg });
    expect(d.champs).toEqual({ statut: "depose", dateDepot: "2026-10-11", banque: "sgbci" });
    expect(() => appliquerTransition({ ...op, ...d.champs }, "encaisser", { date: "2026-10-13" }, { u: CAISSE, cfg })).toThrow(/RAF/);
    const e = appliquerTransition({ ...op, ...d.champs }, "encaisser", { date: "2026-10-13" }, { u: RAF, cfg });
    expect(e.champs.statut).toBe("encaisse");
    // Saisie directe d'un chèque déjà déposé ou encaissé : mêmes règles
    const c = { categorie: "client", dateDepot: "2026-10-11" };
    expect(controlerSaisieAvancee(c, CAISSE, [])).toMatch(/photo/);
    expect(controlerSaisieAvancee(c, CAISSE, [{ path: "p" }])).toBeNull();
    expect(controlerSaisieAvancee({ ...c, dateEncaissement: "2026-10-12" }, CAISSE, [{ path: "p" }])).toMatch(/RAF/);
    expect(() => appliquerTransition(op, "annuler", { motif: "Erreur de saisie" }, { u: CAISSE, cfg })).toThrow(/RAF/);
    expect(() => appliquerTransition(op, "annuler", {}, { u: RAF, cfg })).toThrow(/motif/);
    expect(appliquerTransition(op, "annuler", { motif: "Erreur de saisie" }, { u: RAF, cfg }).champs.statut).toBe("annule");
  });
  it("accès : RAF, Direction, Caisse, support ; gestion : RAF, Direction, support", () => {
    expect([accesFinancier(RAF), accesFinancier(CAISSE), accesFinancier({ roleCaisse: "SUP" }), accesFinancier({ support: true })]).toEqual([true, true, false, true]);
    expect([peutGererFin(RAF), peutGererFin(CAISSE), peutGererFin({ roleCaisse: "DG" })]).toEqual([true, false, true]);
  });
});

describe("Financier — solde par banque", () => {
  const ops = [
    { id: "1", categorie: "client", statut: "encaisse", banque: "sgbci", montant: 2_000_000, dateEncaissement: "2026-10-05" },
    { id: "2", categorie: "client", statut: "encaisse", banque: "sgbci", montant: 999, dateEncaissement: "2026-09-20" }, // avant le départ
    { id: "3", categorie: "client", statut: "depose", banque: "sgbci", montant: 500_000, dateDepot: "2026-10-14" },
    { id: "4", categorie: "client", statut: "rejete", banque: "sgbci", montant: 700_000, dateDepot: "2026-10-03" },
    { id: "5", categorie: "fournisseur", statut: "debite", banque: "sgbci", montant: 1_000_000, dateDebit: "2026-10-12" },
    { id: "6", categorie: "fournisseur", statut: "emis", banque: "sgbci", montant: 300_000, dateEmission: "2026-10-15" },
    { id: "7", categorie: "fournisseur", statut: "annule", banque: "sgbci", montant: 400_000, dateDebit: "2026-10-12" },
    { id: "8", categorie: "cnps", statut: "paye", mode: "virement", banque: "sgbci", montant: 800_000, datePaiement: "2026-10-15" },
    { id: "9", categorie: "impot", statut: "paye", mode: "especes", banque: null, montant: 50_000, datePaiement: "2026-10-15" },
    { id: "10", categorie: "fournisseur", statut: "debite", banque: "nsia", montant: 123, dateDebit: "2026-10-12" },
  ];
  it("départ + encaissés − débités − CNPS / impôts bancaires ; annulés, rejetés, espèces et autre banque exclus ; prévisionnel", () => {
    const t = tableauBanque(cfg.banques[0], ops, { du: "2026-10-10", au: "2026-10-16", aujourdhui: "2026-10-17" });
    expect(t.actuel).toBe(10_000_000 + 2_000_000 - 1_000_000 - 800_000);
    expect(t.debutPeriode).toBe(12_000_000);
    expect(t.encaisses.total).toBe(0); // encaissement du 05/10 hors période
    expect(t.debites.total).toBe(1_000_000);
    expect(t.cnps.operations.map((o) => o.id)).toEqual(["8"]);
    expect(t.impots.total).toBe(0);
    expect(t.previsionnel).toBe(t.actuel + 500_000 - 300_000);
  });
  it("filtres : catégorie, période (date propre à la catégorie), statut, tiers / numéro", () => {
    const l = [{ id: "a", categorie: "client", client: "ENDEAVOUR MINING", numero: "0012", dateReception: "2026-10-10", statut: "recu" },
      { id: "b", categorie: "client", client: "PERSEUS", numero: "88", dateReception: "2026-09-10", statut: "recu" }];
    expect(filtrerOperations(l, { categorie: "client", du: "2026-10-01", au: "2026-10-31" }).map((o) => o.id)).toEqual(["a"]);
    expect(filtrerOperations(l, { tiers: "perse" }).map((o) => o.id)).toEqual(["b"]);
    expect(filtrerOperations(l, { tiers: "0012" }).map((o) => o.id)).toEqual(["a"]);
  });
});

describe("Financier — relevés bancaires mensuels", () => {
  it("un relevé par mois écoulé depuis le solde de départ ; en retard après le jour limite du mois suivant", () => {
    const releves = [{ banque: "sgbci", mois: "2026-10" }];
    const l = relevesAttendus(cfg, [], releves, "2026-12-06", 5).filter((r) => r.banque === "sgbci");
    expect(l.map((r) => [r.mois, r.recu, r.echeance, r.enRetard])).toEqual([["2026-10", true, "2026-11-05", false], ["2026-11", false, "2026-12-05", true]]);
    expect(relevesAttendus(cfg, [], releves, "2026-12-05", 5).find((r) => r.mois === "2026-11").enRetard).toBe(false);
    expect(relevesAttendus(cfg, [], [], "2026-10-20", 5).filter((r) => r.banque === "sgbci")).toEqual([]); // mois en cours : rien
  });
});
