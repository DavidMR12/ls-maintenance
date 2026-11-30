import { describe, it, expect } from "vitest";
import { droitJour, calculerRations, estChauffeur, avancerException, actionsException, demandeDuLot, ajouterBareme, annulerBareme, baremesDe, baremeDu } from "./index.js";
import { fusionnerConfig } from "../caisse/index.js";

const j = (situation, plus = {}) => ({ id: "x", date: "2026-11-03", cle: "n:a", nom: "A", site: "Tongon", etat: "validee", situation, soir: { etat: "declaree" }, ...plus });

describe("droit journalier", () => {
  it("barème de David", () => {
    expect(droitJour(j("en_fonction_camion")).montant).toBe(5000);
    for (const s of ["repos", "mixte", "mission", "demi_journee", "malade"]) expect(droitJour(j(s)).montant).toBe(2500);
    expect(droitJour(j("conge")).montant).toBe(0);
  });
  it("chauffeur sans camion : rien sans exception, 2 500 F une fois validée par la Direction", () => {
    expect(droitJour(j("sans_camion"), { chauffeur: true })).toMatchObject({ sorte: "sans_droit", montant: 0 });
    expect(droitJour(j("sans_camion", { exception: { etat: "operations" } }), { chauffeur: true }).sorte).toBe("a_confirmer");
    expect(droitJour(j("sans_camion", { exception: { etat: "validee" } }), { chauffeur: true }).montant).toBe(2500);
    expect(droitJour(j("sans_camion", { exception: { etat: "refusee" } }), { chauffeur: true }).montant).toBe(0);
    expect(droitJour(j("sans_camion")).montant).toBe(5000);
  });
  it("pas de montant inventé : journée non confirmée, fin de journée manquante, situation à préciser", () => {
    expect(droitJour(j("repos", { etat: "declaree" })).sorte).toBe("a_confirmer");
    expect(droitJour(j("en_fonction_camion", { soir: null })).sorte).toBe("a_confirmer");
    expect(droitJour(j("autre")).montant).toBeNull();
  });
  it("siège : 0 quelle que soit la situation ; malade hors site : 0", () => {
    expect(droitJour(j("en_fonction_camion", { site: "Siège LS" })).montant).toBe(0);
    expect(droitJour(j("malade", { site: "Hors site" })).montant).toBe(0);
  });
  it("avant le premier barème : à confirmer", () => { expect(droitJour(j("repos", { date: "2026-10-01" })).sorte).toBe("a_confirmer"); });
  it("chauffeurs et conducteurs d'engins", () => {
    expect(estChauffeur("CONDUCTEUR POIDS LOURD")).toBe(true);
    expect(estChauffeur("", "chauffeur")).toBe(true);
    expect(estChauffeur("SUPERVISEUR")).toBe(false);
  });
});

describe("calcul d'un site", () => {
  const jours = [j("en_fonction_camion", { id: "1", cle: "a", nom: "A" }), j("repos", { id: "2", cle: "b", nom: "B" }), j("repos", { id: "3", cle: "c", nom: "C", etat: "declaree" }),
    j("repos", { id: "4", cle: "d", nom: "D", site: "Hiré" }), j("sans_camion", { id: "5", cle: "e", nom: "E", fonction: "CHAUFFEUR" }), j("repos", { id: "6", cle: "f", nom: "F" })];
  const r = calculerRations(jours, { site: "Tongon", du: "2026-11-03", au: "2026-11-03", engages: new Set(["2026-11-03_f"]) });
  it("le total ne compte que les droits nets ; le reste est visible à part", () => {
    expect(r.total).toBe(7500);
    expect(r.droits.map((l) => l.nom)).toEqual(["A", "B"]);
    expect(r.aConfirmer.map((l) => l.nom)).toEqual(["C"]);
    expect(r.sansDroit.map((l) => l.nom)).toEqual(["E"]);
    expect(r.sansDroit[0].exceptionPossible).toBe(true);
    expect(r.dejaEngages.map((l) => l.nom)).toEqual(["F"]);
  });
});

describe("exception sans camion", () => {
  const par = { uid: "u", nom: "U" };
  const rh = { rh: true }; const ops = { ops: true }; const dir = { direction: true };
  it("RH, puis Opérations, puis Direction, dans cet ordre", () => {
    expect(() => avancerException(null, "valider", dir, { now: 1, par })).toThrow();
    const a = avancerException(null, "justifier", rh, { now: 1, par, motif: "Camion en panne" });
    expect(a.etat).toBe("rh");
    expect(() => avancerException(a, "valider", dir, { now: 2, par })).toThrow();
    const b = avancerException(a, "transmettre", ops, { now: 2, par });
    const c = avancerException(b, "valider", dir, { now: 3, par });
    expect(c).toMatchObject({ etat: "validee", motif: "Camion en panne" });
    expect(c.histo).toHaveLength(3);
    expect(actionsException(c, { rh: true, ops: true, direction: true })).toEqual([]);
  });
  it("motif obligatoire pour justifier et refuser", () => {
    expect(() => avancerException(null, "justifier", rh, { now: 1, par })).toThrow(/motif/);
    expect(() => avancerException({ etat: "rh" }, "refuser", ops, { now: 1, par })).toThrow(/motif/);
  });
});

