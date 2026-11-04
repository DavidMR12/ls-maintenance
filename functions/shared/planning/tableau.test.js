import { describe, it, expect } from "vitest";
import {
  personnesDuPlanning, tableauDuJour, besoinsSites, totalFlotte, effectifsParSite, camionsDuChauffeur, historiqueCamion, enginsEnDouble,
  periodes, textePlanningPersonne, textePlanningSite, lienWhatsApp, lignesGrille, abregeSite, lundiDe, plusLongueSerie, bilanPersonne,
  estChauffeurPlanning, estOperateur, estSuperviseur, estHse, estMecanicien,
} from "./tableau.js";
import { casesReprise } from "./grille.js";

const fiche = (nom, poste, site) => ({ nom, poste, site, situation: "activite" });
const P = personnesDuPlanning(
  [fiche("KONE ALI", "chauffeur", "Tongon"), fiche("YAO PAUL", "chauffeur", "Tongon"), fiche("OPE ZAN", "chauffeur", "Tongon"), fiche("MEC SEKOU", "maintenancier", "Tongon"), fiche("SUP ANNE", "superviseur", "Tongon"), fiche("HSE ADAMA", "superviseur", "Tongon"), fiche("SANS SITE", "administratif", "")],
  [{ nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" }, { nom: "OPE ZAN", poste: "OPERATEUR DE PELLE", categorie: "CONDUITE D'ENGINS" },
    { nom: "MEC SEKOU", poste: "MECANICIEN", categorie: "MAINTENANCE" }, { nom: "SUP ANNE", poste: "SUPERVISEUR SITE", categorie: "DIRECTION DE SITE" }, { nom: "HSE ADAMA", poste: "SUPERVISEUR HSE", categorie: "DIRECTION DE SITE" }],
);
const par = (nom) => P.find((e) => e.nom === nom);
const plan = (o) => new Map(Object.entries(o));

describe("Personnes du planning", () => {
  it("reprend la fonction et la catégorie, ou les déduit du poste si la liste du personnel n'est pas lisible", () => {
    expect(par("OPE ZAN")).toMatchObject({ fonction: "OPERATEUR DE PELLE", categorie: "CONDUITE D'ENGINS", cle: "OPE ZAN" });
    expect(par("YAO PAUL")).toMatchObject({ fonction: "Chauffeur", categorie: "CONDUITE POIDS LOURDS" });
    expect(P[0].categorie).toBe("ADMINISTRATION");
  });
  it("classe les métiers ; un superviseur HSE compte en HSE, pas comme superviseur de site", () => {
    expect(estChauffeurPlanning(par("KONE ALI"))).toBe(true);
    expect(estChauffeurPlanning(par("OPE ZAN"))).toBe(false);
    expect(estOperateur(par("OPE ZAN"))).toBe(true);
    expect(estMecanicien(par("MEC SEKOU"))).toBe(true);
    expect(estMecanicien({ fonction: "AIDE MECANICIEN" })).toBe(false);
    expect(estSuperviseur(par("SUP ANNE"))).toBe(true);
    expect(estSuperviseur(par("HSE ADAMA"))).toBe(false);
    expect(estHse(par("HSE ADAMA"))).toBe(true);
    expect(estHse({ fonction: "RHSE" })).toBe(true);
  });
});

describe("Tableau de bord du jour", () => {
  const j = "2026-10-31";
  const p = plan({
    "KONE ALI": { [j]: { c: "M", s: "Abidjan", e: "AA635JV01" }, "2026-10-01": { c: "J", s: "", e: "AA635JV01" } },
    "YAO PAUL": { [j]: { c: "J", s: "", e: "1793LR01" }, "2026-10-02": { c: "J", s: "", e: "AA635JV01" } },
    "OPE ZAN": { [j]: { c: "R", s: "" } },
    "MEC SEKOU": { [j]: { c: "AB", s: "" } },
  });
  const d = tableauDuJour(p, P, j, ["Tongon", "Abidjan"], []);
  it("compte le personnel et sépare les camions sur site et hors site", () => {
    expect(d.kpi).toEqual({ travail: 2, repos: 1, absents: 1, nonPlanifies: 3, camionsSurSite: 1, camionsHorsSite: 1 });
    expect(d.horsSite[0]).toMatchObject({ immat: "AA635JV01", habituel: "Tongon", site: "Abidjan" });
  });
  it("chaque chiffre a sa liste (tuiles cliquables)", () => {
    for (const k of Object.keys(d.kpi)) expect(d.detail[k]).toHaveLength(d.kpi[k]);
    expect(d.detail.absents.map((x) => x.e.nom)).toEqual(["MEC SEKOU"]);
    expect(d.detail.repos[0]).toMatchObject({ e: { nom: "OPE ZAN" }, c: { c: "R" } });
    expect(d.detail.nonPlanifies.every((x) => x.c === null)).toBe(true);
    expect(d.detail.camionsHorsSite[0]).toMatchObject({ immat: "AA635JV01", e: { nom: "KONE ALI" } });
  });
  it("range les chauffeurs à part ; un jour vide reste sur le site d'affectation", () => {
    const t = d.sites.find((s) => s.site === "Tongon");
    expect(t.chauffeurs.map((x) => x.e.nom)).toEqual(["YAO PAUL"]);
    expect(t.affectes).toBe(6);
    expect(t.np).toBe(2);
    expect(d.sites.at(-1).site).toBe("Sans site fixe");
  });
  it("garde un seul camion pour deux chauffeurs le même jour, et le signale", () => {
    const q = plan({ "KONE ALI": { [j]: { c: "J", s: "", e: "1793LR01" } }, "YAO PAUL": { [j]: { c: "J", s: "", e: "1793lr01" } } });
    expect(tableauDuJour(q, P, j, ["Tongon"], []).kpi.camionsSurSite).toBe(1);
    expect(enginsEnDouble(q, P, [j])).toEqual(new Set([`KONE ALI|${j}`, `YAO PAUL|${j}`]));
  });
});

describe("Effectif minimum", () => {
  const veille = "2026-10-30"; const j = "2026-10-31";
  it("compte les camions et engins de la veille, hors garage, sans compenser d'un site à l'autre", () => {
    const p = plan({
      "KONE ALI": { [veille]: { c: "J", s: "", e: "C1" }, [j]: { c: "J", s: "" } },
      "YAO PAUL": { [veille]: { c: "M", s: "", e: "C2" }, [j]: { c: "J", s: "" } },
      "OPE ZAN": { [veille]: { c: "J", s: "", e: "E1" } },
      "MEC SEKOU": { [j]: { c: "J", s: "" } },
    });
    const l = besoinsSites(p, P, j, ["Tongon"], []);
    expect(l[0]).toMatchObject({ site: "Tongon", camions: 1, engins: 1, besoin: { chauffeurs: 1, operateurs: 1, mecaniciens: 1, superviseurs: 1, hse: 0 } });
    expect(l[0].planifie).toEqual({ chauffeurs: 2, operateurs: 0, mecaniciens: 1, superviseurs: 0, hse: 0 });
    expect(l[0].manque).toEqual({ chauffeurs: 0, operateurs: 1, mecaniciens: 0, superviseurs: 1, hse: 0 });
    expect(totalFlotte(l)).toMatchObject({ camions: 1, engins: 1, minimum: 4, planifies: 3, totalManque: 2, sitesSousEffectif: 1 });
  });
  it("exige un HSE dès 7 véhicules et suit le type donné par la flotte", () => {
    const cases = Object.fromEntries(["KONE ALI"].map((n) => [n, { [veille]: { c: "J", s: "", e: "E9" } }]));
    expect(besoinsSites(plan(cases), P, j, ["Tongon"], [{ immat: "E9", type: "engin" }])[0]).toMatchObject({ camions: 0, engins: 1 });
    const beaucoup = P.slice(0, 7).map((e, i) => [e.cle, { [veille]: { c: "J", s: "Tongon", e: `C${i}` } }]);
    const flotte = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ immat: `C${i}`, type: "camion" }));
    expect(besoinsSites(plan(Object.fromEntries(beaucoup)), P, j, ["Tongon"], flotte)[0].besoin.hse).toBe(1);
  });
  it("ignore le siège et le hors site", () => {
    expect(besoinsSites(plan({ "KONE ALI": { [veille]: { c: "J", s: "Siège LS", e: "C1" } } }), P, j, ["Tongon"], [])).toEqual([]);
  });
});

