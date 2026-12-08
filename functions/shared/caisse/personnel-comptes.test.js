import { describe, it, expect } from "vitest";
import { comptesVersPersonnel, personneDuCompte } from "./personnel.js";

const liste = [{ nom: "KONE ALI", poste: "Chauffeur", categorie: "CONDUITE POIDS LOURDS", site: "Tongon" }, { nom: "TRAORE IBRAHIMA", categorie: "DIRECTION DE SITE" }];
describe("comptes ajoutés à la liste du personnel (v378)", () => {
  it("ajoute un compte actif absent, avec catégorie et poste déduits du rôle", () => {
    const r = comptesVersPersonnel(liste, [{ nom: "N'GUESSAN KOFFI JULES", roleCaisse: "SUP", actif: true }]);
    expect(r.ajouts).toEqual(["N'GUESSAN KOFFI JULES"]);
    expect(r.personnel.find((p) => p.nom === "N'GUESSAN KOFFI JULES")).toMatchObject({ categorie: "DIRECTION DE SITE", poste: "Superviseur" });
  });
  it("ne double jamais : même nom, autre ordre, compte inactif, nom très proche", () => {
    const r = comptesVersPersonnel(liste, [{ nom: "Kone Ali" }, { nom: "ALI KONE" }, { nom: "TRAORE MOUSSA", actif: false }, { nom: "TRAORE IBRAHIM" }]);
    expect(r.ajouts).toEqual([]);
    expect(r.proches.map((x) => x.nom)).toEqual(["TRAORE IBRAHIM"]);
  });
  it("garde la catégorie et le poste saisis sur le compte", () => {
    expect(personneDuCompte({ nom: "a b c", categorie: "Maintenance", poste: "Mécanicien", roleCaisse: "SUP" })).toMatchObject({ categorie: "MAINTENANCE", poste: "Mécanicien" });
  });
});
