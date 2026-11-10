// Lignes de demande : chauffeur des lignes de carburant
import { describe, it, expect } from "vitest";
import { nettoyerLigne, chauffeursCarburant, controlerLignes } from "./lignes.js";
import { SANS_IMMAT } from "./controles.js";

it("service Maintenance : un équipement sans immatriculation est accepté, une ligne vide non", () => {
  const ko = [];
  const v = { type: "prestation", service: "Maintenance", lignes: [nettoyerLigne({ lib: "Dépannage Karcher", mt: 4040, engin: SANS_IMMAT }, "maintenance")] };
  controlerLignes(v, [], { ok: () => {}, ko: (m) => ko.push(m), warn: () => {} });
  expect(v.lignes[0].engin).toBe("SANS IMMATRICULATION");
  expect(ko).toEqual([]);
  controlerLignes({ ...v, type: "lavage", lignes: [{ lib: "Dépannage", mt: 1 }] }, [], { ok: () => {}, ko: (m) => ko.push(m), warn: () => {} });
  expect(ko[0]).toMatch(/Immatriculation obligatoire/);
});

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