describe("Par site, fiches et partage", () => {
  const p = plan({ "KONE ALI": { "2026-10-01": { c: "J", s: "", e: "C1" }, "2026-10-02": { c: "J", s: "", e: "C1" }, "2026-10-03": { c: "V", s: "Korhogo", e: "C1", n: "Trajet" }, "2026-10-04": { c: "R", s: "" } } });
  it("donne l'effectif du jour par site", () => {
    expect(effectifsParSite(p, P, "2026-10-03", ["Tongon", "Korhogo"]).slice(0, 2)).toEqual([
      { site: "Tongon", affectes: 6, J: 0, N: 0, A: 0, R: 0 }, { site: "Korhogo", affectes: 0, J: 0, N: 0, A: 1, R: 0 },
    ]);
  });
  it("regroupe les périodes et les camions conduits", () => {
    const e = par("KONE ALI"); const jours = ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"];
    expect(periodes(p, e, jours).map((x) => [x.du, x.au, x.c.c, x.site])).toEqual([["2026-10-01", "2026-10-02", "J", "Tongon"], ["2026-10-03", "2026-10-03", "V", "Korhogo"], ["2026-10-04", "2026-10-04", "R", "Tongon"]]);
    expect(camionsDuChauffeur(p, e, jours)).toEqual([{ immat: "C1", jours: 3, dernier: "2026-10-03" }]);
    expect(historiqueCamion(p, P, "c1", jours)).toHaveLength(3);
    expect(bilanPersonne(p.get("KONE ALI"), jours)).toMatchObject({ travail: 3, repos: 1, nonPlanifies: 0, parCode: { J: 2, V: 1, R: 1 } });
  });
  it("prépare les textes WhatsApp", () => {
    const t = textePlanningPersonne(p, par("KONE ALI"), "2026-10", "octobre 2026");
    expect(t).toContain("• 01/10 au 02/10 : Poste de jour — Tongon — C1");
    expect(t).toContain("• 03/10 : En voyage / mission — Korhogo — C1 (Trajet)");
    expect(textePlanningSite(p, P, "Tongon", ["2026-10-01"], "semaine")).toContain("Poste de jour (1) : KONE ALI");
    expect(lienWhatsApp("07 01 02 03 04", "a b")).toBe("https://wa.me/2250701020304?text=a%20b");
    expect(lienWhatsApp("", "x")).toBe("https://wa.me/?text=x");
  });
  it("fabrique le fichier de la grille", () => {
    const l = lignesGrille(p, [par("KONE ALI")], ["2026-10-02", "2026-10-03"]);
    expect(l[1].slice(0, 6)).toEqual(["KONE ALI", "CONDUITE POIDS LOURDS", "CHAUFFEUR POIDS LOURD", "Tongon", "J C1", "V KHG C1"]);
  });
  it("abrège les sites, trouve le lundi et lit la série en entier", () => {
    expect(abregeSite("Tongon")).toBe("TGN");
    expect(abregeSite("PFO Nouveau")).toBe("NOU");
    expect(lundiDe("2026-11-01")).toBe("2026-10-26");
    expect(lundiDe("2026-11-02")).toBe("2026-11-02");
    expect(plusLongueSerie(p.get("KONE ALI"), ["2026-10-02"])).toBe(3);
  });
});

describe("Reprise de la semaine", () => {
  it("remplit seulement les jours vides qui ont un modèle sept jours avant", () => {
    const j = { "2026-11-02": { c: "J", s: "Tongon", n: "x", e: "C1", par: "A", at: 1 }, "2026-11-03": { c: "R", s: "", n: "" }, "2026-11-10": { c: "C", s: "", n: "" } };
    expect(casesReprise(j, "2026-11-09")).toEqual([{ date: "2026-11-09", case: { c: "J", s: "Tongon", n: "x", e: "C1" } }]);
  });
});
