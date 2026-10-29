import { describe, it, expect } from "vitest";
import { pannesParChauffeur, bornesPeriodePannes, voitPannesChauffeurs, SANS_CHAUFFEUR } from "./pannes-chauffeurs.js";

// Demande du SAF du 29/10/2026 : nombre de pannes par chauffeur, du plus au moins concerné, sur la période choisie
const NOW = Date.parse("2026-10-29T12:00:00Z"); // jeudi
const p = (id, jour, chauffeur, o = {}) => ({ id, type: "panne", ts: `${jour}T08:00:00Z`, chauffeur_nom: chauffeur, site: "Tongon", ...o });

describe("Pannes par chauffeur", () => {
  it("périodes : jour, semaine du lundi, mois", () => {
    expect(bornesPeriodePannes("jour", NOW)).toEqual([Date.parse("2026-10-29T00:00:00Z"), Date.parse("2026-10-30T00:00:00Z")]);
    expect(bornesPeriodePannes("semaine", NOW)[0]).toBe(Date.parse("2026-10-26T00:00:00Z"));
    expect(bornesPeriodePannes("mois", NOW)).toEqual([Date.parse("2026-10-01T00:00:00Z"), Date.parse("2026-11-01T00:00:00Z")]);
  });
  it("classement du plus au moins concerné ; doublons, autres types et hors période ignorés ; sans chauffeur à la fin", () => {
    const entries = [
      p("a", "2026-10-27", "KONE MOUSSA"), p("b", "2026-10-28", "fofana harouna"), p("c", "2026-10-29", "FOFANA HAROUNA"),
      p("d", "2026-10-29", "FOFANA HAROUNA", { doublon_de: "c" }), p("e", "2026-10-20", "KONE MOUSSA"),
      { ...p("f", "2026-10-28", "KONE MOUSSA"), type: "reparation" }, p("g", "2026-10-28", ""), p("h", "2026-10-28", "SEA JORES", { site: "Tengréla" }),
    ];
    const r = pannesParChauffeur(entries, bornesPeriodePannes("semaine", NOW));
    expect(r.map((g) => [g.chauffeur, g.nombre])).toEqual([["FOFANA HAROUNA", 2], ["KONE MOUSSA", 1], ["SEA JORES", 1], [SANS_CHAUFFEUR, 1]]);
    expect(r[0].pannes.map((x) => x.id)).toEqual(["c", "b"]);
    expect(pannesParChauffeur(entries, bornesPeriodePannes("semaine", NOW), { site: "Tengréla" }).map((g) => g.chauffeur)).toEqual(["SEA JORES"]);
  });
  it("visible par le responsable Maintenance, la comptabilité et la Direction", () => {
    expect([{ roleMaintenance: "responsable" }, { roleCaisse: "RAF" }, { roleCaisse: "CAISSE" }, { roleCaisse: "DG" }, { support: true }].every(voitPannesChauffeurs)).toBe(true);
    expect(voitPannesChauffeurs({ roleMaintenance: "saisie", roleCaisse: "SUP" })).toBe(false);
  });
});
