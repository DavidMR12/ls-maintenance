import { describe, it, expect } from "vitest";
import { arretPaie, peutArreter, prevusApresArret, ecartApresArret, lignesSynthese, csvSynthesePaie, moisPrecedent } from "./paie.js";

// Option B (David, 10/11/2026) : mois civil, synthèse arrêtée le 24 ; jours 25 → fin d'après le planning prévu,
// écart repris sur la paie du mois suivant.
const J = (c) => ({ c });
describe("synthèse de paie arrêtée le 24", () => {
  it("dates d'arrêt", () => {
    expect(arretPaie("2026-11")).toBe("2026-11-24");
    expect(moisPrecedent("2027-01")).toBe("2026-12");
    expect(peutArreter("2026-11", "2026-11-23")).toMatch(/24\/11\/2026/);
    expect(peutArreter("2026-11", "2026-11-24")).toBeNull();
    expect(peutArreter("2026-11", "2026-12-31")).toBeNull();
    expect(peutArreter("2026-11", "2027-01-02")).toMatch(/clos/);
  });
  it("jours prévus après l'arrêt et écart réel − prévu", () => {
    const jours = { "2026-11-24": J("J"), "2026-11-25": J("J"), "2026-11-26": J("R"), "2026-11-27": J("J") };
    const prevus = prevusApresArret(jours, "2026-11");
    expect(Object.keys(prevus)).toEqual(["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"]);
    expect(prevus["2026-11-25"]).toBe("J");
    // 25 : absent au lieu de J (−1), 26 : travaillé au lieu de repos (+1), 28 : travaillé non prévu (+1)
    const reel = { ...jours, "2026-11-25": J("AB"), "2026-11-26": J("J"), "2026-11-28": J("N") };
    expect(ecartApresArret(prevus, reel)).toMatchObject({ ecart: 1, detail: [{ date: "2026-11-25", prevu: "J", reel: "AB" }, { date: "2026-11-26", prevu: "R", reel: "J" }, { date: "2026-11-28", prevu: "", reel: "N" }] });
  });
  it("lignes : présence du mois, écart du mois précédent, jours à payer, export", () => {
    const cases = { A: { "2026-12-01": J("J"), "2026-12-02": J("J"), "2026-11-25": J("AB") }, B: { "2026-12-03": J("R") } };
    const precedente = { lignes: [{ cle: "A", nom: "ALPHA", prevus: { "2026-11-25": "J" } }, { cle: "C", nom: "PARTI", prevus: { "2026-11-30": "J" } }] };
    const l = lignesSynthese([{ cle: "A", nom: "ALPHA", poste: "Chauffeur", site: "Tongon" }, { cle: "B", nom: "BETA" }], (k) => cases[k] || {}, "2026-12", precedente);
    const a = l.find((x) => x.cle === "A");
    expect(a).toMatchObject({ ecartPrecedent: -1, aPayer: 1, presencePrevue: 0 });
    expect(a.s.presence).toBe(2);
    expect(l.find((x) => x.cle === "C")).toMatchObject({ ecartPrecedent: -1, aPayer: 0 });
    expect(l.find((x) => x.cle === "B").s.repos).toBe(1);
    const csv = csvSynthesePaie(l).split("\r\n");
    expect(csv[0]).toMatch(/^Nom;Poste;.*Jours à payer/);
    expect(csv[1]).toBe("ALPHA;Chauffeur;Tongon;2;0;-1;1;0;0;0;0;0");
  });
});

describe("synthèse arrêtée la veille de la paie ; « du 20 au 20 » dès décembre 2026 (David, 10/11/2026)", async () => {
  const { periodePaie, joursPaie, prevusApresArret: prevus, peutArreter: peut } = await import("./paie.js");
  it("périodes, jour de paie, arrêt la veille", () => {
    expect(periodePaie("2026-11")).toEqual({ debut: "2026-11-01", fin: "2026-11-30", paie: "2026-11-25", arret: "2026-11-24" });
    expect(periodePaie("2026-12")).toEqual({ debut: "2026-12-01", fin: "2026-12-19", paie: "2026-12-20", arret: "2026-12-19" });
    expect(periodePaie("2027-01")).toEqual({ debut: "2026-12-20", fin: "2027-01-19", paie: "2027-01-20", arret: "2027-01-19" });
    expect(joursPaie("2027-01")).toHaveLength(31);
    expect(peut("2027-01", "2027-01-18")).toMatch(/veille de la paie, à partir du 19\/01\/2027/);
    expect(peut("2027-01", "2027-01-19")).toBeNull();
  });
  it("à partir de décembre, plus aucun jour prévu après l'arrêt ; jours de la période comptés sur deux mois", () => {
    expect(prevus({}, "2026-12")).toEqual({});
    const cases = { A: { "2026-12-20": J("J"), "2026-12-31": J("J"), "2027-01-19": J("J"), "2027-01-20": J("J") } };
    const l = lignesSynthese([{ cle: "A", nom: "ALPHA" }], (k) => cases[k] || {}, "2027-01", null);
    expect(l[0]).toMatchObject({ aPayer: 3, presencePrevue: 0 });
  });
});
