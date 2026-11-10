import { describe, it, expect } from "vitest";
import { avecChauffeursDuPersonnel, clePersonne } from "./index.js";
import { estChauffeur } from "../rations/index.js";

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
  it("synchro : un seul KONATE OUMAR quel que soit l'ordre des mots, celui du personnel est gardé", () => {
    const enregistree = [
      { nom: "KONATE OUMAR", uid: null, fonction: "CHAUFFEUR POIDS LOURD", cle: "n:konate-oumar" },
      { nom: "OUMAR KONATE", uid: null, fonction: "CHAUFFEUR POIDS LOURD", cle: "n:oumar-konate" },
    ];
    const r = avecChauffeursDuPersonnel(enregistree, [{ nom: "OUMAR KONATE", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" }]);
    expect(r.map((m) => m.cle)).toEqual(["n:oumar-konate"]);
  });
  it("synchro : un chauffeur retiré du personnel n'est plus attendu ; un compte ou un autre métier reste", () => {
    const enregistree = [
      { nom: "ANCIEN CHAUFFEUR", uid: null, fonction: "CHAUFFEUR POIDS LOURD", cle: "n:ancien-chauffeur" },
      { nom: "ANCIEN OPERATEUR", uid: null, fonction: "OPERATEUR DE PELLE", cle: "n:ancien-operateur" },
      { nom: "SUPERVISEUR X", uid: null, fonction: "SUPERVISEUR", cle: "n:superviseur-x" },
      { nom: "COMPTE Y", uid: "u1", fonction: "CHAUFFEUR POIDS LOURD", cle: "u:u1" },
    ];
    const r = avecChauffeursDuPersonnel(enregistree, [{ nom: "AUTRE PERSONNE", categorie: "SERVICES GENERAUX" }]);
    expect(r.map((m) => m.nom)).toEqual(["SUPERVISEUR X", "COMPTE Y"]);
    // Liste du personnel illisible : rien n'est retiré
    expect(avecChauffeursDuPersonnel(enregistree, [])).toHaveLength(4);
  });
  it("le compte l'emporte sur la ligne sans compte du même nom inversé", () => {
    const r = avecChauffeursDuPersonnel([
      { nom: "OUMAR KONATE", uid: null, fonction: "CHAUFFEUR POIDS LOURD", cle: "n:oumar-konate" },
      { nom: "KONATE OUMAR", uid: "u9", fonction: "CHAUFFEUR POIDS LOURD", cle: "u:u9" },
    ], [{ nom: "OUMAR KONATE", categorie: "CONDUITE POIDS LOURDS" }]);
    expect(r.map((m) => m.cle)).toEqual(["u:u9"]);
  });
});

describe("Débâcheurs attendus d'office (10/11/2026, Tongon)", () => {
  it("catégorie MANUTENTION ou poste débâcheur : attendus, fonction = poste (pas « chauffeur » : ration du personnel sans camion)", () => {
    const personnel = [
      { nom: "OUATTARA BEH", poste: "DEBACHEUR", categorie: "MANUTENTION" },
      { nom: "SORO DEKATINAN", poste: "Bâcheur", categorie: "" },
      { nom: "KONATE LAYAMA", poste: "MENAGERE", categorie: "SERVICES GENERAUX" },
    ];
    const r = avecChauffeursDuPersonnel([], personnel);
    expect(r.map((m) => m.nom)).toEqual(["OUATTARA BEH", "SORO DEKATINAN"]);
    expect(r[0]).toMatchObject({ uid: null, fonction: "DEBACHEUR", cle: clePersonne({ nom: "OUATTARA BEH" }) });
    expect(estChauffeur(r[0].fonction, "")).toBe(false);
  });
});

describe("Maintenanciers de terrain attendus d'office (10/11/2026, Tongon)", () => {
  it("catégorie MAINTENANCE : mécaniciens, pneumaticiens, aides attendus ; encadrement et coursier non", () => {
    const personnel = [
      { nom: "DIANDA DAOUDA", poste: "MECANICIEN", categorie: "MAINTENANCE" },
      { nom: "COULIBALY YAYA", poste: "AIDE-PNEUMATICIEN", categorie: "MAINTENANCE" },
      { nom: "OUATTARA ALASSANE", poste: "AIDE MAINTENANCIER", categorie: "MAINTENANCE" },
      { nom: "ANOMAN ASSEMIEN BORIS DIDIER", poste: "RESPONSABLE MAINTENANCE ET PARC", categorie: "MAINTENANCE" },
      { nom: "BOUANDZI ISAAC LOIC KEVANE", poste: "ASSISTANT MAINTENANCE ET PARC", categorie: "MAINTENANCE" },
      { nom: "GNINION BONNAILLET AIMEE STEPHANIE", poste: "SUPERVISEUR MAINTENANCE", categorie: "MAINTENANCE" },
      { nom: "TRAORE NAMORY", poste: "COURSIER MAINTENANCIER", categorie: "MAINTENANCE" },
    ];
    const r = avecChauffeursDuPersonnel([], personnel);
    expect(r.map((m) => m.nom)).toEqual(["DIANDA DAOUDA", "COULIBALY YAYA", "OUATTARA ALASSANE"]);
    expect(r[0]).toMatchObject({ uid: null, fonction: "MECANICIEN" });
    expect(estChauffeur(r[0].fonction, "")).toBe(false);
  });
});
