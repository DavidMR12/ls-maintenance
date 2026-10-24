import { describe, it, expect } from "vitest";
import { appliquerCorrections, motProtege, aCorriger } from "./orthographe.js";

const faute = (texte, mot, remplacement, issueType = "misspelling") => ({
  offset: texte.indexOf(mot), length: mot.length, replacements: [{ value: remplacement }], rule: { id: "R", issueType },
});

describe("Correction orthographique", () => {
  it("corrige les fautes d'orthographe et de grammaire", () => {
    const t = "Le moteur fait un brui anormal et les frein sont usé.";
    const r = appliquerCorrections(t, [faute(t, "brui", "bruit"), faute(t, "frein", "freins", "grammar"), faute(t, "usé", "usés", "grammar")]);
    expect(r.texte).toBe("Le moteur fait un bruit anormal et les freins sont usés.");
    expect(r.corrections).toHaveLength(3);
  });
  it("laisse intacts immatriculations, références, sigles et noms propres", () => {
    const t = "Camion 1791LR01 : filtre WG9100443050 changé par Boris sur le HOWO.";
    const r = appliquerCorrections(t, [faute(t, "1791LR01", "1791 LR01"), faute(t, "WG9100443050", "x"), faute(t, "Boris", "Bois"), faute(t, "HOWO", "Howo")]);
    expect(r.texte).toBe(t);
    expect(motProtege("Camion", t, 0)).toBe(false); // début de phrase : corrigeable
  });
  it("ignore le style et les suggestions hors orthographe", () => {
    const t = "Il faut changer la pièce.";
    expect(appliquerCorrections(t, [faute(t, "faut", "doit", "style")]).texte).toBe(t);
  });
  it("textes trop courts non envoyés", () => {
    expect(aCorriger("ok")).toBe(false);
    expect(aCorriger("1791LR01")).toBe(false);
    expect(aCorriger("Pneu crevé")).toBe(true);
  });
});

describe("Jargon du terrain", () => {
  it("lexique et suggestions éloignées non appliqués", () => {
    const t = "Remplacé par le pneumaticien, piéce changée.";
    const r = appliquerCorrections(t, [faute(t, "pneumaticien", "pneumatiquement"), faute(t, "piéce", "pièce")]);
    expect(r.texte).toBe("Remplacé par le pneumaticien, pièce changée.");
    const t2 = "Le graisseur est HS sur la chargeuse.";
    expect(appliquerCorrections(t2, [faute(t2, "graisseur", "chausseur")]).texte).toBe(t2);
  });
});
