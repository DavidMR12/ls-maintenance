import { describe, it, expect } from "vitest";
import {
  codeArticle, nettoyerArticle, nettoyerReferences, controlerArticle, manquesValidation, changerStatut, differences, scoreRecherche, rechercherArticles,
  doublonsArticle, articlePourLigne, articleDepuisLigne, fusion, stockArticle, achatsArticle, peutValiderArticle, peutCreerArticle, gabaritPropose,
  fusionnerGabarits, refPrincipale, articleUtilisable,
} from "./articles.js";

// Lot P1 — référentiel des pièces (spécification du 19/10/2026)
const art = (o = {}) => ({ id: "a1", code: "LS-PIE-HYD-000001", statut: "a_valider", ...nettoyerArticle({
  designation: "Flexible hydraulique vérin de levage", famille: "hydraulique", gabarit: "flexible", origine: "constructeur", references: [{ type: "constructeur", valeur: "4W-1234" }], ...o }) });

describe("Code LS et références", () => {
  it("code séquentiel lisible LS-PIE-HYD-000124 ; famille inconnue → DIV", () => {
    expect(codeArticle("hydraulique", 124)).toBe("LS-PIE-HYD-000124");
    expect(codeArticle("???", 7)).toBe("LS-PIE-DIV-000007");
  });
  it("format d'origine gardé, forme normalisée sans espaces ni tirets, zéros significatifs conservés, sans doublon", () => {
    const r = nettoyerReferences([{ valeur: "0 450-906 457" }, { valeur: "0450906457", type: "fournisseur" }, { valeur: "450906457" }]);
    expect(r.map((x) => x.valeur)).toEqual(["0 450-906 457", "450906457"]);
    expect(r[0].norm).toBe("0450906457");
    expect(r[1].norm).toBe("450906457"); // le zéro de tête distingue deux références
  });
  it("référence principale : la référence constructeur d'abord", () => {
    expect(refPrincipale({ references: [{ type: "fournisseur", valeur: "F1" }, { type: "constructeur", valeur: "C1" }] })).toBe("C1");
  });
});

describe("Saisie, validation et états", () => {
  it("désignation exigée à l'enregistrement ; caractéristiques limitées au gabarit", () => {
    expect(controlerArticle(nettoyerArticle({ designation: "x" }))).toContain("Désignation de la pièce (3 caractères au moins).");
    const a = nettoyerArticle({ designation: "Batterie 12V", gabarit: "batterie", attributs: { tension: "12", inconnu: "x" } });
    expect(a.attributs).toEqual({ tension: "12" });
  });
  it("validation : référence exigée ; pièce critique : caractéristiques requises du gabarit", () => {
    expect(manquesValidation(art({ references: [] }))[0]).toMatch(/référence/);
    expect(manquesValidation(art())).toEqual([]);
    const crit = art({ criticite: "critique" });
    expect(manquesValidation(crit).some((m) => /Longueur/.test(m))).toBe(true);
    expect(() => changerStatut(crit, "valider")).toThrow(/Fiche incomplète/);
    const complet = art({ criticite: "critique", attributs: { longueur: "800", diametre: "12", pression: "350", embout1: "JIC 3/4", embout2: "ORFS 90°" } });
    expect(changerStatut(complet, "valider")).toEqual({ statut: "active" });
  });
  it("une prestation se valide sans référence ni origine", () => {
    expect(manquesValidation(art({ famille: "prestation", references: [], origine: "", gabarit: "" }))).toEqual([]);
  });
  it("transitions : motif exigé, pas de remplacement par elle-même, réactivation", () => {
    const a = { ...art(), statut: "active" };
    expect(() => changerStatut(a, "suspendre")).toThrow(/motif/);
    expect(changerStatut(a, "suspendre", { motif: "Référence douteuse" }).statut).toBe("suspendue");
    expect(() => changerStatut(a, "remplacer", { motif: "Nouvelle réf", remplacant: { id: "a1" } })).toThrow(/elle-même/);
    expect(changerStatut(a, "remplacer", { motif: "Nouvelle réf", remplacant: { id: "a2", code: "LS-PIE-HYD-000002" } })).toMatchObject({ statut: "remplacee", remplacant: { id: "a2" } });
    expect(() => changerStatut(a, "valider")).toThrow(/Impossible/);
    expect(changerStatut({ ...a, statut: "obsolete" }, "reactiver", { motif: "Encore utilisée" }).statut).toBe("active");
    expect(articleUtilisable(a)).toBe(true);
    expect(articleUtilisable({ statut: "a_valider" })).toBe(false);
  });
  it("journal : ancienne et nouvelle valeur lisibles", () => {
    const d = differences(art(), art({ references: [{ valeur: "4W-9999" }], designation: "Flexible vérin" }));
    expect(d.map((x) => x.champ)).toEqual(["designation", "references"]);
    expect(d[1]).toMatchObject({ avant: "4W-1234 (Constructeur)", apres: "4W-9999 (Constructeur)" });
  });
  it("gabarit proposé d'après la désignation ; gabarits modifiables (ajout, suppression)", () => {
    expect(gabaritPropose("moteur", "Filtre à huile")).toBe("filtre");
    expect(gabaritPropose("electricite", "Batterie 180Ah")).toBe("batterie");
    const g = fusionnerGabarits({ gabarits: { courroie: null, alternateur: { nom: "Alternateur", attributs: [{ libelle: "Tension", unite: "V", requis: true }] } } });
    expect(g.courroie).toBeUndefined();
    expect(g.alternateur.attributs[0]).toMatchObject({ cle: "tension", requis: true });
  });
  it("droits : validation par M. Boris Anoma seul (TECH) et le support ; création aussi par la saisie et les superviseurs", () => {
    expect(peutValiderArticle({ uid: "b", roleCaisse: "TECH" })).toBe(true);
    expect(peutValiderArticle({ uid: "d", roleCaisse: "DG" })).toBe(true); // suppléant (Direction)
    expect(peutValiderArticle({ uid: "l", nom: "Bouandzi Isaac Loïc Kevane", roleCaisse: "SUP", roleMaintenance: "responsable" })).toBe(true); // suppléant (Loïc)
    expect(peutValiderArticle({ uid: "x", nom: "AUTRE", roleCaisse: "RAF" })).toBe(false);
    expect(peutValiderArticle({ uid: "r", roleMaintenance: "responsable" }, { maintenance: [{ uid: "r" }] })).toBe(false);
    expect(peutValiderArticle({ uid: "s", support: true })).toBe(true);
    expect(peutValiderArticle({ uid: "c", roleCaisse: "CAISSE" })).toBe(false);
    expect(peutValiderArticle({ uid: "r", roleCaisse: "RAF" })).toBe(false);
    expect(peutCreerArticle({ uid: "m", roleMaintenance: "saisie" })).toBe(true);
    expect(peutCreerArticle({ uid: "s" }, { superviseurs: [{ uid: "s" }] })).toBe(true);
    expect(peutCreerArticle({ uid: "c", roleCaisse: "CAISSE" })).toBe(false);
  });
});

