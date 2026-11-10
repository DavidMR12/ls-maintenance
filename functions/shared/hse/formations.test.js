import { describe, it, expect } from "vitest";
import { nettoyerFormation, controlerFormation, filtrerFormations, syntheseFormations, formationsDe, lignesExportFormations, RESULTATS } from "./formations.js";

// RH5 — formations HSE (David, 10/11/2026) : thème, date, site, formateur, participants avec présence, résultat facultatif ; sans FDFP.
const ctl = (v) => controlerFormation(nettoyerFormation(v), { aujourdhui: "2026-11-10", sites: ["Tongon", "Siège"] });
const base = { theme: "Port des EPI", date: "2026-11-09", site: "Tongon", formateur: "ANKRA KOMET", participants: [{ cle: "A" }] };

describe("formations HSE : saisie", () => {
  it("nettoyage : doublons retirés, présent par défaut, résultat seulement pour un présent", () => {
    const f = nettoyerFormation({ ...base, participants: [{ cle: "A", resultat: "acquis" }, { cle: "A" }, { cle: "B", present: false, resultat: "a_revoir" }, { cle: "C", resultat: "excellent" }] });
    expect(f.participants).toEqual([{ cle: "A", present: true, resultat: "acquis" }, { cle: "B", present: false, resultat: "" }, { cle: "C", present: true, resultat: "" }]);
    expect(Object.keys(RESULTATS)).toEqual(["acquis", "a_revoir"]);
  });
  it("contrôles", () => {
    expect(ctl(base)).toBeNull();
    expect(ctl({ ...base, theme: "x" })).toMatch(/thème/);
    expect(ctl({ ...base, date: "" })).toMatch(/date/);
    expect(ctl({ ...base, date: "2026-11-11" })).toMatch(/futur/);
    expect(ctl({ ...base, site: "Lune" })).toMatch(/Site inconnu/);
    expect(ctl({ ...base, formateur: "" })).toMatch(/formateur/);
    expect(ctl({ ...base, participants: [] })).toMatch(/au moins un participant/);
  });
});

describe("formations HSE : consultation", () => {
  const liste = [
    { id: "1", theme: "Port des EPI", date: "2026-11-02", site: "Tongon", formateur: "ANKRA", participants: [{ cle: "A", nom: "KONE ALI", present: true, resultat: "acquis" }, { cle: "B", nom: "YAO AWA", present: false, resultat: "" }], par: { nom: "ANKRA" } },
    { id: "2", theme: "Conduite défensive", date: "2026-11-08", site: "Siège", formateur: "CABINET X", participants: [{ cle: "A", nom: "KONE ALI", present: true, resultat: "a_revoir" }] },
    { id: "3", theme: "Erreur", date: "2026-11-09", site: "Tongon", formateur: "Y", participants: [{ cle: "A", present: true }], annulee: { motif: "doublon" } },
  ];
  it("filtres : site, période, recherche (thème, participant, sans accents)", () => {
    expect(filtrerFormations(liste, { site: "Tongon" }).map((f) => f.id)).toEqual(["3", "1"]);
    expect(filtrerFormations(liste, { du: "2026-11-05", au: "2026-11-08" }).map((f) => f.id)).toEqual(["2"]);
    expect(filtrerFormations(liste, { q: "yao" }).map((f) => f.id)).toEqual(["1"]);
    expect(filtrerFormations(liste, { q: "defensive" }).map((f) => f.id)).toEqual(["2"]);
  });
  it("chiffres (annulées exclues), formations d'une personne, export", () => {
    expect(syntheseFormations(liste)).toEqual({ formations: 2, presents: 2, absents: 1, acquis: 1, aRevoir: 1, personnes: 1 });
    expect(formationsDe(liste, "A").map((x) => [x.theme, x.resultat])).toEqual([["Conduite défensive", "a_revoir"], ["Port des EPI", "acquis"]]);
    const csv = lignesExportFormations(liste);
    expect(csv).toHaveLength(4);
    expect(csv[1]).toEqual(["02/11/2026", "Port des EPI", "Tongon", "ANKRA", "", "KONE ALI", "", "", "Présent", "Acquis", "ANKRA"]);
  });
});
