import { describe, it, expect } from "vitest";
import { ajouterPersonne, peutAjouterPersonne, droitAjoutPersonne, validerPersonnel, nomsProches, siteDuPersonnel, modifierPersonneListe } from "./personnel.js";

const liste = [{ nom: "KONE ALI", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS", site: "" }];

describe("Ajout d'une personne au personnel", () => {
  it("la RAF, la Direction et le support ajoutent ; pas les autres rôles", () => {
    expect(peutAjouterPersonne({ roles: ["RAF"] })).toBe(true);
    expect(peutAjouterPersonne({ roles: ["DG"] })).toBe(true);
    expect(peutAjouterPersonne({ roles: [], support: true })).toBe(true);
    expect(peutAjouterPersonne({ roles: ["CAISSE"] })).toBe(false);
    expect(peutAjouterPersonne({ roles: ["SUP"] })).toBe(false);
  });
  it("ajoute sans toucher au reste, nom en majuscules, liste rangée par catégorie puis nom", () => {
    const r = ajouterPersonne(liste, { nom: "  fofana  harouna ", poste: "CHAUFFEUR POIDS LOURD", categorie: "conduite poids lourds", site: "Tongon" });
    expect(r.erreurs).toEqual([]);
    expect(r.nom).toBe("FOFANA HAROUNA");
    expect(r.personnel).toEqual([{ nom: "FOFANA HAROUNA", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS", site: "Tongon" }, liste[0]]);
  });
  it("mêmes noms dans un autre ordre : refusé à l'ajout et dans la liste entière", () => {
    const l = [{ nom: "OUMAR KONATE", poste: "", categorie: "CONDUITE POIDS LOURDS", site: "" }];
    expect(ajouterPersonne(l, { nom: "Konate Oumar", categorie: "CONDUITE POIDS LOURDS" }).erreurs[0]).toMatch(/OUMAR KONATE.*même personne/);
    expect(validerPersonnel([...l, { nom: "KONATE OUMAR" }]).erreurs[0]).toMatch(/autre ordre/);
  });
  it("nom très proche : à confirmer, puis accepté", () => {
    const l = [{ nom: "DOUMBIA SOULEYMANE", poste: "", categorie: "CONDUITE POIDS LOURDS", site: "" }];
    const r = ajouterPersonne(l, { nom: "DOUMBIA SOULEYMANE 2", categorie: "CONDUITE POIDS LOURDS" });
    expect(r.erreurs[0]).toMatch(/confirmez/);
    expect(r.proches[0].nom).toBe("DOUMBIA SOULEYMANE");
    expect(ajouterPersonne(l, { nom: "DOUMBIA SOULEYMANE 2", categorie: "CONDUITE POIDS LOURDS" }, { confirmeProche: true }).erreurs).toEqual([]);
    expect(nomsProches("KONATE KASSOUM", [{ nom: "KONATE OUMAR" }])).toEqual([]);
  });
  it("sites aux noms de l'application quand il n'y a aucun doute ; les autres gardés", () => {
    expect(["TONGON", "SIEGE", "—", "", "SOUBRE", "BOUNDIALI", "KORHOGO", "KASSERE", "COMMUNAUTE TONGON", "MOJ"].map(siteDuPersonnel))
      .toEqual(["Tongon", "Siège LS", "", "", "PFO Soubré", "Fonondara/Boundiali", "Korhogo", "KASSERE", "COMMUNAUTE TONGON", "MOJ"]);
    expect(validerPersonnel([{ nom: "B NOM", categorie: "Z", site: "TONGON" }, { nom: "A NOM", categorie: "Z" }, { nom: "C NOM", categorie: "A" }]).personnel.map((p) => p.nom))
      .toEqual(["C NOM", "A NOM", "B NOM"]);
  });
  it("refuse un nom déjà présent ou vide", () => {
    expect(ajouterPersonne(liste, { nom: "kone ali" }).erreurs[0]).toMatch(/déjà dans la liste/);
    expect(ajouterPersonne(liste, { nom: "kone ali 2" }, { confirmeProche: true }).erreurs).toEqual([]);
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

describe("Modification d'une personne (tableau du personnel)", () => {
  const l = [{ nom: "A NOM", poste: "", categorie: "Z", site: "" }, { nom: "B NOM", poste: "", categorie: "Z", site: "" }];
  it("modifie, retire, refuse un doublon ou une personne disparue", () => {
    expect(modifierPersonneListe(l, "A NOM", { nom: "a nom", poste: "Chauffeur", categorie: "Z", site: "TONGON" }).personnel[0]).toEqual({ nom: "A NOM", poste: "Chauffeur", categorie: "Z", site: "Tongon" });
    expect(modifierPersonneListe(l, "B NOM", null).personnel.map((p) => p.nom)).toEqual(["A NOM"]);
    expect(modifierPersonneListe(l, "A NOM", { nom: "NOM B", categorie: "Z" }).erreurs[0]).toMatch(/autre ordre/);
    expect(modifierPersonneListe(l, "C NOM", null).erreurs[0]).toMatch(/plus dans la liste/);
  });
});
