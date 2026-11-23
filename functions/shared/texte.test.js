import { describe, it, expect } from "vitest";
import { couperAuMot } from "./texte.js";

describe("couperAuMot", () => {
  it("laisse un texte court tel quel", () => {
    expect(couperAuMot("Tongon · panne moteur", 80)).toBe("Tongon · panne moteur");
  });
  it("ne coupe jamais un nom au milieu", () => {
    const r = couperAuMot("ANKRA KOMET YVES EMMANUEL · Pneu crevé sur la piste de Tongon", 30);
    expect(r).toBe("ANKRA KOMET YVES EMMANUEL…");
    expect(r.length).toBeLessThanOrEqual(30);
  });
  it("retire la ponctuation laissée en fin de texte", () => {
    expect(couperAuMot("Tongon · DJIROBO ALEXANDRA · fuite hydraulique importante", 28)).toBe("Tongon · DJIROBO ALEXANDRA…");
  });
  it("garde un mot unique trop long en entier", () => {
    expect(couperAuMot("TA250701218TA250701219", 10)).toBe("TA250701218TA250701219");
  });
  it("chaque mot du résultat existe en entier dans le texte", () => {
    const source = "OUATTARA MAGA KOFFI PATRICK a déclaré une panne sur 4521HL01 au site de Tongon";
    for (let max = 5; max < source.length; max++) {
      const mots = new Set(source.split(" "));
      for (const m of couperAuMot(source, max).replace(/…$/, "").split(" ")) expect(mots.has(m)).toBe(true);
    }
  });
});
