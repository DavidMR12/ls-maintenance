// Lignes de demande : chauffeur des lignes de carburant
import { describe, it, expect } from "vitest";
import { nettoyerLigne, chauffeursCarburant } from "./lignes.js";

describe("chauffeur sur une ligne de carburant", () => {
  it("gardé s'il est indiqué, absent sinon", () => {
    expect(nettoyerLigne({ lib: "Gasoil AB-123", mt: "50000", chauffeur: "  KONE  Ali " }, "simple")).toEqual({ lib: "Gasoil AB-123", mt: 50000, chauffeur: "KONE Ali" });
    expect(nettoyerLigne({ lib: "Gasoil", mt: 1000, chauffeur: "" }, "simple")).toEqual({ lib: "Gasoil", mt: 1000 });
    expect(nettoyerLigne({ lib: "Gasoil", mt: 1000, engin: "ab-1", chauffeur: "YAO" }, "maintenance")).toEqual({ lib: "Gasoil", mt: 1000, chauffeur: "YAO", engin: "AB-1" });
  });
  it("liste des chauffeurs sans doublon", () => {
    expect(chauffeursCarburant([{ chauffeur: "KONE Ali" }, { chauffeur: "kone ali" }, {}, { chauffeur: "YAO" }])).toEqual(["KONE Ali", "YAO"]);
  });
});
