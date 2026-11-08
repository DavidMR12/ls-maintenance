// Le planning se remplit avec le pointage (décision de David du 08/11/2026)
import { describe, it, expect } from "vitest";
import { caseDepuisPointage, appliquerPointage, inscriptionDepuisPointage, ficheDe, posteDepuisFonction, journeeReprise } from "./depuis-pointage.js";
import { indexPlanning, inscrit, cleSansOrdre } from "./index.js";
import { droitDuJour } from "./grille.js";
import { attendusPilote } from "../pointage/index.js";
import { clePresence } from "../rations/presence.js";

const j = (date, x = {}) => ({ nom: "OUMAR KONATE", date, site: "PFO Soubré", situation: "en_fonction_camion", etat: "validee", details: { vehicule: "1791lr01" }, fonction: "CHAUFFEUR", ...x });

describe("planning rempli par le pointage", () => {
  it("situation → code de la grille, site, camion, état", () => {
    expect(caseDepuisPointage(j("2026-11-07"))).toMatchObject({ c: "J", s: "PFO Soubré", e: "1791LR01", src: "pointage", etat: "validee" });
    expect(caseDepuisPointage(j("2026-11-07", { situation: "repos" }))).not.toHaveProperty("e");
    expect(caseDepuisPointage(j("2026-11-07", { situation: "malade" })).c).toBe("MA");
    expect(caseDepuisPointage(j("2026-11-07", { situation: "conge" })).c).toBe("C");
    expect(caseDepuisPointage(j("2026-11-07", { situation: "mission" })).c).toBe("V");
  });
  it("seules les journées déclarées ou confirmées sont reprises", () => {
    expect(journeeReprise(j("2026-11-07", { etat: "non_renseignee" }))).toBe(false);
    expect(journeeReprise(j("2026-11-07", { etat: "declaree" }))).toBe(true);
  });
  it("une case de la RH n'est jamais remplacée ; une case du pointage suit le pointage", () => {
    const avant = { "2026-11-06": { c: "R", s: "" }, "2026-11-07": { c: "J", src: "pointage", etat: "declaree", s: "PFO Soubré" } };
    const { jours, ecrits } = appliquerPointage(avant, [j("2026-11-06"), j("2026-11-07"), j("2026-11-08", { situation: "repos" })]);
    expect(ecrits).toEqual(["2026-11-07", "2026-11-08"]);
    expect(jours["2026-11-06"]).toEqual({ c: "R", s: "" });
    expect(jours["2026-11-07"].etat).toBe("validee");
    expect(appliquerPointage(jours, [j("2026-11-07"), j("2026-11-08", { situation: "repos" })]).ecrits).toEqual([]);
  });
  it("inscription d'office : dernier site, poste d'après la fonction, début = première journée", () => {
    expect(inscriptionDepuisPointage([j("2026-11-07", { site: "Tongon" }), j("2026-11-03")])).toMatchObject({ nom: "OUMAR KONATE", poste: "chauffeur", site: "Tongon", debut: "2026-11-03", situation: "activite", origine: "pointage" });
    expect(inscriptionDepuisPointage([j("2026-11-07", { site: "" })])).toBe(null);
    expect(posteDepuisFonction("SUPERVISEUR DE SITE")).toBe("superviseur");
    expect(posteDepuisFonction("MECANICIEN")).toBe("maintenancier");
  });
  it("même personne quel que soit l'ordre des mots", () => {
    const fiches = [{ id: "KONATE OUMAR", nom: "KONATE OUMAR" }];
    expect(ficheDe(fiches, "OUMAR KONATE")?.id).toBe("KONATE OUMAR");
    expect(ficheDe([...fiches, { id: "OUMAR KONATE", nom: "OUMAR KONATE" }], "OUMAR KONATE")?.id).toBe("OUMAR KONATE");
    expect(ficheDe([{ id: "A B", nom: "A B" }, { id: "X", nom: "B A" }], "B  a ")?.id).toBe("X");
    const idx = indexPlanning([{ nom: "KONATE OUMAR", situation: "activite", site: "PFO Soubré" }]);
    expect(inscrit(idx, "Oumar Konaté")).toBe(true);
    expect(droitDuJour(idx, new Map(), "OUMAR KONATE", "2026-11-08").ok).toBe(true);
    expect(attendusPilote([{ cle: "u:9", nom: "OUMAR KONATE", uid: "9" }], [{ nom: "KONATE OUMAR", site: "PFO Soubré" }])[0].uid).toBe("9");
    expect(clePresence("KONATE OUMAR", "2026-11-08")).toBe(clePresence("oumar konaté", "2026-11-08"));
    expect(cleSansOrdre("B A")).toBe("A B");
  });
  it("une case venue du pointage ne décide pas du droit : la fiche compte", () => {
    const idx = indexPlanning([{ nom: "OUMAR KONATE", situation: "activite" }]);
    const cases = new Map([["OUMAR KONATE", { "2026-11-08": { c: "R", src: "pointage" } }]]);
    expect(droitDuJour(idx, cases, "OUMAR KONATE", "2026-11-08", { situation: true }).ok).toBe(true);
  });
});
