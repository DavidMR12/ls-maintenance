import { describe, it, expect } from "vitest";
import { correspondRecherche, postesRation, POSTES_RATION_DEFAUT, fusionnerConfig, validerConfig, CONFIG_DEFAUT, nettoyerLigne } from "./index.js";

// Demande du SAF du 14/10/2026 (rations v2) : nom, poste, immatriculation, montant ; listes avec recherche
describe("rations : poste et listes avec recherche", () => {
  it("recherche : sans majuscules ni accents, au milieu, plusieurs mots, plaques sans tirets", () => {
    const noms = [{ libelle: "CAMARA Mamadou" }, { libelle: "CAMARA Issa" }, { libelle: "YAO Paul" }];
    expect(noms.filter((o) => correspondRecherche(o, "camara mama")).map((o) => o.libelle)).toEqual(["CAMARA Mamadou"]);
    expect(correspondRecherche({ libelle: "Superviseur" }, "super")).toBe(true);
    expect(correspondRecherche({ libelle: "Maintenancier" }, "super")).toBe(false);
    expect(correspondRecherche({ libelle: "AB-1234-CI" }, "1234")).toBe(true);
    expect(correspondRecherche({ libelle: "AB-1234-CI" }, "ab1234")).toBe(true);
    expect(correspondRecherche({ libelle: "KONÉ Ali" }, "kone")).toBe(true);
  });
  it("postes : liste de départ, complétée par l'administrateur (« Autre » toujours proposé à part)", () => {
    expect(postesRation(fusionnerConfig(null))).toEqual(POSTES_RATION_DEFAUT);
    const { config } = validerConfig({ ...CONFIG_DEFAUT, postesRation: ["Superviseur", "Maintenancier", "Chauffeur", "Manutentionnaire", "Autre"] });
    expect(config.postesRation).toEqual(["Superviseur", "Maintenancier", "Chauffeur", "Manutentionnaire"]);
  });
  it("le poste est gardé sur la ligne et dans le libellé", () => {
    expect(nettoyerLigne({ date: "2026-10-14", benef: "CAMARA Mamadou", poste: "Chauffeur", engin: "ab-1234-ci", mt: 3000 }, "ration"))
      .toMatchObject({ lib: "14/10/2026 · CAMARA Mamadou · Chauffeur", poste: "Chauffeur", engin: "AB-1234-CI" });
  });
});
