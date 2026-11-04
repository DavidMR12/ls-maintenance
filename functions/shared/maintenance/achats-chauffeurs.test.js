import { describe, it, expect } from "vitest";
import { achatsParChauffeur, bornesPeriodePannes, SANS_CHAUFFEUR } from "./pannes-chauffeurs.js";

// Demande du SAF du 04/11/2026 : demandes d'achat de la Maintenance par chauffeur (nombre et montant)
const NOW = Date.parse("2026-11-04T12:00:00Z");
const d = (id, jour, chauffeur, montant, o = {}) => ({ id, statut: "a_valider", creeLe: Date.parse(`${jour}T08:00:00Z`), chauffeur, site: "Tongon", lignes: [{ qte: 1, pu: montant }], ...o });

describe("Demandes d'achat par chauffeur", () => {
  it("compte et additionne par chauffeur, du plus au moins concerné", () => {
    const g = achatsParChauffeur([
      d("a", "2026-11-02", "KONE ALI", 10000), d("b", "2026-11-03", "kone  ali", 5000),
      d("c", "2026-11-03", "TRAORE SEYDOU", 90000), d("e", "2026-11-03", "", 1000),
    ], bornesPeriodePannes("mois", NOW));
    expect(g.map((x) => [x.chauffeur, x.nombre, x.montant])).toEqual([["KONE ALI", 2, 15000], ["TRAORE SEYDOU", 1, 90000], [SANS_CHAUFFEUR, 1, 1000]]);
  });
  it("ignore brouillons, refusées, annulées, hors période et autre site", () => {
    const g = achatsParChauffeur([
      d("a", "2026-11-02", "KONE ALI", 1, { statut: "brouillon" }), d("b", "2026-11-02", "KONE ALI", 1, { statut: "refusee" }),
      d("c", "2026-11-02", "KONE ALI", 1, { statut: "annulee" }), d("e", "2026-10-30", "KONE ALI", 1),
      d("f", "2026-11-02", "KONE ALI", 1, { site: "PFO Soubré" }), d("g", "2026-11-02", "KONE ALI", 7, { statut: "cloturee" }),
    ], bornesPeriodePannes("mois", NOW), { site: "Tongon" });
    expect(g).toHaveLength(1);
    expect(g[0].demandes.map((x) => x.id)).toEqual(["g"]);
  });
});
