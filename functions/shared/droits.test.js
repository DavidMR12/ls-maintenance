import { describe, it, expect } from "vitest";
import { droitsDe, appliquerDroits, differences, refusRAF, resumeDroits, DROITS } from "./droits.js";
import { fusionnerConfigOps } from "./operations/index.js";
import { fusionnerConfigPointage } from "./pointage/index.js";
import { fusionnerConfigRH } from "./rh/index.js";

const configs = () => ({
  ops: { responsables: [{ uid: "r", nom: "RESP" }], superviseurs: [{ uid: "a", nom: "ALI", sites: ["Tongon"], horsSite: false }, { uid: "b", nom: "BEN", sites: ["Olodio"] }],
    maintenance: [], hse: [], dispatcheurs: [], tarifs: { Tongon: 1000 } },
  pointage: { actif: true, heure: "06:00", superviseurs: [{ uid: "b", nom: "BEN" }], superviseurUids: ["b"], rhUids: ["r"] },
  rh: { seuil: 3, fenetre: 30, habilites: [] },
});

describe("Fiche des droits (09/11/2026)", () => {
  it("lit les droits d'une personne dans les trois réglages", () => {
    expect(droitsDe("a", configs())).toMatchObject({ ops_superviseur: { sites: ["Tongon"], horsSite: false }, ops_responsable: false, pointage_responsable: false, rh_habilite: false });
    expect(droitsDe("r", configs())).toMatchObject({ ops_responsable: true, pointage_rh: true });
    expect(Object.keys(droitsDe("x", configs()))).toEqual(DROITS.map((d) => d.id));
  });

  it("donne et retire sans toucher aux autres personnes ni aux autres réglages", () => {
    const c = configs();
    const { configs: n, changes } = appliquerDroits(c, { uid: "a", nom: "ALI  KONE" }, {
      ops_superviseur: { sites: ["Olodio", "Tongon", "Tongon"], horsSite: true }, pointage_responsable: true, rh_habilite: true, ops_responsable: false, pointage_rh: false,
    });
    expect(changes.sort()).toEqual(["ops", "pointage", "rh"]);
    expect(n.ops.superviseurs).toEqual([{ uid: "b", nom: "BEN", sites: ["Olodio"] }, { uid: "a", nom: "ALI KONE", sites: ["Olodio", "Tongon"], horsSite: true }]);
    expect(n.ops.responsables).toEqual([{ uid: "r", nom: "RESP" }]);
    expect(n.ops.tarifs).toEqual({ Tongon: 1000 });
    expect(fusionnerConfigPointage(n.pointage)).toMatchObject({ superviseurUids: ["b", "a"], rhUids: ["r"], heure: "06:00", actif: true });
    expect(fusionnerConfigRH(n.rh).habiliteUids).toEqual(["a"]);
    expect(fusionnerConfigOps(n.ops).acteurUids).toEqual(expect.arrayContaining(["a", "b", "r"]));
    expect(c.ops.superviseurs).toHaveLength(2); // configuration d'origine intacte
    const retrait = appliquerDroits(n, { uid: "a", nom: "ALI" }, { ops_superviseur: false, pointage_responsable: false });
    expect(retrait.configs.ops.superviseurs.map((x) => x.uid)).toEqual(["b"]);
    expect(retrait.configs.pointage.superviseurs.map((x) => x.uid)).toEqual(["b"]);
    expect(appliquerDroits(c, { uid: "a", nom: "ALI" }, { ops_superviseur: { sites: ["Tongon"], horsSite: false } }).changes).toEqual([]);
  });

  it("changements en phrases claires", () => {
    const avant = { compte: { actif: true, roleMaintenance: "saisie", roleCaisse: null }, droits: droitsDe("a", configs()) };
    const l = differences(avant, { compte: { actif: true, roleMaintenance: "responsable", roleCaisse: "SUP" },
      droits: { ops_superviseur: { sites: ["Olodio"], horsSite: true }, rh_habilite: true, ops_responsable: false } });
    expect(l).toEqual([
      "Maintenance : Saisie → Responsable Maintenance",
      "Caisse : aucun → Demandeur",
      "Opérations : Superviseur de site, sites : Tongon → Olodio, Hors site",
      "RH : Habilité(e) RH donné",
    ]);
    expect(differences(avant, { compte: { ...avant.compte, actif: false }, droits: { ops_superviseur: false } })).toEqual(["Compte désactivé", "Opérations : Superviseur de site retiré"]);
    expect(differences(avant, { droits: {} })).toEqual([]);
  });

  it("RAF : tout sauf la Direction, le support et son propre compte", () => {
    expect(refusRAF({ cible: { uid: "a" }, moi: "raf", roleCaisse: "SUP" })).toBeNull();
    expect(refusRAF({ cible: { uid: "a" }, moi: "raf", roleCaisse: "DG" })).toMatch(/Direction/);
    expect(refusRAF({ cible: { uid: "d", roleCaisse: "DG" }, moi: "raf" })).toMatch(/Direction/);
    expect(refusRAF({ cible: { uid: "raf" }, moi: "raf" })).toMatch(/propres droits/);
    expect(refusRAF({ cible: { uid: "s", support: true }, moi: "raf" })).toMatch(/support/);
  });

  it("résumé pour la liste", () => {
    expect(resumeDroits({ roleMaintenance: "saisie", roleCaisse: "SUP" }, droitsDe("a", configs()))).toEqual(["Maintenance : Saisie", "Caisse : Demandeur", "Superviseur de site (Tongon)"]);
  });
});
