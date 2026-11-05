// Module HSE : stocks et dotations du personnel (demande du SAF du 05/11/2026)
import { describe, it, expect } from "vitest";
import {
  nettoyerMouvement, controlerMouvement, cleArticle, cleStock, stockVide, appliquerEntree, appliquerSortie, appliquerTransfert, pmp,
  controlerRetour, decisionInitialeRetour, appliquerReintegration, inverserMouvement, ficheSalarie, dotationsRepetees, tableauDeBord,
  filtrerMouvements, lignesExport, stockFaible, gereStocksHse, voitStocksHse,
} from "./stocks.js";

const SITES = ["Tongon", "Fonondara", "Kassere", "Soubre"];
const casque = { cle: cleArticle("epi", "Casque de chantier", ""), rubrique: "epi", designation: "Casque de chantier", taille: "" };
const entree = (o = {}) => nettoyerMouvement({ sorte: "entree", rubrique: "epi", designation: "Casque de chantier", site: "Tongon", date: "2026-11-05", quantite: 10, prixUnitaire: 5000, fournisseur: "QUINCAILLERIE", facture: "F-12", ...o });

describe("Stocks HSE : saisie", () => {
  it("entrée : montant calculé, fournisseur et facture exigés", () => {
    const m = entree();
    expect(m.montant).toBe(50000);
    expect(controlerMouvement(m, { aujourdhui: "2026-11-05", sites: SITES })).toBeNull();
    expect(controlerMouvement(entree({ facture: "" }), { sites: SITES })).toMatch(/facture/);
    expect(controlerMouvement(entree({ fournisseur: "" }), { sites: SITES })).toMatch(/fournisseur/);
    expect(controlerMouvement(entree({ date: "2026-11-06" }), { aujourdhui: "2026-11-05", sites: SITES })).toMatch(/futur/);
    expect(controlerMouvement(entree({ quantite: 0 }), { sites: SITES })).toMatch(/quantité/);
    expect(controlerMouvement(entree({ site: "Ailleurs" }), { sites: SITES })).toMatch(/site/);
    // Stock initial : facture facultative
    expect(controlerMouvement(entree({ sorte: "initial", facture: "", fournisseur: "" }), { sites: SITES })).toBeNull();
  });
  it("même article = même désignation et même taille, sans accents ni casse", () => {
    expect(cleArticle("epi", "Chaussures de sécurité", "42")).toBe(cleArticle("epi", " chaussures DE securite ", "42"));
    expect(cleArticle("epi", "Chaussures de sécurité", "42")).not.toBe(cleArticle("epi", "Chaussures de sécurité", "43"));
    expect(cleStock("Tongon", casque.cle)).not.toBe(cleStock("Fonondara", casque.cle));
  });
  it("sortie : bénéficiaire ; motif pour les EPI ; état pour les équipements de vie", () => {
    const s = (o) => nettoyerMouvement({ sorte: "sortie", rubrique: "epi", designation: "Casque", site: "Tongon", date: "2026-11-05", quantite: 1, beneficiaireCle: "P_KONE ALI", motif: "premiere", ...o });
    expect(controlerMouvement(s(), { sites: SITES })).toBeNull();
    expect(controlerMouvement(s({ beneficiaireCle: "" }), { sites: SITES })).toMatch(/bénéficiaire/);
    expect(controlerMouvement(s({ motif: "" }), { sites: SITES })).toMatch(/motif/);
    expect(controlerMouvement(s({ motif: "autre" }), { sites: SITES })).toMatch(/Préciser/);
    expect(controlerMouvement(s({ rubrique: "vie", motif: "" }), { sites: SITES })).toMatch(/état/);
    expect(controlerMouvement(s({ rubrique: "vie", motif: "", etat: "neuf" }), { sites: SITES })).toBeNull();
  });
  it("transfert : site de destination différent", () => {
    const t = (o) => nettoyerMouvement({ sorte: "transfert", rubrique: "epi", designation: "Casque", site: "Tongon", siteDestination: "Soubre", date: "2026-11-05", quantite: 2, ...o });
    expect(controlerMouvement(t(), { sites: SITES })).toBeNull();
    expect(controlerMouvement(t({ siteDestination: "Tongon" }), { sites: SITES })).toMatch(/différent/);
  });
});

