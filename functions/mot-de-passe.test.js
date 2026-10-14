import { describe, it, expect } from "vitest";
import { sorteMotDePasse } from "./mot-de-passe.js";

describe("mot de passe exigé par les modules sensibles (14/10/2026)", () => {
  it("un maintenancier se connecte sans mot de passe, sauf s'il a accès au RH ou est responsable du pointage", () => {
    const sup = { categorie: "DIRECTION DE SITE", roleMaintenance: "saisie" };
    expect(sorteMotDePasse(sup)).toBeNull();
    expect(sorteMotDePasse({ ...sup, motDePasseRequis: ["pointage"] })).toBe("a_definir");
    expect(sorteMotDePasse({ ...sup, motDePasseRequis: ["rh"], motDePassePersonnel: true })).toBe("personnel");
    expect(sorteMotDePasse({ ...sup, motDePasseRequis: ["autre"] })).toBeNull();
  });
  it("rôle Caisse, administratif, Direction : inchangé", () => {
    expect(sorteMotDePasse({ roleCaisse: "SUP" })).toBe("a_definir");
    expect(sorteMotDePasse({ categorie: "ADMINISTRATION" })).toBe("a_definir");
    expect(sorteMotDePasse({ roleCaisse: "DG" })).toBe("personnel");
  });
});
