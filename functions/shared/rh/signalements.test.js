import { describe, it, expect } from "vitest";
import { peutSignalerRH, nettoyerSignalement, controlerSignalement, compteursCourriers, totauxParPopulation, populationDe } from "./signalements.js";
import { interventionsPneus, attribuerIncident, incidentsMaintenance } from "./tracabilite.js";
import { infosVehicule, libelleVehicule } from "../operations/index.js";
import { syntheseAccueil } from "../operations/accueil.js";

describe("Point 18 — règles des signalements et courriers RH", () => {
  const cfgOps = { responsables: [{ uid: "kamara" }], superviseurs: [{ uid: "yannick" }], dispatcheurs: [{ uid: "justin" }], maintenance: [{ uid: "boris" }] };
  it("émetteurs : Opérations, superviseurs, dispatcheurs, Maintenance responsable, Direction, support", () => {
    for (const uid of ["kamara", "yannick", "justin", "boris"]) expect(peutSignalerRH({ uid }, cfgOps)).toBe(true);
    expect(peutSignalerRH({ uid: "x", roleCaisse: "DG" }, cfgOps)).toBe(true);
    expect(peutSignalerRH({ uid: "x", roleMaintenance: "responsable" }, cfgOps)).toBe(true);
    expect(peutSignalerRH({ uid: "x", support: true }, cfgOps)).toBe(true);
    expect(peutSignalerRH({ uid: "chauffeur" }, cfgOps)).toBe(false);
    expect(peutSignalerRH({ uid: "mnt", roleMaintenance: "saisie" }, cfgOps)).toBe(false);
  });
  it("maladie : motif « Maladie », descente du site par défaut ; contrôles", () => {
    const m = nettoyerSignalement({ sorte: "maladie", cle: "P_X", site: "Tongon", date: "2026-10-21", description: "Fièvre, doit descendre" });
    expect(m).toMatchObject({ motif: "Maladie", descente: true });
    expect(controlerSignalement(m, { aujourdhui: "2026-10-21" })).toBe("");
    expect(controlerSignalement({ ...m, sorte: "" })).toMatch(/Choisir/);
  });
  it("courriers comptés par personne et par population ; annulés exclus ; filtre par année", () => {
    const ch = { cle: "P_YAO", nom: "YAO PAUL", poste: "CHAUFFEUR PL", categorie: "CONDUCTEURS" };
    const ad = { cle: "P_KONAN", nom: "KONAN AMA", poste: "COMPTABLE", categorie: "ADMINISTRATION" };
    expect(populationDe(ch)).toBe("conducteurs");
    expect(populationDe(ad)).toBe("administratif");
    const courriers = [
      { sorte: "avertissement", personne: ch, date: "2026-10-01" }, { sorte: "avertissement", personne: ch, date: "2026-10-10" },
      { sorte: "explication", personne: ch, date: "2026-09-01" }, { sorte: "explication", personne: ad, date: "2026-10-02" },
      { sorte: "avertissement", personne: ad, date: "2026-10-03", annule: true }, { sorte: "avertissement", personne: ad, date: "2025-05-03" },
    ];
    const c = compteursCourriers(courriers, { annee: "2026" });
    expect(c[0]).toMatchObject({ nom: "YAO PAUL", avertissement: 2, explication: 1, population: "conducteurs", dernier: "2026-10-10" });
    expect(c[1]).toMatchObject({ nom: "KONAN AMA", avertissement: 0, explication: 1, population: "administratif" });
    expect(totauxParPopulation(c).conducteurs).toEqual({ personnes: 1, explication: 1, avertissement: 2 });
    expect(compteursCourriers(courriers).find((x) => x.nom === "KONAN AMA").avertissement).toBe(1);
  });
});

