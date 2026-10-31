import { describe, it, expect } from "vitest";
import { ajouterPersonne, peutAjouterPersonne } from "./personnel.js";

const liste = [{ nom: "KONE ALI", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS", site: "" }];

describe("Ajout d'une personne au personnel", () => {
  it("la RAF, la Direction et le support ajoutent ; pas les autres rôles", () => {
    expect(peutAjouterPersonne({ roles: ["RAF"] })).toBe(true);
    expect(peutAjouterPersonne({ roles: ["DG"] })).toBe(true);
    expect(peutAjouterPersonne({ roles: [], support: true })).toBe(true);
    expect(peutAjouterPersonne({ roles: ["CAISSE"] })).toBe(false);
    expect(peutAjouterPersonne({ roles: ["SUP"] })).toBe(false);
  });
  it("ajoute à la fin sans toucher au reste, nom en majuscules", () => {
    const r = ajouterPersonne(liste, { nom: "  fofana  harouna ", poste: "CHAUFFEUR POIDS LOURD", categorie: "conduite poids lourds", site: "Tongon" });
    expect(r.erreurs).toEqual([]);
    expect(r.nom).toBe("FOFANA HAROUNA");
    expect(r.personnel).toEqual([liste[0], { nom: "FOFANA HAROUNA", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS", site: "Tongon" }]);
  });
  it("refuse un nom déjà présent ou vide", () => {
    expect(ajouterPersonne(liste, { nom: "kone ali" }).erreurs[0]).toMatch(/déjà dans la liste/);
    expect(ajouterPersonne(liste, { nom: "kone ali 2" }).erreurs).toEqual([]);
    expect(ajouterPersonne(liste, { nom: "" }).erreurs[0]).toMatch(/obligatoire/);
    expect(ajouterPersonne(liste, { nom: "AB" }).erreurs[0]).toMatch(/trop court/);
  });
});
