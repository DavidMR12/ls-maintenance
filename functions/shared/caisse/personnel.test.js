import { describe, it, expect } from "vitest";
import { ajouterPersonne, peutAjouterPersonne, droitAjoutPersonne } from "./personnel.js";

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
  it("les superviseurs (rôle SUP ou désignés dans les Opérations) ajoutent seulement des chauffeurs", () => {
    const cfgOps = { superviseurs: [{ uid: "s1", nom: "SUP UN" }] };
    expect(droitAjoutPersonne({ uid: "r", roles: ["RAF"] }, cfgOps)).toBe("tout");
    expect(droitAjoutPersonne({ uid: "x", roles: ["SUP"] }, null)).toBe("chauffeurs");
    expect(droitAjoutPersonne({ uid: "s1", roles: ["OPS"] }, cfgOps)).toBe("chauffeurs");
    expect(droitAjoutPersonne({ uid: "c", roles: ["CAISSE"] }, cfgOps)).toBe(null);
    expect(ajouterPersonne(liste, { nom: "TOURE ISSA", categorie: "CONDUITE D'ENGINS" }, { chauffeursSeulement: true }).erreurs).toEqual([]);
    expect(ajouterPersonne(liste, { nom: "TOURE ISSA", categorie: "ADMINISTRATION" }, { chauffeursSeulement: true }).erreurs[0]).toMatch(/seulement des chauffeurs/);
  });
});