describe("Recherche tolérante et doublons (§7)", () => {
  const liste = [
    { ...art(), statut: "active" },
    { ...art({ designation: "Filtre à huile moteur", famille: "moteur", gabarit: "filtre", references: [{ valeur: "LF 9009", marque: "FLEETGUARD" }] }), id: "a2", code: "LS-PIE-MOT-000002", statut: "active" },
    { ...art({ designation: "Filtre à huile ancien", famille: "moteur", references: [{ valeur: "LF-3000" }] }), id: "a3", code: "LS-PIE-MOT-000003", statut: "obsolete" },
  ];
  it("par code, référence exacte (espaces / tirets ignorés), référence partielle, mots de la désignation", () => {
    expect(rechercherArticles(liste, "ls-pie-mot-000002")[0].id).toBe("a2");
    expect(rechercherArticles(liste, "lf9009")[0].id).toBe("a2");
    expect(scoreRecherche(liste[1], "LF 9009")).toBe(90);
    expect(scoreRecherche(liste[1], "9009")).toBe(60);
    expect(rechercherArticles(liste, "filtre huile").map((a) => a.id)).toEqual(["a2", "a3"]); // active avant obsolète
    expect(rechercherArticles(liste, "fleetguard").map((a) => a.id)).toEqual(["a2"]);
    expect(rechercherArticles(liste, "4W1235")).toEqual([]); // jamais confondue avec 4W-1234
  });
  it("doublons : même référence (forte), désignation proche de même famille (proche)", () => {
    const d = doublonsArticle(nettoyerArticle({ designation: "Cartouche", famille: "moteur", references: [{ valeur: "lf9009" }] }), liste);
    expect(d[0]).toMatchObject({ force: "forte", article: { id: "a2" } });
    const p = doublonsArticle(nettoyerArticle({ designation: "Filtre huile moteur", famille: "moteur" }), liste);
    expect(p.map((x) => x.force)).toContain("proche");
    expect(doublonsArticle(liste[1], liste).some((x) => x.article.id === "a2")).toBe(false); // pas elle-même
  });
  it("ligne de demande : rattachée à la fiche de même référence (active d'abord), sinon fiche provisoire", () => {
    expect(articlePourLigne({ ref: "LF-9009" }, liste).id).toBe("a2");
    expect(articlePourLigne({ ref: "LF3000" }, liste)).toBe(null); // fiche obsolète : jamais rattachée d'office
    const p = articleDepuisLigne({ designation: "Filtre à gasoil", famille: "carburant", ref: "FS1280", unite: "pièce", photos: [{ path: "p", url: "u" }] }, { marque: "HOWO" });
    expect(p).toMatchObject({ gabarit: "filtre", marques: ["HOWO"], references: [{ valeur: "FS1280" }] });
  });
  it("fusion : références de l'autre fiche gardées (constructeur → ancienne), l'autre passe « remplacée »", () => {
    const f = fusion(liste[1], liste[2]);
    expect(f.garde.references.map((r) => `${r.valeur}:${r.type}`)).toEqual(["LF 9009:constructeur", "LF-3000:ancienne"]);
    expect(f.absorbee).toEqual({ statut: "remplacee", remplacant: { id: "a2", code: "LS-PIE-MOT-000002" } });
    expect(() => fusion(liste[1], liste[1])).toThrow();
  });
  it("stock par site (rattaché ou même référence) et achats de la fiche", () => {
    const stock = [{ site: "Tongon", part: "Filtre", ref: "LF9009", quantity: 3 }, { site: "Tengréla", articleId: "a2", part: "X", quantity: 2 }, { site: "Tongon", ref: "AUTRE", part: "Filtre à huile moteur", quantity: 9 }];
    expect(stockArticle(liste[1], stock)).toEqual([{ site: "Tongon", quantite: 3 }, { site: "Tengréla", quantite: 2 }]);
    const a = achatsArticle(liste[1], [{ id: "PDR-1", statut: "cloturee", site: "Tongon", immat: "1791LR01", soumiseLe: 5, lignes: [{ ref: "LF 9009", qte: 2, pu: 8000, fournisseur: "CFAO" }, { ref: "X", qte: 1 }] }]);
    expect(a).toEqual([expect.objectContaining({ demande: "PDR-1", qte: 2, pu: 8000 })]);
  });
});
