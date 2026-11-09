// Compteur des 22 jours (REC30 à REC32) et écart avec le planning
import { describe, it, expect } from "vitest";
import { compteurJours, palierDe, ecartPlanning, localisationManquante } from "./compteur.js";

const jour = (d, situation = "en_fonction_camion", etat = "declaree") => ({ date: d, situation, etat });
const dates = (du, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${du}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10));

describe("compteurJours", () => {
  it("REC30 : 18 jours fin septembre + 4 en octobre sans repos = 22, le mois ne remet pas à zéro", () => {
    const l = dates("2026-09-13", 22).map((d) => jour(d));
    const r = compteurJours([jour("2026-09-12", "repos", "validee"), ...l], "2026-10-04", "2026-09-01");
    expect(r).toMatchObject({ n: 22, debut: "2026-09-13", incomplet: false });
    expect(palierDe(r.n)).toBe(22);
    expect([palierDe(19), palierDe(20), palierDe(21)]).toEqual([0, 20, 20]);
  });
  it("REC32 : une journée sans donnée ne vaut pas un repos, le résultat est une borne minimale", () => {
    const l = [jour("2026-10-01"), jour("2026-10-03")];
    expect(compteurJours(l, "2026-10-03", "2026-10-01")).toMatchObject({ n: 2, incomplet: true });
  });
  it("un repos non confirmé ne remet pas à zéro ; maladie neutre ; la journée en cours sans réponse n'est pas un trou", () => {
    const l = [jour("2026-10-01", "repos", "validee"), jour("2026-10-02"), jour("2026-10-03", "repos"), jour("2026-10-04", "malade"), jour("2026-10-05")];
    expect(compteurJours(l, "2026-10-06", "2026-09-01")).toMatchObject({ n: 2, debut: "2026-10-02", incomplet: false });
  });
  it("journée retournée ou non renseignée : non comptée et historique incomplet", () => {
    const l = [jour("2026-10-01", "repos", "validee"), jour("2026-10-02", "sans_camion", "retournee"), { date: "2026-10-03", etat: "non_renseignee" }];
    expect(compteurJours(l, "2026-10-03", "2026-09-01")).toMatchObject({ n: 0, incomplet: true });
  });
});

it("ecartPlanning : signale les deux sens, rien sans case remplie", () => {
  const cases = new Map([["YAO PAUL", { "2026-10-01": { c: "R" }, "2026-10-02": { c: "J" } }]]);
  expect(ecartPlanning(cases, "Yao Paul", "2026-10-01", "en_fonction_camion")).toMatch(/planning/);
  expect(ecartPlanning(cases, "YAO PAUL", "2026-10-02", "repos")).toBe("Travail prévu au planning");
  expect(ecartPlanning(cases, "YAO PAUL", "2026-10-02", "mission")).toBeNull();
  expect(ecartPlanning(cases, "YAO PAUL", "2026-10-03", "repos")).toBeNull();
});

it("ecartPlanning : site différent du site prévu ; localisation exigée seulement en cas d'écart", () => {
  const cases = new Map([["YAO PAUL", { "2026-10-02": { c: "J", s: "Tongon" } }]]);
  expect(ecartPlanning(cases, "YAO PAUL", "2026-10-02", "en_fonction_camion", "Olodio")).toBe("Site prévu au planning : Tongon");
  expect(ecartPlanning(cases, "YAO PAUL", "2026-10-02", "en_fonction_camion", "TONGON")).toBeNull();
  expect(ecartPlanning(cases, "YAO PAUL", "2026-10-02", "en_fonction_camion", "")).toBeNull();
  expect(localisationManquante("Repos au planning", null)).toBe(true);
  expect(localisationManquante("Repos au planning", { lat: 9.3, lng: -5.6 })).toBe(false);
  expect(localisationManquante(null, null)).toBe(false);
});
