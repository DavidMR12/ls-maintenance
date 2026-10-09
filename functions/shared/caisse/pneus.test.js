import { describe, it, expect } from "vitest";
import {
  normaliserSerie, cleSerie, lireSeries, genererSeries, controlerReception,
  pneusDeReception, transfererVersSite, retourAuDepot, statutCaisse,
} from "./pneus.js";

const DEPOT = "Stock Abidjan";
const recep = (o = {}) => ({
  date: "2026-10-05", fourn: "Distributeur", fact: "FA-12", marque: "Westlake", dim: "315/80 R22.5",
  qual: "Neuf", pu: 150000, qte: 3, dem: "", series: ["K56AC1200", "K56AC1201", "K56AC1202"], ...o,
});
const ctl = (o, ctx = {}) => controlerReception(recep(o), { pneus: {}, photos: 1, demandes: [], aujourdhui: "2026-10-05", ...ctx });
const ko = (r) => r.checks.filter((c) => c.s === "ko").map((c) => c.m);

describe("Séries", () => {
  it("normalise en majuscules et simplifie les espaces", () => {
    expect(normaliserSerie("  k56  ac 12 ")).toBe("K56 AC 12");
  });
  it("clé technique : caractères non autorisés remplacés par « - », 190 max", () => {
    expect(cleSerie("ab/12 #3")).toBe("AB-12--3");
    expect(cleSerie("x".repeat(300))).toHaveLength(190);
    expect(cleSerie("...")).toBe("x...");
  });
  it("lit une liste (lignes, virgules, points-virgules, tabulations)", () => {
    expect(lireSeries("a1\nb2;c3,d4\te5\n\n")).toEqual(["A1", "B2", "C3", "D4", "E5"]);
  });
  it("générateur : préfixe + suite complétée, 500 maximum", () => {
    expect(genererSeries({ prefixe: "k56ac", debut: 8, fin: 10, chiffres: 4 })).toEqual(["K56AC0008", "K56AC0009", "K56AC0010"]);
    expect(() => genererSeries({ debut: 1, fin: 501 })).toThrow(/500/);
    expect(() => genererSeries({ debut: 5, fin: 2 })).toThrow();
  });
});

describe("Réception d'un lot", () => {
  it("une réception complète passe", () => {
    expect(ctl({}).bloquant).toBe(false);
  });
  it("champs obligatoires : date, fournisseur, facture, marque, dimension, prix, quantité", () => {
    ["date", "fourn", "fact", "marque", "dim"].forEach((k) => expect(ctl({ [k]: "" }).bloquant).toBe(true));
    expect(ctl({ pu: 0 }).bloquant).toBe(true);
    expect(ctl({ qte: 0 }).bloquant).toBe(true);
  });
  it("le nombre de séries doit égaler la quantité", () => {
    expect(ko(ctl({ qte: 4 })).some((m) => m.includes("il en manque 1"))).toBe(true);
    expect(ko(ctl({ qte: 2 })).some((m) => m.includes("1 en trop"))).toBe(true);
  });
  it("refuse doublons, séries déjà en stock et séries trop courtes", () => {
    expect(ctl({ series: ["K56AC1200", "k56ac1200", "K56AC1202"] }).bloquant).toBe(true);
    expect(ctl({}, { pneus: { K56AC1200: { lot: "PN-2609-001" } } }).bloquant).toBe(true);
    expect(ctl({ series: ["K56", "K56AC1201", "K56AC1202"] }).bloquant).toBe(true);
  });
  it("une reprise du même lot ne compte pas ses propres pneus comme doublons", () => {
    expect(ctl({}, { pneus: { K56AC1200: { lot: "PN-2610-001" } }, lotEnCours: "PN-2610-001" }).bloquant).toBe(false);
  });
  it("avertit : pas de photo de facture, date future, demande liée incohérente", () => {
    const w = (r) => r.checks.filter((c) => c.s === "warn").map((c) => c.m);
    expect(w(ctl({}, { photos: 0 }))).toContain("Photo de la facture / du bon de livraison recommandée");
    expect(w(ctl({ date: "2026-11-01" }))).toContain("Date dans le futur : vérifiez");
    expect(w(ctl({ dem: "LS-2610-001" })).some((m) => m.includes("introuvable"))).toBe(true);
    const dem = { num: "LS-2610-001", montant: 400000, statut: "valide" };
    expect(w(ctl({ dem: "LS-2610-001" }, { demandes: [dem] })).some((m) => m.includes("ce lot vaut"))).toBe(true);
  });
  it("crée les pneus au dépôt dans le format du registre partagé", () => {
    const p = pneusDeReception(recep({ qual: "Rechapé" }), { lot: "PN-2610-001", depot: DEPOT, now: 1, utilisateur: { uid: "u", nom: "N" } });
    expect(p).toHaveLength(3);
    expect(p[0]).toMatchObject({ serial: "K56AC1200", cle: "K56AC1200", location: "STOCK", lieu: DEPOT, etat: "RECHAPE", lot: "PN-2610-001", pu: 150000 });
  });
});

