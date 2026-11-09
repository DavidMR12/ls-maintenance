import { describe, it, expect } from "vitest";
import { avecSuperviseurs, membreConnecte } from "./index.js";

describe("superviseurs dans la liste du pointage (09/11/2026)", () => {
  const config = { superviseurs: [{ uid: "u1", nom: "OUATTARA IBRAHIMA" }, { uid: "u2", nom: "KONE TILOKENI" }, { uid: "u3", nom: "KONE ALI" }, { uid: "u4", nom: "SEKA MAX", coordinateur: true }], superviseurUids: ["u1", "u2", "u3", "u4"] };
  const liste = [{ cle: "n:kone-ali", nom: "KONE ALI", uid: null, fonction: "CHAUFFEUR" }];
  const l = avecSuperviseurs(liste, config);
  it("un superviseur absent est ajouté sous la clé de son compte, celle de Ma journée", () => {
    const m = l.find((x) => x.nom === "OUATTARA IBRAHIMA");
    expect(m).toEqual({ cle: "u:u1", nom: "OUATTARA IBRAHIMA", uid: "u1", fonction: "Superviseur" });
    expect(membreConnecte(l, { uid: "u1", nom: "OUATTARA IBRAHIMA" }, config).cle).toBe("u:u1");
    expect(l.find((x) => x.uid === "u4").fonction).toBe("Coordinateur");
  });
  it("pas de doublon ni de responsable du siège", () => {
    expect(l.filter((x) => x.nom === "KONE ALI")).toHaveLength(1);
    expect(l.some((x) => x.nom === "KONE TILOKENI")).toBe(false);
    expect(avecSuperviseurs(l, config)).toHaveLength(l.length);
  });
});