describe("demande de caisse du lot", () => {
  const config = fusionnerConfig(null);
  const lot = { id: "L1", num: "LS-2611-001", site: "Tongon", du: "2026-11-03", au: "2026-11-04",
    lignes: [{ date: "2026-11-03", nom: "A", poste: "Chauffeur", engin: "1791LR01", montant: 5000 }, { date: "2026-11-03", nom: "B", poste: "Chauffeur", engin: "Pas de camion", montant: 2500 }] };
  const d = demandeDuLot(lot, { config, now: Date.UTC(2026, 10, 5), demandeur: { uid: "s", nom: "Superviseur" }, mode: "Espèces" });
  it("type ration, circuit N1, RH (Mme SORO), RAF puis validation finale, argent au superviseur", () => {
    expect(d).toMatchObject({ type: "ration", site: "Tongon", montant: 7500, total: 7500, benef: "Superviseur", statut: "attente", camions: ["1791LR01"] });
    expect(d.circuit.map((e) => e.roles[0])).toEqual(["N1", "SUP", "RAF", "DG"]);
    expect(d.circuit[1].nom).toBe("YTE FATIMAH KPILE");
    expect(d.circuit.at(-1).finale).toBe(true);
    expect(d.objet).toContain("Rations Tongon");
  });
});

describe("barème modifiable (REF-06)", () => {
  const ctx = { aujourdhui: "2026-11-15", now: 1, par: { uid: "d", nom: "DG" } };
  const nouveau = { depuis: "2026-12-01", plein: "6 000", reduit: 3000, motif: "Décision de la Direction" };
  it("les journées passées gardent leur barème, les suivantes prennent le nouveau", () => {
    const b = baremesDe(ajouterBareme(null, nouveau, ctx));
    expect(droitJour(j("en_fonction_camion", { date: "2026-11-30" }), { baremes: b }).montant).toBe(5000);
    expect(droitJour(j("en_fonction_camion", { date: "2026-12-01" }), { baremes: b }).montant).toBe(6000);
    expect(droitJour(j("repos", { date: "2026-12-15" }), { baremes: b }).montant).toBe(3000);
  });
  it("jamais rétroactif, montants cohérents, motif obligatoire, pas deux barèmes à la même date", () => {
    expect(() => ajouterBareme(null, { ...nouveau, depuis: "2026-11-15" }, ctx)).toThrow(/à venir/);
    expect(() => ajouterBareme(null, { ...nouveau, reduit: 7000 }, ctx)).toThrow(/dépasser/);
    expect(() => ajouterBareme(null, { ...nouveau, plein: "abc" }, ctx)).toThrow(/invalides/);
    expect(() => ajouterBareme(null, { ...nouveau, motif: "" }, ctx)).toThrow(/motif/);
    expect(() => ajouterBareme(ajouterBareme(null, nouveau, ctx), nouveau, ctx)).toThrow(/existe déjà/);
  });
  it("annulation avant l'entrée en vigueur seulement, journal conservé", () => {
    const doc = ajouterBareme(null, nouveau, ctx);
    const fin = annulerBareme(doc, "2026-12-01", ctx);
    expect(fin.lignes).toEqual([]);
    expect(fin.journal.map((x) => x.action)).toEqual(["ajout", "annulation"]);
    expect(() => annulerBareme(doc, "2026-12-01", { ...ctx, aujourdhui: "2026-12-01" })).toThrow(/vigueur/);
    expect(() => annulerBareme(null, "2026-11-03", ctx)).toThrow(/introuvable/);
    expect(baremeDu("2026-12-02", baremesDe(fin)).plein).toBe(5000);
  });
});

describe("montant corrigé dans le calcul", () => {
  const jours = [j("en_fonction_camion", { id: "1", cle: "a", nom: "A" }), j("repos", { id: "2", cle: "b", nom: "B", etat: "declaree" })];
  const corriges = new Map([["2026-11-03_a", 2500], ["2026-11-03_b", 1000]]);
  it("prime sur le pointage pour un droit, jamais pour une journée non confirmée", () => {
    const r = calculerRations(jours, { site: "Tongon", du: "2026-11-03", au: "2026-11-03", corriges });
    expect(r.total).toBe(2500);
    expect(r.droits[0]).toMatchObject({ montant: 2500, corrige: true });
    expect(r.aConfirmer.map((l) => l.nom)).toEqual(["B"]);
  });
});