describe("Mouvements", () => {
  const pneu = { serial: "K56AC1200", location: "STOCK", lieu: DEPOT };
  it("envoi vers un site : site et « remis à » obligatoires", () => {
    expect(() => transfererVersSite(pneu, { site: "", remisA: "Koné" })).toThrow(/site/);
    expect(() => transfererVersSite(pneu, { site: "TONGON", remisA: "Ko" })).toThrow(/remis/);
    const r = transfererVersSite(pneu, { site: "TONGON", remisA: "Koné Ali", convoi: "1745ke01" });
    expect(r.pneu.lieu).toBe("TONGON");
    expect(r.note).toBe("Remis à Koné Ali · transport 1745KE01");
  });
  it("impossible d'envoyer un pneu monté", () => {
    expect(() => transfererVersSite({ ...pneu, location: "CAMION" }, { site: "TONGON", remisA: "Koné" })).toThrow();
  });
  it("retour au dépôt depuis un site seulement", () => {
    expect(retourAuDepot({ ...pneu, lieu: "TONGON" }, { depot: DEPOT }).pneu.lieu).toBe(DEPOT);
    expect(() => retourAuDepot(pneu, { depot: DEPOT })).toThrow();
  });
  it("statut affiché par la Caisse", () => {
    expect(statutCaisse(pneu, DEPOT)).toBe("stock");
    expect(statutCaisse({ ...pneu, lieu: "TONGON" }, DEPOT)).toBe("site");
    expect(statutCaisse({ location: "CAMION" }, DEPOT)).toBe("monte");
    expect(statutCaisse({ location: "REBUT" }, DEPOT)).toBe("reforme");
  });
});

import { ligneJournalCaisse, MAX_PNEUS_OPERATION } from "./pneus.js";

describe("journal des pneus écrit par la Caisse", () => {
  it("même format que la Maintenance", () => {
    const l = ligneJournalCaisse({ now: Date.UTC(2026, 9, 9, 14, 5), type: "STOCK - ENTREE",
      pneu: { serial: "AB12345", etat: "NEUF", marque: "WESTLAKE", dimension: "315/80 R22.5" }, site: "Stock Abidjan", utilisateur: { nom: "KONE TILOKENI" }, bon: "PN-2610-001" });
    expect(l).toMatchObject({ date: "2026-10-09", heure: "14:05", type: "STOCK - ENTREE", seriePose: "AB12345", etatPose: "NEUF",
      dimension: "WESTLAKE / 315/80 R22.5", saisiPar: "KONE TILOKENI", origine: "caisse", bon: "PN-2610-001", immat: "", km: null });
    expect(MAX_PNEUS_OPERATION).toBe(200);
  });
});
