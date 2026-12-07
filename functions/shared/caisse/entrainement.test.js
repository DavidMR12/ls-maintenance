import { describe, it, expect } from "vitest";
import { sitesEntrainement, estDemandeEntrainement, controlerEntrainement, sansEntrainement, FIN_ENTRAINEMENT, MESSAGE_FERME } from "./entrainement.js";

const avant = FIN_ENTRAINEMENT - 1000;
describe("sites d'entraînement", () => {
  it("proposés jusqu'au 11/12/2026 17 h (UTC), puis plus du tout", () => {
    expect(new Date(FIN_ENTRAINEMENT).toISOString()).toBe("2026-12-11T17:00:00.000Z");
    expect(sitesEntrainement(avant)).toEqual(["CML FICTIF ENTRAINEMENT", "KASSERE FICTIF ENTRAINEMENT"]);
    expect(sitesEntrainement(FIN_ENTRAINEMENT)).toEqual([]);
  });
  it("reconnaît une demande d'entraînement (site ou marque)", () => {
    expect(estDemandeEntrainement({ sites: ["Kassere fictif entraînement"] })).toBe(true);
    expect(estDemandeEntrainement({ site: "Tongon", entrainement: true })).toBe(true);
    expect(estDemandeEntrainement({ site: "Tongon" })).toBe(false);
  });
  it("refuse le mélange, la fermeture et le changement de nature", () => {
    expect(controlerEntrainement({ sites: ["CML FICTIF ENTRAINEMENT", "Tongon"] }, avant)).toMatch(/séparée/);
    expect(controlerEntrainement({ sites: ["CML FICTIF ENTRAINEMENT"] }, FIN_ENTRAINEMENT)).toBe(MESSAGE_FERME);
    expect(controlerEntrainement({ sites: ["CML FICTIF ENTRAINEMENT"] }, avant)).toBe("");
    expect(controlerEntrainement({ sites: ["Tongon"] }, avant, { entrainement: true })).toMatch(/reste/);
    expect(controlerEntrainement({ sites: ["CML FICTIF ENTRAINEMENT"] }, avant, { site: "Tongon" })).toMatch(/réelle/);
  });
  it("visibles par leur seul demandeur", () => {
    const l = [{ id: 1, site: "Tongon" }, { id: 2, entrainement: true, demandeur: { uid: "u1" } }];
    expect(sansEntrainement(l, "u2").map((d) => d.id)).toEqual([1]);
    expect(sansEntrainement(l, "u1").map((d) => d.id)).toEqual([1, 2]);
  });
});
