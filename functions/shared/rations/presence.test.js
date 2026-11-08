// Processus de Mme SOULAMA (08/11/2026) : planning → pointage confirmé → ration ou plat
import { describe, it, expect } from "vitest";
import { exigePresence, datesAPointer, indexPresences, presenceNourriture, refusPresence, presentsLe, clePresence, texteRefusPresence } from "./presence.js";
import { fusionnerConfigPlanning } from "../planning/index.js";
import { fusionnerConfigPointage, attendusTous } from "../pointage/index.js";

const jour = (nom, date, x = {}) => ({ nom, date, site: "Fonondara/Boundiali", situation: "en_fonction_camion", etat: "validee", ...x });
const ration = (lignes, x = {}) => ({ type: "ration", date: "2026-11-08", sites: ["Fonondara/Boundiali"], lignes, ...x });

describe("rations et plats : pointage confirmé exigé", () => {
  it("ne concerne que les rations et les plats", () => {
    expect(exigePresence("ration")).toBe(true);
    expect(exigePresence("repas")).toBe(true);
    expect(exigePresence("transport")).toBe(false);
    expect(refusPresence({ type: "carburant", lignes: [{ benef: "X", date: "2026-11-08" }] })).toEqual([]);
  });

  it("refuse une personne sans pointage, ou pointée mais pas encore confirmée", () => {
    const d = ration([{ benef: "MAKOSSO DAVID", date: "2026-11-08" }, { benef: "KONE ALI", date: "2026-11-08" }]);
    const idx = indexPresences([jour("KONE ALI", "2026-11-08", { etat: "declaree" })]);
    const r = refusPresence(d, idx);
    expect(r.map((x) => [x.nom, x.libelle])).toEqual([["MAKOSSO DAVID", "pas pointé(e) ce jour"], ["KONE ALI", "pointage pas encore confirmé par le superviseur"]]);
    expect(texteRefusPresence(r)).toMatch(/superviseur la pointe et confirme/);
  });

  it("accepte une personne pointée et confirmée ce jour-là sur le site de la demande", () => {
    const d = ration([{ benef: "Makossó David", date: "2026-11-08" }]);
    expect(refusPresence(d, indexPresences([jour("MAKOSSO DAVID", "2026-11-08")]))).toEqual([]);
  });

  it("refuse un autre jour, un autre site, le congé, le siège, une journée déjà dans un lot", () => {
    const idx = indexPresences([
      jour("A", "2026-11-07"), jour("B", "2026-11-08", { site: "Tongon" }), jour("C", "2026-11-08", { situation: "conge" }),
      jour("D", "2026-11-08", { site: "Siège LS" }), jour("E", "2026-11-08"), jour("F", "2026-11-08", { situation: "mixte", site: "Tongon" }),
    ]);
    const d = ration(["A", "B", "C", "D", "E", "F"].map((benef) => ({ benef, date: "2026-11-08" })));
    const r = refusPresence(d, idx, new Set([clePresence("E", "2026-11-08")]));
    expect(Object.fromEntries(r.map((x) => [x.nom, x.libelle]))).toEqual({
      A: "pas pointé(e) ce jour", B: "pointé(e) à Tongon", C: "en congé ou permission au pointage", D: "pointé(e) au siège",
      E: "journée déjà dans un lot de rations du Pointage",
    });
  });

  it("plats : les personnes du groupe, à la date de la demande", () => {
    const d = { type: "repas", date: "2026-11-08", sites: [], groupe: [{ nom: "A" }, { nom: "B" }] };
    expect(datesAPointer(d)).toEqual(["2026-11-08"]);
    expect(refusPresence(d, indexPresences([jour("A", "2026-11-08")])).map((x) => x.nom)).toEqual(["B"]);
  });

  it("une journée confirmée l'emporte sur une autre du même nom", () => {
    const idx = indexPresences([jour("A", "2026-11-08", { etat: "declaree" }), jour("A", "2026-11-08")]);
    expect(presenceNourriture(idx.get(clePresence("A", "2026-11-08"))).ok).toBe(true);
  });

  it("propose seulement les personnes pointées et confirmées ce jour-là", () => {
    const idx = indexPresences([jour("A", "2026-11-08"), jour("B", "2026-11-08", { etat: "declaree" })]);
    const l = presentsLe([{ nom: "A" }, { nom: "B" }, { nom: "C" }], idx, "2026-11-08", ["Fonondara/Boundiali"]);
    expect(l.map((p) => p.nom)).toEqual(["A"]);
    expect(presentsLe([{ nom: "A" }], idx, "")).toEqual([]);
  });
});

describe("planning → pointage sur tous les sites", () => {
  it("le planning commande toujours (plus d'interrupteur)", () => {
    expect(fusionnerConfigPlanning({ blocage: false }).blocage).toBe(true);
    expect(fusionnerConfigPlanning(null).blocage).toBe(true);
  });
  it("tous les sites en service : un ancien choix d'un seul site est ignoré", () => {
    expect(fusionnerConfigPointage({ sitesPilotes: ["Tongon"] }).sitesPilotes).toEqual([]);
  });
  it("tout le personnel est proposé au pointage, planifié ou non ; plus les planifiés absents de la liste (08/11/2026)", () => {
    const planning = [{ nom: "A", site: "Tongon" }, { nom: "B", site: "Fonondara/Boundiali" }, { nom: "C", site: "Tongon", retire: true }, { nom: "Y X" }];
    const l = attendusTous([{ cle: "u:1", nom: "A", uid: "1" }, { cle: "n:z", nom: "Z" }, { cle: "n:x-y", nom: "X Y" }], planning);
    expect(l.map((m) => m.nom)).toEqual(["A", "Z", "X Y", "B"]);
    expect(l[0].uid).toBe("1");
  });
});
import { explicationPresence } from "./presence.js";
describe("explication claire d'une personne non proposée (08/11/2026)", () => {
  it("donne la raison et la marche à suivre", () => {
    expect(explicationPresence(null, "2026-11-08")).toMatchObject({ ok: false, raison: "Pas pointé(e) le 08/11/2026." });
    expect(explicationPresence(jour("A", "2026-11-08", { etat: "declaree" }), "2026-11-08").conseil).toMatch(/Revérifier le pointage/);
    expect(explicationPresence(jour("A", "2026-11-08", { site: "Tongon Machine" }), "2026-11-08", ["Tongon"])).toMatchObject({ ok: false, conseil: "Faites une demande séparée sur le site Tongon Machine (une demande par site)." });
    expect(explicationPresence(jour("A", "2026-11-08"), "2026-11-08", [], true).ok).toBe(false);
    expect(explicationPresence(jour("A", "2026-11-08"), "2026-11-08", ["Fonondara/Boundiali"]).ok).toBe(true);
  });
});
