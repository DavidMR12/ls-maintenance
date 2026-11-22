import { describe, it, expect } from "vitest";
import { peutCorrigerPointage, correctionPointage, bloqueParRations, resumeCorrection } from "./correction.js";

const jour = {
  situation: "en_fonction_camion", site: "Tongon", details: { vehicule: "22824WWCI01", compteur: 1000, unite: "km" },
  soir: { etat: "declaree", compteurFin: 1100 },
};

describe("correction d'un pointage", () => {
  it("réservée à la RAF, à la Direction et au support", () => {
    expect(peutCorrigerPointage({ role: "RAF" })).toBe(true);
    expect(peutCorrigerPointage({ role: "DG" })).toBe(true);
    expect(peutCorrigerPointage({ role: null, support: true })).toBe(true);
    expect(peutCorrigerPointage({ role: "OPS" })).toBe(false);
    expect(peutCorrigerPointage({ role: "CAISSE" })).toBe(false);
    expect(peutCorrigerPointage(null)).toBe(false);
  });

  it("change le site et le camion, et trace les champs", () => {
    const r = correctionPointage(jour, { situation: "en_fonction_camion", site: "Syama", vehicule: "1791lr01", compteur: "1000", compteurFin: "1100" }, ["Tongon", "Syama"]);
    expect(r.erreurs).toEqual([]);
    expect(r.maj.site).toBe("Syama");
    expect(r.maj.details.vehicule).toBe("1791LR01");
    expect(resumeCorrection(r.champs)).toBe("Site : Tongon → Syama ; Camion / engin : 22824WWCI01 → 1791LR01");
  });

  it("passe en malade : plus de camion ni de fin de journée", () => {
    const r = correctionPointage(jour, { situation: "malade", site: "" }, ["Tongon"]);
    expect(r.erreurs).toEqual([]);
    expect(r.maj.details).toEqual({});
    expect(r.sansSoir).toBe(true);
  });

  it("refuse un site manquant, un site inconnu, un soir inférieur au matin, l'absence de changement", () => {
    expect(correctionPointage(jour, { situation: "repos", site: "" }, ["Tongon"]).erreurs).toContain("Indiquez le site.");
    expect(correctionPointage(jour, { situation: "repos", site: "Paris" }, ["Tongon"]).erreurs).toContain("Site inconnu.");
    expect(correctionPointage(jour, { situation: "en_fonction_camion", site: "Tongon", vehicule: "22824WWCI01", compteur: 1000, compteurFin: 900 }, ["Tongon"]).erreurs)
      .toContain("Le compteur du soir ne peut pas être inférieur à celui du matin.");
    expect(correctionPointage(jour, { situation: "en_fonction_camion", site: "Tongon", vehicule: "22824WWCI01", compteur: 1000, compteurFin: 1100 }, ["Tongon"]).erreurs)
      .toEqual(["Aucun changement."]);
  });

  it("une journée dans un lot de rations garde sa situation et son site", () => {
    const droit = { lot: "RAT-1", libere: false };
    expect(bloqueParRations(droit)).toMatch(/lot de rations/);
    expect(bloqueParRations(droit, [{ libelle: "Compteur du matin" }])).toBe("");
    expect(bloqueParRations(droit, [{ libelle: "Site" }])).toMatch(/RAT-1/);
    expect(bloqueParRations({ ...droit, libere: true })).toBe("");
    expect(bloqueParRations(null)).toBe("");
  });
});