describe("Stocks HSE : calculs", () => {
  it("entrées au prix moyen pondéré, sortie déduite du seul site concerné, jamais au-delà du stock", () => {
    let s = appliquerEntree(stockVide("Tongon", casque), entree());
    s = appliquerEntree(s, entree({ quantite: 10, prixUnitaire: 7000 }));
    expect(s).toMatchObject({ entrees: 20, quantite: 20, valeur: 120000 });
    expect(pmp(s)).toBe(6000);
    const r = appliquerSortie(s, 3);
    expect(r).toMatchObject({ valeur: 18000, prixUnitaire: 6000 });
    expect(r.stock).toMatchObject({ sorties: 3, quantite: 17, valeur: 102000 });
    expect(() => appliquerSortie(r.stock, 18)).toThrow(/insuffisant/);
    expect(() => appliquerSortie(null, 1)).toThrow(/insuffisant/);
    // Dernières unités : toute la valeur restante, sans reste d'arrondi
    const t = appliquerEntree(stockVide("Tongon", casque), entree({ quantite: 3, prixUnitaire: 3333 }));
    t.valeur = 10000;
    expect(appliquerSortie(appliquerSortie(t, 1).stock, 2).stock.valeur).toBe(0);
  });
  it("transfert tracé : sortie d'un site, entrée sur l'autre, même valeur", () => {
    const o = appliquerEntree(stockVide("Tongon", casque), entree());
    const r = appliquerTransfert(o, stockVide("Soubre", casque), 4);
    expect(r.origine).toMatchObject({ quantite: 6, valeur: 30000, transfertsSortants: 4 });
    expect(r.destination).toMatchObject({ quantite: 4, valeur: 20000, transfertsEntrants: 4 });
    expect(() => appliquerTransfert(r.origine, r.destination, 7)).toThrow(/insuffisant/);
  });
  it("retour : jamais réintégré d'office ; usé ou endommagé = rebut ; bon = à confirmer", () => {
    expect(decisionInitialeRetour("bon")).toBe("a_confirmer");
    expect(decisionInitialeRetour("use")).toBe("rebut");
    expect(decisionInitialeRetour("endommage")).toBe("rebut");
    const sortie = { id: "s1", sorte: "sortie", quantite: 2, retourne: 1, prixUnitaire: 25000 };
    expect(controlerRetour(sortie, 1)).toBeNull();
    expect(controlerRetour(sortie, 2)).toMatch(/détient encore \(1\)/);
    expect(controlerRetour({ ...sortie, annule: { motif: "x" } }, 1)).toMatch(/introuvable/);
    const st = appliquerReintegration({ ...stockVide("Tongon", casque), quantite: 0, valeur: 0 }, { quantite: 1, prixUnitaire: 25000 });
    expect(st).toMatchObject({ retours: 1, quantite: 1, valeur: 25000 });
  });
  it("correction : effet inverse, refusée si le stock ne le permet plus ou si des retours existent", () => {
    const m = { id: "e1", ...entree() };
    const k = cleStock("Tongon", casque.cle);
    const s = appliquerEntree(stockVide("Tongon", casque), m);
    expect(inverserMouvement(m, { [k]: s })[k]).toMatchObject({ entrees: 0, quantite: 0, valeur: 0 });
    const apres = appliquerSortie(s, 8).stock;
    expect(() => inverserMouvement(m, { [k]: apres })).toThrow(/ne contient plus que 2/);
    const sortie = { id: "s1", sorte: "sortie", site: "Tongon", cle: casque.cle, quantite: 8, montant: 40000, retourne: 0 };
    expect(inverserMouvement(sortie, { [k]: apres })[k]).toMatchObject({ quantite: 10, valeur: 50000, sorties: 0 });
    expect(() => inverserMouvement({ ...sortie, retourne: 1 }, { [k]: apres })).toThrow(/retours/);
    expect(() => inverserMouvement({ ...m, annule: { motif: "x" } }, { [k]: s })).toThrow(/déjà corrigé/);
  });
  it("alerte de stock faible au seuil", () => {
    expect(stockFaible({ quantite: 2, seuil: 2 })).toBe(true);
    expect(stockFaible({ quantite: 3, seuil: 2 })).toBe(false);
    expect(stockFaible({ quantite: 0, seuil: 0 })).toBe(true);
  });
});

