import { describe, it, expect } from "vitest";
import { chauffeursDemande } from "./lignes.js";

describe("chauffeursDemande", () => {
  it("chauffeur de la demande et des lignes de carburant, sans doublon", () => {
    expect(chauffeursDemande({ chauffeur: "KONE ALI", lignes: [{ chauffeur: "kone ali" }, { chauffeur: "TRAORE SEYDOU" }] }))
      .toEqual(["KONE ALI", "TRAORE SEYDOU"]);
  });
  it("rations : seulement les chauffeurs (ou poste non précisé)", () => {
    const d = { type: "ration", lignes: [{ benef: "A", poste: "Chauffeur" }, { benef: "B", poste: "Superviseur" }, { benef: "C" }] };
    expect(chauffeursDemande(d)).toEqual(["A", "C"]);
  });
  it("transport : chauffeurs des trajets ; paiement groupé sans trajet ignoré", () => {
    expect(chauffeursDemande({ groupe: [{ lib: "Tongon - Korhogo", nom: "X" }] })).toEqual(["X"]);
    expect(chauffeursDemande({ groupe: [{ nom: "Y" }] })).toEqual([]);
  });
  it("aucune information", () => expect(chauffeursDemande({})).toEqual([]));
});

import { nettoyerChauffeurs } from "./controles.js";
describe("plusieurs chauffeurs (05/11/2026)", () => {
  it("liste nettoyée : majuscules, sans doublon, sans vide", () => {
    expect(nettoyerChauffeurs({ chauffeurs: ["kone  ali", "KONE ALI", "", "traore seydou"] })).toEqual(["KONE ALI", "TRAORE SEYDOU"]);
  });
  it("ancienne demande : un seul nom dans `chauffeur`", () => {
    expect(nettoyerChauffeurs({ chauffeur: "Kone Ali" })).toEqual(["KONE ALI"]);
  });
  it("chauffeursDemande lit la liste quand elle existe", () => {
    expect(chauffeursDemande({ chauffeurs: ["A", "B"], chauffeur: "A, B" })).toEqual(["A", "B"]);
  });
});
