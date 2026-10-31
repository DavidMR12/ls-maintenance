import { describe, it, expect } from "vitest";
import {
  nettoyerSaisie, controlerSaisie, casesDeSaisie, appliquerCases, depassement, placerReposObligatoires, serieA, syntheseMois,
  joursEntre, ajouterJours, moisAutour, joursDesLignes, lignesParMois, csvPresence, EFFACER,
} from "./grille.js";

const travail = (du, n, c = "J") => Object.fromEntries(joursEntre(du, ajouterJours(du, n - 1)).map((d) => [d, { c, s: "", n: "" }]));
const saisie = (o = {}) => nettoyerSaisie({ cles: ["Koné Ali"], du: "2026-11-01", au: "2026-11-30", code: "J", ...o });

describe("Saisie du planning", () => {
  it("clés normalisées et contrôles", () => {
    expect(saisie().cles).toEqual(["KONE ALI"]);
    expect(controlerSaisie(saisie())).toBe("");
    expect(controlerSaisie(saisie({ cles: [] }))).toMatch(/personne/);
    expect(controlerSaisie(saisie({ code: "Z" }))).toMatch(/code/);
    expect(controlerSaisie(saisie({ au: "2026-10-30" }))).toMatch(/avant/);
    expect(controlerSaisie(saisie({ du: "2026-10-01" }))).toMatch(/31 jours/);
  });
  it("rotation : refusée au-delà de 22 jours, ou sur un code qui n'est pas du travail", () => {
    expect(controlerSaisie(saisie({ rotation: { travail: 25, repos: 5 } }))).toMatch(/22 jours/);
    expect(controlerSaisie(saisie({ code: "C", rotation: { travail: 21, repos: 7 } }))).toMatch(/travail/);
    const c = casesDeSaisie(saisie({ site: "Tongon", rotation: { travail: 21, repos: 7 } }));
    expect(c.map((x) => x.case.c).join("")).toBe(`${"J".repeat(21)}${"R".repeat(7)}JJ`);
    expect(c[0].case.s).toBe("Tongon");
    expect(c[21].case.s).toBe("");
  });
  it("ne pas écraser les jours déjà planifiés ; effacer", () => {
    const avant = { "2026-11-01": { c: "C" } };
    const cases = casesDeSaisie(saisie({ au: "2026-11-02" }));
    const r = appliquerCases(avant, cases, { ecraser: false });
    expect(r.jours["2026-11-01"].c).toBe("C");
    expect(r.ecrits).toEqual(["2026-11-02"]);
    expect(appliquerCases(avant, casesDeSaisie(saisie({ au: "2026-11-01", code: EFFACER }))).jours).toEqual({});
  });
});

describe("Règle des 22 jours d'affilée", () => {
  it("22 jours passent, le 23e est refusé", () => {
    const j22 = travail("2026-11-01", 22);
    expect(depassement(j22, Object.keys(j22))).toBeNull();
    const j30 = travail("2026-11-01", 30);
    expect(depassement(j30, Object.keys(j30))).toBe("2026-11-23");
  });
  it("une série à cheval sur deux mois est vue", () => {
    const j = travail("2026-10-20", 22);
    const r = appliquerCases(j, [{ date: "2026-11-11", case: { c: "V", s: "", n: "" } }]);
    expect(depassement(r.jours, r.ecrits)).toBe("2026-11-11");
  });
  it("un repos ne coupe jamais une saisie : une série trop longue non touchée ne bloque pas", () => {
    const j = travail("2026-11-01", 30);
    const r = appliquerCases(j, [{ date: "2026-11-10", case: { c: "R", s: "", n: "" } }]);
    expect(depassement(r.jours, r.ecrits)).toBeNull();
  });
  it("repos obligatoire posé au 23e jour, le reste de la saisie est gardé", () => {
    const j = travail("2026-11-01", 30);
    const r = placerReposObligatoires(j, Object.keys(j));
    expect(r.poses).toEqual(["2026-11-23"]);
    expect(r.jours["2026-11-23"]).toMatchObject({ c: "R", auto: true });
    expect(r.jours["2026-11-24"].c).toBe("J");
    expect(depassement(r.jours, Object.keys(j))).toBeNull();
    expect(serieA(r.jours, "2026-11-22")).toBe(22);
  });
  it("les mois voisins sont relus", () => {
    expect(moisAutour("2026-11-01", "2026-11-30")).toEqual(["2026-10", "2026-11", "2026-12"]);
  });
});

describe("Synthèse en jours de présence", () => {
  it("compte les jours, sans aucune heure", () => {
    const j = { ...travail("2026-11-01", 3), "2026-11-04": { c: "V", s: "Ghana" }, "2026-11-05": { c: "R" }, "2026-11-06": { c: "C" }, "2026-11-07": { c: "MA" }, "2026-11-08": { c: "AB" }, "2026-11-09": { c: "P" } };
    const s = syntheseMois(j, "2026-11", "Tongon");
    expect(s).toMatchObject({ presence: 4, repos: 1, conge: 1, permission: 1, maladie: 1, absence: 1, nonPlanifies: 21, plusLongueSerie: 4 });
    expect(s.surSite).toEqual({ Tongon: 3, Ghana: 1 });
    expect(Object.keys(s).some((k) => /heure/i.test(k))).toBe(false);
  });
  it("aller-retour entre cases et documents de mois", () => {
    const j = { "2026-10-31": { c: "J" }, "2026-11-01": { c: "R" } };
    const m = lignesParMois(j, ["2026-10", "2026-11"]);
    expect(m).toEqual({ "2026-10": { 31: { c: "J" } }, "2026-11": { "01": { c: "R" } } });
    expect(joursDesLignes(Object.entries(m).map(([mois, x]) => ({ mois, j: x })))).toEqual(j);
  });
  it("fichier pour la paie", () => {
    const s = syntheseMois(travail("2026-11-01", 2), "2026-11");
    const t = csvPresence([{ nom: "KONE; ALI", poste: "Chauffeur", site: "Tongon", s }]);
    expect(t.split("\r\n")[0]).toContain("Jours de présence");
    expect(t.split("\r\n")[1]).toBe('"KONE; ALI";Chauffeur;Tongon;2;0;0;0;0;0;28;2');
  });
});