describe("Stocks HSE : fiche du salarié, tableau de bord, export", () => {
  const ali = { cle: "P_KONE ALI", nom: "KONE ALI", matricule: "M12", poste: "CHAUFFEUR" };
  const mv = [
    { id: "s1", sorte: "sortie", rubrique: "epi", cle: "epi_CASQUE", designation: "Casque", site: "Tongon", date: "2026-11-01", quantite: 1, montant: 5000, prixUnitaire: 5000, beneficiaire: ali, motif: "premiere" },
    { id: "s2", sorte: "sortie", rubrique: "epi", cle: "epi_CHAUSSURES_42", designation: "Chaussures", taille: "42", site: "Tongon", date: "2026-11-02", quantite: 1, montant: 18000, beneficiaire: ali },
    { id: "s3", sorte: "sortie", rubrique: "vie", cle: "vie_MATELAS", designation: "Matelas", site: "Tongon", date: "2026-11-02", quantite: 1, montant: 25000, beneficiaire: ali, retourne: 0 },
    { id: "s4", sorte: "sortie", rubrique: "vie", cle: "vie_DRAP", designation: "Drap", site: "Tongon", date: "2026-11-02", quantite: 2, montant: 8000, beneficiaire: ali, retourne: 1 },
    { id: "r1", sorte: "retour", rubrique: "vie", cle: "vie_DRAP", designation: "Drap", site: "Tongon", date: "2026-11-04", quantite: 1, montant: 4000, beneficiaire: ali, sortieId: "s4", decision: "a_confirmer" },
    { id: "s5", sorte: "sortie", rubrique: "epi", cle: "epi_CASQUE", designation: "Casque", site: "Tongon", date: "2026-11-04", quantite: 1, montant: 5000, beneficiaire: ali, motif: "remplacement" },
    { id: "s6", sorte: "sortie", rubrique: "epi", cle: "epi_CASQUE", designation: "Casque", site: "Tongon", date: "2026-11-04", quantite: 1, montant: 5000, beneficiaire: ali, annule: { motif: "erreur" } },
    { id: "e1", sorte: "entree", rubrique: "epi", cle: "epi_CASQUE", designation: "Casque", site: "Tongon", date: "2026-10-30", quantite: 10, montant: 50000, prixUnitaire: 5000, fournisseur: "QUINCAILLERIE", facture: "F-12" },
  ];
  it("fiche : dotations, situations (Remis, En dotation), valeurs ; mouvements corrigés exclus", () => {
    const f = ficheSalarie(mv, "P_KONE ALI");
    expect(f.dotations.map((d) => d.id)).toEqual(["s5", "s2", "s3", "s4", "s1"]);
    expect(Object.fromEntries(f.dotations.map((d) => [d.id, d.situation]))).toEqual({ s1: "Remis", s2: "Remis", s3: "En dotation", s4: "En dotation (1 restitué)", s5: "Remis" });
    expect(f.valeurTotale).toBe(61000);
    expect(f.valeurDetenue).toBe(57000);
  });
  it("dotations répétées : même salarié, même article", () => {
    const r = dotationsRepetees(mv, {});
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ designation: "Casque", nombre: 2, dates: ["2026-11-01", "2026-11-04"] });
  });
  it("tableau de bord : entrées, sorties, bénéficiaires, alertes", () => {
    const stocks = [{ site: "Tongon", cle: "epi_CASQUE", rubrique: "epi", designation: "Casque", quantite: 8, valeur: 40000, seuil: 2 },
      { site: "Soubre", cle: "epi_CASQUE", rubrique: "epi", designation: "Casque", quantite: 1, valeur: 5000, seuil: 2 }];
    const t = tableauDeBord(stocks, mv, { du: "2026-11-01", au: "2026-11-30" });
    expect(t).toMatchObject({ valeurStock: 45000, quantiteStock: 9, entrees: { nombre: 0 }, sorties: { nombre: 5, valeur: 61000 } });
    expect(t.parArticle[0]).toMatchObject({ quantite: 9, valeur: 45000 });
    expect(t.alertes.map((a) => a.site)).toEqual(["Soubre"]);
    expect(t.beneficiaires[0]).toMatchObject({ nom: "KONE ALI", nombre: 5 });
  });
  it("historique filtré et export Excel", () => {
    expect(filtrerMouvements(mv, { sorte: "entree" }).map((m) => m.id)).toEqual(["e1"]);
    expect(filtrerMouvements(mv, { texte: "quincaillerie" }).map((m) => m.id)).toEqual(["e1"]);
    expect(filtrerMouvements(mv, { rubrique: "vie" })).toHaveLength(3);
    const l = lignesExport(mv);
    expect(l).toHaveLength(mv.length + 1);
    expect(l[0]).toContain("Bénéficiaire");
  });
});

describe("Stocks HSE : droits", () => {
  const configRH = { habiliteUids: ["kouma", "yte"] };
  it("gèrent : HSE, RH habilitées, support ; consultent en plus : RAF, comptabilité, Direction", () => {
    expect(gereStocksHse({ uid: "a", roleCaisse: "HSE" }, configRH)).toBe(true);
    expect(gereStocksHse({ uid: "kouma", roleCaisse: "SUP" }, configRH)).toBe(true);
    expect(gereStocksHse({ uid: "x", roleCaisse: "RAF" }, configRH)).toBe(false);
    expect(gereStocksHse({ uid: "x", roleCaisse: "DG" }, configRH)).toBe(false);
    expect(voitStocksHse({ uid: "x", roleCaisse: "RAF" }, configRH)).toBe(true);
    expect(voitStocksHse({ uid: "x", roleCaisse: "CAISSE" }, configRH)).toBe(true);
    expect(voitStocksHse({ uid: "x", roleCaisse: "DG" }, configRH)).toBe(true);
    expect(voitStocksHse({ uid: "x", roleCaisse: "SUP" }, configRH)).toBe(false);
  });
});
