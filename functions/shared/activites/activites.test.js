// Rapports d'activité : catalogue, métier, contrôles (ACT-01, ACT-05, ACT-06, REC10, REC11)
import { describe, it, expect } from "vitest";
import { CATALOGUE, METIERS, metierDe, metiersValides, peutValiderActivites, peutDeciderActivite, peutAssisterActivites, nettoyerActivite, controlerActivite, nettoyerParticipants, MAX_PARTICIPANTS } from "./index.js";

describe("rapports d'activité", () => {
  it("catalogue du cahier : huit tâches coursier ; métier tiré du rôle ; aucun champ de montant", () => {
    expect(CATALOGUE.coursier.map((a) => a.code)).toEqual(["COU01", "COU02", "COU03", "COU04", "COU05", "COU06", "COU07", "COU08"]);
    expect([metierDe({ roleCaisse: "COURSIER" }), metierDe({ roleCaisse: "RAF" }), metierDe({ roleCaisse: "CAISSE" }), metierDe({ roleCaisse: "SUP" })]).toEqual(["coursier", "finance", "finance", null]);
    expect([...CATALOGUE.coursier, ...CATALOGUE.finance].flatMap((a) => a.champs).some((c) => /montant/i.test(c.k))).toBe(false);
    expect([peutValiderActivites({ roleCaisse: "RAF" }), peutValiderActivites({ roleCaisse: "COURSIER" })]).toEqual([true, false]);
  });
  it("tous les métiers ont un menu, avec « Autre » à objet obligatoire, des codes uniques et aucun montant", () => {
    expect(Object.keys(CATALOGUE).sort()).toEqual(Object.keys(METIERS).sort());
    const tous = Object.values(CATALOGUE).flat();
    expect(new Set(tous.map((a) => a.code)).size).toBe(tous.length);
    expect(tous.flatMap((a) => a.champs).some((c) => /montant|prix|salaire/i.test(c.k))).toBe(false);
    for (const liste of Object.values(CATALOGUE)) expect(liste.at(-1).champs[0]).toMatchObject({ k: "objet", requis: true });
  });
  it("métier d'après le poste réel, du plus précis au plus général ; aucun métier par défaut (ACT-08)", () => {
    const m = (poste, categorie = "", roleCaisse = null) => metierDe({ poste, categorie, roleCaisse });
    expect([m("COURSIER MAINTENANCIER", "MAINTENANCE"), m("SUPERVISEUR HSE"), m("RHSE"), m("CHARGEE RH"), m("SUPERVISEUR MAINTENANCE"), m("SUPERVISEUR SITE"), m("ASSISTANT SUPERVISEUR"), m("CHEF CHAUFFEUR")])
      .toEqual(["coursier", "hse", "hse", "rh", "maintenance", "superviseur", "superviseur", "superviseur"]);
    expect([m("CHAUFFEUR POIDS LOURD"), m("OPERATEUR PELLE"), m("Débacheur", "MANUTENTION"), m("MÉNAGÈRE"), m("GARDIEN MAGASIN"), m("ASSISTANT LOGISTIQUE ET ADMINISTRATIF"), m("ASSISTANTE COMPTABLE"), m("DASHCAM / VIDEO SURVEILLANCE")])
      .toEqual(["chauffeur", "operateur", "logistique", "entretien", "gardiennage", "logistique", "finance", "informatique"]);
    expect([m("", "", "SUP"), m("FONCTION NOUVELLE", "ADMINISTRATION", "SUP"), m("", "", null)]).toEqual([null, null, null]);
  });
  it("ACT-04 : le responsable du métier valide, jamais sa ligne ni celle qu'il a saisie", () => {
    const sup = { uid: "s", poste: "SUPERVISEUR SITE", roleCaisse: "SUP" };
    const l = { metier: "chauffeur", uid: "x" };
    expect([peutDeciderActivite(sup, l), peutDeciderActivite({ uid: "r", roleCaisse: "RAF" }, l), peutDeciderActivite({ uid: "o", roleCaisse: "OPS" }, l), peutDeciderActivite({ uid: "d", roleCaisse: "DG" }, l)]).toEqual([true, false, true, true]);
    expect(peutDeciderActivite(sup, { ...l, saisiePar: { uid: "s" } })).toBe(false);
    expect(peutDeciderActivite({ uid: "x", roleCaisse: "DG" }, l)).toBe(false);
    expect(metiersValides({ poste: "MECANICIEN", roleMaintenance: "saisie" })).toEqual([]);
    expect(metiersValides({ poste: "RESPONSABLE MAINTENANCE ET PARC", roleCaisse: "TECH", roleMaintenance: "responsable" })).toEqual(["maintenance"]);
    expect(metiersValides({ poste: "ASSISTANTE COMPTABLE", roleCaisse: "CAISSE", roleMaintenance: "responsable" })).toEqual([]);
    expect([peutAssisterActivites(sup), peutAssisterActivites({ roleCaisse: "RAF" }), peutAssisterActivites({ roleCaisse: "CAISSE" })]).toEqual([true, true, false]);
  });
  it("ACT-02 : participants sans doublon ni auteur ; seule la ligne d'origine se décide, pas par un participant", () => {
    expect(nettoyerParticipants([" A ", "A", "MOI", "", "B"], "MOI")).toEqual(["A", "B"]);
    expect(nettoyerParticipants(undefined, "MOI")).toEqual([]);
    expect(() => nettoyerParticipants(Array.from({ length: MAX_PARTICIPANTS + 1 }, (_, i) => `P${i}`), "MOI")).toThrow(/au plus/);
    const dg = { uid: "d", roleCaisse: "DG" };
    expect(peutDeciderActivite(dg, { metier: "rh", uid: "x", communeDe: "o" })).toBe(false);
    expect(peutDeciderActivite(dg, { metier: "rh", uid: "x", participants: [{ uid: "d" }] })).toBe(false);
    expect(peutDeciderActivite(dg, { metier: "rh", uid: "x", participants: [{ uid: "e" }] })).toBe(true);
  });
  it("production avec son unité imposée ; heures dans l'ordre", () => {
    const ctl = (v, m = "chauffeur") => controlerActivite(nettoyerActivite({ statut: "terminee", resultat: "Livré à la mine", ...v }, m), m);
    expect(ctl({ code: "CHA04", champs: { production: "30" } })).toMatch(/unité/);
    expect(ctl({ code: "CHA04", champs: { production: "30", unite: "sacs" } })).toMatch(/liste/);
    expect(ctl({ code: "CHA04", champs: { production: "30,5", unite: "tonnes" } })).toBeNull();
    expect(ctl({ code: "CHA01", debut: "10:00", fin: "09:00" })).toMatch(/heure/);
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
