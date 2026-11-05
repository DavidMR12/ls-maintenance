import { describe, it, expect } from "vitest";
import { avecCoordinateurs, fusionnerConfigPointage } from "./index.js";
import { fusionnerConfigOps } from "../operations/index.js";

// Demande de David du 05/11/2026 : TRAORE IBRAHIMA, coordinateur des Opérations, doit pouvoir faire les pointages
describe("Coordinateurs des Opérations = responsables du Pointage", () => {
  const pointage = fusionnerConfigPointage({ actif: true, superviseurs: [{ uid: "s1", nom: "BADJI OMAR" }] });
  const ops = fusionnerConfigOps({ coordinateurs: [{ uid: "c1", nom: "TRAORE IBRAHIMA" }, { uid: "s1", nom: "BADJI OMAR" }] });
  it("ajoutés aux responsables, sans doublon", () => {
    const c = avecCoordinateurs(pointage, ops);
    expect(c.superviseurUids).toEqual(["s1", "c1"]);
    expect(c.superviseurs.find((x) => x.uid === "c1")).toMatchObject({ nom: "TRAORE IBRAHIMA", coordinateur: true });
  });
  it("sans coordinateur ou configuration des Opérations illisible : rien ne change", () => {
    expect(avecCoordinateurs(pointage, null)).toBe(pointage);
    expect(avecCoordinateurs(pointage, fusionnerConfigOps({}))).toBe(pointage);
  });
  it("les règles lisent coordinateurUids dans la configuration des Opérations", () => {
    expect(ops.coordinateurUids).toEqual(["c1", "s1"]);
  });
});
