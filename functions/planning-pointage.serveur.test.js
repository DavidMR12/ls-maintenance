// Reprise du pointage dans le planning (toutes les 30 minutes), base simulée en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
const docRef = (chemin) => ({ path: chemin, get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin), id: chemin.split("/").pop() }) });
const match = (k, champ, op, v) => (op === "in" ? v.includes(base.get(k)[champ]) : op === ">=" ? base.get(k)[champ] >= v : base.get(k)[champ] === v);
const collectionRef = (nom) => ({
  get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }),
  where: (champ, op, v) => ({ get: async () => ({ docs: [...base.keys()].filter((k) => k.startsWith(`${nom}/`) && match(k, champ, op, v)).map((k) => ({ id: k.slice(nom.length + 1), data: () => base.get(k) })) }) }),
});
const batch = () => { const w = []; return { set: (r, d) => w.push([r.path, d]), commit: async () => w.forEach(([p, d]) => base.set(p, d)) }; };
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => ({ doc: docRef, collection: collectionRef, batch }), FieldValue: {} }));
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (o, f) => f }));

const { reprendrePointageDansPlanning } = await import("./planning.js");
const NOW = Date.UTC(2026, 10, 8, 10);
const jour = (cle, nom, date, x = {}) => base.set(`pointage_jours/${date}_${cle}`, { cle, nom, date, site: "Gabiadji", situation: "en_fonction_camion", etat: "validee", fonction: "CHAUFFEUR", details: { vehicule: "AA1" }, ...x });

beforeEach(() => {
  base.clear();
  base.set("planning/KONATE OUMAR", { nom: "KONATE OUMAR", poste: "chauffeur", site: "PFO Soubré", situation: "activite", debut: "2026-11-01" });
  base.set("planning_lignes/2026-11_KONATE OUMAR", { cle: "KONATE OUMAR", nom: "KONATE OUMAR", mois: "2026-11", j: { "06": { c: "R", s: "", n: "", par: "RH" } } });
  base.set("planning/RETIRE X", { nom: "RETIRE X", retire: true });
  jour("u:1", "OUMAR KONATE", "2026-11-06", { site: "PFO Soubré" });
  jour("u:1", "OUMAR KONATE", "2026-11-07", { site: "PFO Soubré", situation: "repos" });
  jour("n:g", "N'GUESSAN N'DA GUILLAUME", "2026-11-07");
  jour("n:z", "PAS POINTE", "2026-11-07", { etat: "non_renseignee" });
  jour("n:r", "RETIRE X", "2026-11-07");
});

describe("planning rempli par le pointage", () => {
  it("pointage confirmé à la place du prévu (gardé), inscrit d'office les pointés, ignore les retirés et les non confirmés", async () => {
    jour("n:d", "DECLARE SEUL", "2026-11-07", { etat: "declaree" });
    expect(await reprendrePointageDansPlanning(NOW)).toEqual({ inscrits: 1, cases: 3 });
    const k = base.get("planning_lignes/2026-11_KONATE OUMAR").j;
    expect(k["06"]).toMatchObject({ c: "J", src: "pointage", prevu: { c: "R", par: "RH" } });
    expect(k["07"]).toMatchObject({ c: "R", src: "pointage", etat: "validee", s: "PFO Soubré" });
    expect(base.get("planning/N GUESSAN N DA GUILLAUME")).toMatchObject({ site: "Gabiadji", poste: "chauffeur", situation: "activite", debut: "2026-11-07", origine: "pointage" });
    expect(base.get("planning_lignes/2026-11_N GUESSAN N DA GUILLAUME").j["07"]).toMatchObject({ c: "J", e: "AA1", src: "pointage" });
    expect(base.has("planning/PAS POINTE")).toBe(false);
    expect(base.has("planning/DECLARE SEUL")).toBe(false);
    expect(base.has("planning_lignes/2026-11_RETIRE X")).toBe(false);
    expect(await reprendrePointageDansPlanning(NOW)).toEqual({ inscrits: 0, cases: 0 });
  });
  it("reste vide d'une ancienne reprise et deux entrées au pointage pour la même personne : plus de blocage (08/11/2026)", async () => {
    base.set("planning_lignes/2026-11_KONATE OUMAR", { cle: "KONATE OUMAR", nom: "KONATE OUMAR", mois: "2026-11", j: { "04": { par: "Pointage (reprise automatique)", at: 1 }, "05": { par: "Pointage (reprise automatique)", at: 1 } } });
    jour("n:konate-oumar", "KONATE OUMAR", "2026-11-04");
    jour("u:1", "OUMAR KONATE", "2026-11-04", { etat: "declaree" });
    jour("u:1", "OUMAR KONATE", "2026-11-05", { etat: "non_renseignee" });
    await reprendrePointageDansPlanning(NOW);
    const k = base.get("planning_lignes/2026-11_KONATE OUMAR").j;
    expect(k["04"]).toMatchObject({ c: "J", src: "pointage" });
    expect(k["04"].prevu).toBeUndefined();
    expect(k["05"]).toBeUndefined();
    expect(k["06"]).toMatchObject({ c: "J", src: "pointage" });
    expect(k["07"]).toMatchObject({ c: "R", src: "pointage" });
    for (const c of Object.values(k)) expect(JSON.stringify(c)).not.toMatch(/undefined/);
  });
});