describe("Point 12 — déclaration pneumatique liée au maintenancier et au chauffeur (dossier RH)", () => {
  it("incident pneu avec chauffeur déclaré : attribué au chauffeur (un lien manuel reste prioritaire)", () => {
    const [i] = incidentsMaintenance([{ id: "e1", type: "incident_pneu", camion: "1791LR01", ts: "2026-10-20T08:00:00Z", chauffeur_nom: "YAO PAUL", intervenant_pneu: "KOUADIO" }]);
    expect(i).toMatchObject({ chauffeur: "YAO PAUL", maintenancier: "KOUADIO" });
    expect(attribuerIncident({ ...i, chauffeurMatricule: "LS-0001" }, [], {})).toMatchObject({ statut: "confirme", matricule: "LS-0001", source: "declaration" });
    expect(attribuerIncident({ ...i, chauffeurMatricule: "LS-0001" }, [], { e1: { statut: "confirme", matricule: "LS-0002" } }).matricule).toBe("LS-0002");
  });
  it("interventions du registre : une ligne pour le chauffeur, une pour le maintenancier", () => {
    const mat = { "YAO PAUL": "LS-0001", KOUADIO: "LS-0009" };
    const l = interventionsPneus([
      { id: "j1", date: "2026-10-20", immat: "1791LR01", type: "REPARATION / CREVAISON", position: "E1G", serieRetire: "S1", chauffeur: "YAO PAUL", pneumaticien: "KOUADIO (Pneumaticien)" },
      { id: "j2", date: "2026-10-19", immat: "1791LR01", type: "PERMUTATION" },
    ], (n) => mat[n] || null);
    expect(l).toEqual([
      expect.objectContaining({ matricule: "LS-0001", role: "chauffeur", serie: "S1", maintenancier: "KOUADIO" }),
      expect.objectContaining({ matricule: "LS-0009", role: "maintenancier" }),
    ]);
  });
});

describe("Point 8 — sous-traitants et engins déclarés par les affectations", () => {
  it("infos du véhicule, libellé entre parenthèses, comptage à l'accueil", () => {
    expect(infosVehicule({ nature: "engin", sousTraitant: true, nomSousTraitant: "KONE TRANSPORT", modele: "Pelle CAT 320" })).toEqual({ nature: "engin", sousTraitant: "KONE TRANSPORT", modele: "Pelle CAT 320" });
    expect(infosVehicule({})).toEqual({ nature: "camion", sousTraitant: null, modele: "" });
    expect(libelleVehicule({ nom: "1791LR01", sousTraitant: "KONE TRANSPORT" })).toBe("1791LR01 (sous-traitant : KONE TRANSPORT)");
    const s = syntheseAccueil({ du: "2026-10-21", au: "2026-10-21", actives: [
      { type: "vehicule", nom: "A1", cle: "V_A1", contexte: "Tongon" },
      { type: "vehicule", nom: "B1", cle: "V_B1", contexte: "Tongon", sousTraitant: "KONE TRANSPORT" },
      { type: "vehicule", nom: "C1", cle: "V_C1", contexte: "Tongon", nature: "engin", sousTraitant: "X" },
    ] });
    expect(s).toMatchObject({ camions: 3, sousTraitants: 2, engins: 1 });
  });
});

describe("Sous-traitants : préfixe ST (demande des Opérations du 21/10/2026)", async () => {
  const { immatSousTraitant, libelleVehicule } = await import("../operations/index.js");
  it("ajoute « ST » sans doublon", () => {
    expect(immatSousTraitant("215 lc 01")).toBe("ST 215 LC 01");
    expect(immatSousTraitant("52460 WWci")).toBe("ST 52460 WWCI");
    expect(immatSousTraitant("ST 307 KL 03")).toBe("ST 307 KL 03");
    expect(immatSousTraitant("ST-232 LC 01")).toBe("ST 232 LC 01");
    expect(libelleVehicule({ nom: "ST 215 LC 01", sousTraitant: "Sous-traitant" })).toBe("ST 215 LC 01 (sous-traitant)");
  });
});
