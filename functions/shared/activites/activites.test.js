// Rapports d'activité : catalogue, métier, contrôles (ACT-01, ACT-05, ACT-06, REC10, REC11)
import { describe, it, expect } from "vitest";
import { CATALOGUE, metierDe, peutValiderActivites, nettoyerActivite, controlerActivite } from "./index.js";

describe("rapports d'activité", () => {
  it("catalogue du cahier : huit tâches coursier ; métier tiré du rôle ; aucun champ de montant", () => {
    expect(CATALOGUE.coursier.map((a) => a.code)).toEqual(["COU01", "COU02", "COU03", "COU04", "COU05", "COU06", "COU07", "COU08"]);
    expect([metierDe({ roleCaisse: "COURSIER" }), metierDe({ roleCaisse: "RAF" }), metierDe({ roleCaisse: "CAISSE" }), metierDe({ roleCaisse: "SUP" })]).toEqual(["coursier", "finance", "finance", null]);
    expect([...CATALOGUE.coursier, ...CATALOGUE.finance].flatMap((a) => a.champs).some((c) => /montant/i.test(c.k))).toBe(false);
    expect([peutValiderActivites({ roleCaisse: "RAF" }), peutValiderActivites({ roleCaisse: "COURSIER" })]).toEqual([true, false]);
  });
  it("seuls les champs de l'activité sont gardés", () => {
    const l = nettoyerActivite({ code: "COU01", champs: { reference: " P 12 ", montant: "9000" }, statut: "terminee", resultat: "Remis à l'accueil" }, "coursier");
    expect(l).toMatchObject({ libelle: "Dépôt de courrier", champs: { reference: "P 12" } });
    expect(controlerActivite(l, "coursier")).toBeNull();
  });
  it("REC10 : une course échouée exige un motif ; « fait » ne suffit pas ; « Autre » exige l'objet ; un autre métier est refusé", () => {
    const ctl = (v, m = "coursier") => controlerActivite(nettoyerActivite(v, m), m);
    const base = { code: "COU01", statut: "bloquee", resultat: "Destinataire absent" };
    expect(ctl(base)).toMatch(/motif/);
    expect(ctl({ ...base, motif: "Bureau fermé" })).toBeNull();
    expect(ctl({ ...base, statut: "terminee", resultat: "Fait." })).toMatch(/résultat/);
    expect(ctl({ code: "COU08", statut: "terminee", resultat: "Course faite" })).toMatch(/Objet/);
    expect(ctl({ code: "FIN01", statut: "terminee", resultat: "Pièces saisies" })).toMatch(/activité/);
    expect(ctl({ code: "FIN01", statut: "terminee", resultat: "Pièces saisies" }, "finance")).toBeNull();
  });
});
