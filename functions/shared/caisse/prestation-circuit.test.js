import { describe, it, expect } from "vitest";
import { CONFIG_DEFAUT, fusionnerConfig, circuitPour, peutVoirDemande } from "./index.js";

// Prestations de service (David, 10/11/2026) : TRAORE IBRAHIMA (N1) → RAF → validation finale, plus le responsable technique.
const cfg = fusionnerConfig(JSON.parse(JSON.stringify(CONFIG_DEFAUT)));

describe("circuit des prestations de service", () => {
  it("N1 puis RAF puis SOULAMA, quel que soit le service et le montant", () => {
    for (const total of [20000, 400000, 3000000]) {
      const e = circuitPour("Maintenance", total, cfg, "prestation").etapes;
      expect(e.map((x) => x.roles)).toEqual([["N1"], ["RAF"], ["DG"]]);
      expect(e[2].finale).toBe(true);
      expect(e.some((x) => x.roles.includes("TECH"))).toBe(false);
    }
  });
  it("le N1 voit les prestations", () => {
    expect(peutVoirDemande({ type: "prestation", demandeur: { uid: "x" } }, { uid: "n1", roles: ["N1"] })).toBe(true);
    expect(peutVoirDemande({ type: "carburant", demandeur: { uid: "x" } }, { uid: "n1", roles: ["N1"] })).toBe(false);
  });
});
