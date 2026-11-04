// Planning → Pointage : comptes reliés par le nom, pointage du superviseur pour lui-même, lecture RH / finance (04/11/2026)
import { describe, it, expect } from "vitest";
import { avecComptes, membreConnecte, lecteurPointage } from "./index.js";

describe("comptes des personnes attendues", () => {
  const liste = [{ cle: "n:kone-ali", nom: "KONE Ali", uid: null }, { cle: "n:yao-paul", nom: "YAO PAUL", uid: null }, { cle: "u:z", nom: "ZAN", uid: "z" }];
  it("relie le compte au même nom sans changer la clé ; homonymes et comptes inactifs ignorés", () => {
    const r = avecComptes(liste, [{ uid: "a", nom: "KONÉ ALI" }, { uid: "y1", nom: "YAO PAUL" }, { uid: "y2", nom: "Yao Paul" }, { uid: "z2", nom: "ZAN", actif: false }]);
    expect(r[0]).toEqual({ cle: "n:kone-ali", nom: "KONE Ali", uid: "a" });
    expect(r[1].uid).toBeNull();
    expect(r[2].uid).toBe("z");
  });
  it("un compte déjà pris dans la liste n'est pas donné deux fois", () => {
    expect(avecComptes([{ cle: "n:zan", nom: "ZAN", uid: null }, { cle: "u:z", nom: "ZAN 2", uid: "z" }], [{ uid: "z", nom: "ZAN" }])[0].uid).toBeNull();
  });
  it("la personne connectée : par son compte, ou superviseur du Pointage hors liste", () => {
    const l = avecComptes(liste, [{ uid: "a", nom: "KONE ALI" }]);
    expect(membreConnecte(l, { uid: "a", nom: "KONE ALI" }, {}).cle).toBe("n:kone-ali");
    expect(membreConnecte(l, { uid: "s", nom: "SUP" }, { superviseurUids: ["s"] })).toEqual({ cle: "u:s", nom: "SUP", uid: "s", fonction: "Superviseur" });
    expect(membreConnecte(l, { uid: "x", nom: "X" }, { superviseurUids: ["s"] })).toBeNull();
  });
  it("lecture de tous les pointages : RAF, comptabilité, RH habilités", () => {
    expect([lecteurPointage({ roleCaisse: "RAF" }), lecteurPointage({ roleCaisse: "CAISSE" }), lecteurPointage({ uid: "h" }, ["h"]), lecteurPointage({ roleCaisse: "SUP", uid: "x" }, ["h"])])
      .toEqual([true, true, true, false]);
  });
});
