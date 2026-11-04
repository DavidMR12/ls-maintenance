import { describe, it, expect } from "vitest";
import { avecChauffeursDuPersonnel, clePersonne } from "./index.js";

describe("Chauffeurs ajoutés au personnel → liste du pointage (04/11/2026)", () => {
  const liste = [{ nom: "KONATE KASSOUM", uid: null, fonction: "CHAUFFEUR POIDS LOURD", cle: "n:konate-kassoum" }];
  const personnel = [
    { nom: "KONATE KASSOUM", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "KONATE OUMAR", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" },
    { nom: "TOURE ISSA", poste: "OPERATEUR PELLE", categorie: "CONDUITE D'ENGINS" },
    { nom: "KONATE LAYAMA", poste: "MENAGERE", categorie: "SERVICES GENERAUX" },
  ];
  it("un chauffeur ou conducteur d'engins ajouté est attendu, avec la même clé qu'à la main ; les autres non", () => {
    const r = avecChauffeursDuPersonnel(liste, personnel);
    expect(r.map((m) => m.nom)).toEqual(["KONATE KASSOUM", "KONATE OUMAR", "TOURE ISSA"]);
    expect(r[1]).toMatchObject({ uid: null, cle: clePersonne({ nom: "KONATE OUMAR" }), fonction: "CHAUFFEUR POIDS LOURD" });
  });
  it("jamais en double (casse, espaces) ; liste illisible : rien d'ajouté", () => {
    expect(avecChauffeursDuPersonnel(liste, [{ nom: " konate  kassoum ", categorie: "CONDUITE POIDS LOURDS" }])).toHaveLength(1);
    expect(avecChauffeursDuPersonnel(liste, null)).toEqual(liste);
  });
});
