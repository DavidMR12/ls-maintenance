// Personnel de Fonondara introuvable dans les demandes de la Caisse (07/11/2026) : site repris du planning
import { describe, it, expect } from "vitest";
import { avecSitesPlanning, indexPlanning } from "./index.js";

describe("avecSitesPlanning", () => {
  const index = indexPlanning([
    { nom: "KOUAME YAO RODOLPHE", site: "Fonondara/Boundiali", situation: "activite" },
    { nom: "N'DRI KONAN ERIC-LANDRY", site: "Fonondara/Boundiali", situation: "activite" },
    { nom: "ANCIEN", site: "Tongon", retire: true },
  ]);
  const personnes = [
    { nom: "BAMBA ALI", categorie: "CHAUFFEURS", site: "Tongon" },
    { nom: "Kouamé Yao Rodolphe", categorie: "CONDUITE D'ENGINS", site: "" },
    { nom: "N'DRI KONAN ERIC-LANDRY", categorie: "DIRECTION DE SITE", site: "" },
    { nom: "ANCIEN", categorie: "AUTRES", site: "" },
  ];
  it("site du planning, sinon celui de la liste ; inscription retirée ignorée", () => {
    const l = avecSitesPlanning(personnes, index, []);
    expect(Object.fromEntries(l.map((p) => [p.nom, p.site]))).toEqual({ "BAMBA ALI": "Tongon", "Kouamé Yao Rodolphe": "Fonondara/Boundiali", "N'DRI KONAN ERIC-LANDRY": "Fonondara/Boundiali", ANCIEN: "" });
    expect(l.every((p) => !p.groupe.startsWith("📍"))).toBe(true);
  });
  it("personnel des sites de la demande en tête, groupé", () => {
    const l = avecSitesPlanning(personnes, index, ["Fonondara/Boundiali"]);
    expect(l.slice(0, 2).map((p) => [p.nom, p.groupe])).toEqual([["Kouamé Yao Rodolphe", "📍 Personnel de Fonondara/Boundiali"], ["N'DRI KONAN ERIC-LANDRY", "📍 Personnel de Fonondara/Boundiali"]]);
    expect(l[2]).toMatchObject({ nom: "BAMBA ALI", groupe: "CHAUFFEURS" });
  });
});
