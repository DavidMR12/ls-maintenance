import { describe, it, expect } from "vitest";
import {
  materielDe, nettoyerCompatibilite, controlerCompatibilite, compatibilite, compatibiliteEtendue, articlesCompatibles, controlerEquivalence,
  nettoyerEquivalence, avecEquivalence, instantaneCompat, niveauConfirme, libelleCompat, modeleDe,
} from "./compatibilites.js";

// Lot P2 — compatibilités et équivalences (spécification du 19/10/2026)
const HOWO = materielDe({ id: "1791LR01", marque: "SINOTRUCK HOWO 8X4" }, { version: "WD615.47" });
const HOWO_NX = materielDe({ id: "AA-025-BJ01", marque: "SINOTRUCK HOWO 8X4 371 HP NX" });
const PELLE = materielDe({ id: "LS-061", marque: "CAT 333 — pelle hydraulique" }, {}, "CAT0333XKJ00250");
const c = (o) => nettoyerCompatibilite({ portee: "modele", modele: "SINOTRUCK HOWO 8X4", statut: "validee_ls", source: "Catalogue Sinotruk", ...o });
const art = (id, compatibilites = [], equivalences = []) => ({ id, code: `LS-PIE-MOT-00000${id.slice(1)}`, compatibilites, equivalences });

describe("Matériel et saisie", () => {
  it("modèle = libellé du registre sans la précision après « — » ; VIN des fiches comme n° de série par défaut", () => {
    expect(modeleDe("CAT 333 — pelle hydraulique")).toBe("CAT 333");
    expect(PELLE).toMatchObject({ constructeur: "CAT", modele: "CAT 333", serie: "CAT0333XKJ00250" });
  });
  it("une compatibilité confirmée exige sa source ; la portée « matériel » exige l'immatriculation", () => {
    expect(controlerCompatibilite(c({ source: "" }))[0]).toMatch(/source/);
    expect(controlerCompatibilite(c({ statut: "a_confirmer", source: "" }))).toEqual([]);
    expect(controlerCompatibilite(nettoyerCompatibilite({ portee: "materiel" }))[0]).toMatch(/immatriculation/);
    expect(libelleCompat(c({ version: "WD615", position: "Avant gauche" }))).toBe("SINOTRUCK HOWO 8X4 · version WD615 · Avant gauche");
  });
});

describe("Calcul pour un matériel (§5, recette « Modèle proche »)", () => {
  it("deux modèles proches de la même marque ne reçoivent pas automatiquement les mêmes pièces", () => {
    const a = art("a1", [c()]);
    expect(compatibilite(a, HOWO).niveau).toBe("confirmee");
    expect(compatibilite(a, HOWO_NX).niveau).toBe("inconnue");
  });
  it("une version renseignée exige la même version sur le matériel ; version inconnue → à vérifier", () => {
    const a = art("a1", [c({ version: "WD615.47" })]);
    expect(compatibilite(a, HOWO).niveau).toBe("confirmee");
    expect(compatibilite(a, { ...HOWO, version: "WD615.69" }).niveau).toBe("inconnue");
    expect(compatibilite(a, { ...HOWO, version: "" })).toMatchObject({ niveau: "a_verifier" });
  });
  it("plage de n° de série ; la règle la plus précise (matériel) l'emporte ; incompatible l'emporte à précision égale", () => {
    const p = art("a2", [nettoyerCompatibilite({ portee: "modele", modele: "CAT 333", serieDe: "CAT0333XKJ00001", serieA: "CAT0333XKJ00500", statut: "confirmee_constructeur", source: "Parts CAT" })]);
    expect(compatibilite(p, PELLE).niveau).toBe("confirmee");
    expect(compatibilite(p, { ...PELLE, serie: "CAT0333XKJ00900" }).niveau).toBe("inconnue");
    const q = art("a3", [c(), nettoyerCompatibilite({ portee: "materiel", immat: "1791LR01", statut: "incompatible", source: "Essai : raccord différent" })]);
    expect(compatibilite(q, HOWO).niveau).toBe("incompatible");
    expect(compatibilite(q, { ...HOWO, id: "1792LR01" }).niveau).toBe("confirmee");
    const r = art("a4", [c(), c({ id: "x", statut: "incompatible", source: "Notice" })]);
    expect(compatibilite(r, HOWO).niveau).toBe("incompatible");
    expect(compatibilite(art("a5", [c({ archivee: true })]), HOWO).niveau).toBe("inconnue");
  });
});

describe("Équivalences (recette « Référence équivalente »)", () => {
  const origine = art("a1", [c()]);
  it("équivalence validée → compatible par équivalence ; non validée → à confirmer (jamais certaine) ; non interchangeable → rien", () => {
    const q = { articleId: "a1", relation: "sous_conditions", conditions: "Changer le joint", statut: "validee" };
    const equiv = art("a9", [], [q]);
    expect(compatibiliteEtendue(equiv, HOWO, [origine, equiv])).toMatchObject({ niveau: "equivalence" });
    expect(compatibiliteEtendue(equiv, HOWO, [origine, equiv]).raison).toMatch(/Changer le joint/);
    const nonValidee = art("a9", [], [{ ...q, statut: "a_valider" }]);
    expect(compatibiliteEtendue(nonValidee, HOWO, [origine, nonValidee]).niveau).toBe("a_confirmer");
    const non = art("a9", [], [{ ...q, relation: "non_interchangeable" }]);
    expect(compatibiliteEtendue(non, HOWO, [origine, non]).niveau).toBe("inconnue");
    expect(compatibiliteEtendue(equiv, HOWO_NX, [origine, equiv]).niveau).toBe("inconnue");
  });
  it("une incompatibilité déclarée n'est pas levée par une équivalence", () => {
    const x = art("a9", [nettoyerCompatibilite({ portee: "materiel", immat: "1791LR01", statut: "incompatible", source: "Essai" })], [{ articleId: "a1", relation: "interchangeable", statut: "validee" }]);
    expect(compatibiliteEtendue(x, HOWO, [origine, x]).niveau).toBe("incompatible");
  });
  it("proposées d'abord : compatibles confirmées et équivalentes validées", () => {
    const e = art("a9", [], [{ articleId: "a1", relation: "interchangeable", statut: "validee" }]);
    expect(articlesCompatibles([origine, e, art("a7")], HOWO).map((a) => a.id)).toEqual(["a1", "a9"]);
    expect(niveauConfirme("a_confirmer")).toBe(false);
  });
  it("contrôles : pas elle-même, conditions et source exigées ; remplacement d'une équivalence existante", () => {
    const q = nettoyerEquivalence({ articleId: "a1", relation: "sous_conditions" });
    expect(controlerEquivalence(q, { id: "a2" }, { id: "a1" })).toEqual(["Préciser les conditions d'utilisation.", "Indiquer la source / preuve de l'équivalence."]);
    expect(controlerEquivalence(q, { id: "a1" }, { id: "a1" })[0]).toMatch(/elle-même/);
    expect(avecEquivalence([{ articleId: "a1", statut: "rejetee" }, { articleId: "b" }], { articleId: "a1", statut: "a_valider" }).map((x) => x.statut)).toEqual([undefined, "a_valider"]);
  });
  it("instantané gardé sur la ligne de demande (règle et version de la fiche)", () => {
    const a = { ...origine, versionCompat: 3 };
    expect(instantaneCompat(compatibilite(a, HOWO), a)).toMatchObject({ niveau: "confirmee", regle: a.compatibilites[0].id, version: 3 });
  });
});
