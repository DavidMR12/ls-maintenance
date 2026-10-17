// Demande de Yannick SEKA (17/10/2026) : conducteurs d'engins et superviseurs proposés dans les trajets.
import { describe, it, expect } from "vitest";
import { personnesTransport } from "./groupe.js";

describe("Transport du personnel — liste des personnes", () => {
  it("tout le personnel, chauffeurs puis conducteurs d'engins puis superviseurs, puis les autres", () => {
    const l = personnesTransport([
      { nom: "ZADI", categorie: "ADMINISTRATION", poste: "ASSISTANT COMPTABLE" },
      { nom: "KONE", categorie: "CONDUITE D'ENGINS", poste: "OPERATEUR DE PELLE" },
      { nom: "BAMBA", categorie: "DIRECTION DE SITE", poste: "SUPERVISEUR SITE" },
      { nom: "YAO", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR POIDS LOURD" },
      { nom: "ABOU", categorie: "CONDUITE D'ENGINS", poste: "OPERATEUR DE NIVELEUSE" },
    ]);
    expect(l.map((p) => p.nom)).toEqual(["YAO", "ABOU", "KONE", "BAMBA", "ZADI"]);
  });
});
