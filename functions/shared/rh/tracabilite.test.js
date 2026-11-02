// Lot RH2 — recette R01 à R14 du cahier « Module RH » V2.0 (logique pure)
import { describe, it, expect } from "vitest";
import {
  indexSalaries, resoudre, sessionsConduite, anomaliesPointage, resumeParcours, incidentsMaintenance, attribuerIncident,
  episodesAbsence, compteursTrimestre, trimestreDe, bornesTrimestre, aRegulariser, enCongeLe,
} from "./tracabilite.js";

const T = (iso) => Date.parse(iso);
const salaries = [
  { matricule: "LS-0001", nom: "KOUASSI JEAN", uid: "jean" }, { matricule: "LS-0002", nom: "YAO PAUL" },
  { matricule: "LS-0003", nom: "KONE ALI" }, { matricule: "LS-0004", nom: "KONE ALI" }, // homonymes
];
const index = indexSalaries(salaries);
const convoi = (id, depart, arrivee, lignes, statut = "arrive") => ({ id, contexte: "Tongon", destination: "Abidjan", statut, departAt: T(depart), arriveeAt: arrivee ? T(arrivee) : null,
  vehicules: lignes.map(([immat, nom, o = {}]) => ({ immat, chauffeurNom: nom, ...o })) });

describe("RH2 — trimestres et personnes", () => {
  it("trimestres calendaires ; homonymes jamais rapprochés par le nom seul", () => {
    expect(trimestreDe("2026-10-17")).toBe("2026-T4");
    expect(bornesTrimestre("2026-T1")).toEqual({ du: "2026-01-01", au: "2026-03-31" });
    expect(resoudre(index, { nom: "Kouassi Jean" })).toEqual({ matricule: "LS-0001" });
    expect(resoudre(index, { nom: "KONE ALI" })).toEqual({ ambigu: true });
    expect(resoudre(index, { uid: "jean", nom: "autre" })).toEqual({ matricule: "LS-0001" });
  });
});

describe("RH2 — parcours véhicules", () => {
  const convois = [
    convoi("CV1", "2026-10-01T06:00:00Z", "2026-10-01T15:00:00Z", [["1791-LR-01", "KOUASSI JEAN"]]),
    convoi("CV2", "2026-10-02T06:00:00Z", "2026-10-02T12:00:00Z", [["1745KE01", "KOUASSI JEAN"]]),
    convoi("CV3", "2026-10-02T13:00:00Z", "2026-10-02T18:00:00Z", [["2001AA01", "KOUASSI JEAN"]]),
    convoi("CV4", "2026-10-05T06:00:00Z", null, [["1791LR01", "KOUASSI JEAN"]], "en_route"),
    convoi("CV5", "2026-10-06T06:00:00Z", null, [["1791LR01", "KOUASSI JEAN"]], "prevu"), // pas parti : rien
    convoi("CV6", "2026-10-07T06:00:00Z", "2026-10-07T10:00:00Z", [["1791LR01", "YAO PAUL", { suppleant: "P_KOUASSI", suppleantNom: "KOUASSI JEAN" }]]),
  ];
  const jours = [
    { date: "2026-10-01", uid: "jean", nom: "KOUASSI JEAN", situation: "en_fonction_camion", details: { vehicule: "1791LR01" } }, // déjà prouvé
    { date: "2026-10-09", uid: "jean", nom: "KOUASSI JEAN", situation: "en_fonction_camion", details: { vehicule: "3003BB01" } },
    { date: "2026-10-02", nom: "KOUASSI JEAN", uid: "jean", situation: "repos" },
  ];
  const { sessions } = sessionsConduite({ convois, jours, index });
  const jean = sessions.filter((s) => s.matricule === "LS-0001");
  it("R01 / R02 : trois véhicules sur plusieurs missions visibles ; même camion dans 4 missions = 1 véhicule distinct ; suppléant = conducteur réel", () => {
    expect(jean.filter((s) => s.source === "convoi").map((s) => s.convoi)).toEqual(["CV1", "CV2", "CV3", "CV4", "CV6"]);
    expect(resumeParcours(jean.filter((s) => s.immat === "1791LR01"))).toMatchObject({ lignes: 3, vehiculesDistincts: 1 });
    expect(resumeParcours(jean, { du: "2026-10-01", au: "2026-10-31" })).toMatchObject({ vehiculesDistincts: 4, joursAttestes: 4 });
    expect(sessions.some((s) => s.matricule === "LS-0002")).toBe(false);
  });
  it("Pointage : véhicule déclaré « à confirmer », sauf s'il est déjà prouvé par un convoi le même jour", () => {
    expect(jean.filter((s) => s.source === "pointage").map((s) => [s.date, s.immat, s.statut])).toEqual([["2026-10-09", "3003BB01", "a_confirmer"]]);
  });
  it("R03 : « repos » au Pointage et conduite prouvée le même jour → anomalie, sans écraser les sources", () => {
    expect(anomaliesPointage(sessions, jours, index)).toEqual([{ matricule: "LS-0001", date: "2026-10-02", situation: "repos", motif: expect.any(String) }]);
  });
  it("§13 : conduite prouvée sans pointage → anomalie, seulement pour un attendu, depuis la mise en service et pour un jour écoulé", () => {
    const s = (date) => ({ matricule: "LS-0001", date, source: "convoi" });
    const attendus = [{ nom: "KOUASSI JEAN", uid: "jean" }];
    const base = { attendus, du: "2026-10-10", avant: "2026-10-20" };
    const lance = (date, o = base, j = []) => anomaliesPointage([s(date)], j, index, o).map((a) => [a.date, a.situation]);
    expect(lance("2026-10-12")).toEqual([["2026-10-12", "manquant"]]);
    expect(lance("2026-10-09")).toEqual([]); // avant la mise en service
    expect(lance("2026-10-20")).toEqual([]); // journée en cours
    expect(lance("2026-10-12", { ...base, au: "2026-10-11" })).toEqual([]); // pointage arrêté
    expect(lance("2026-10-12", { ...base, du: null })).toEqual([]); // jamais mis en service
    expect(lance("2026-10-12", { ...base, attendus: [] })).toEqual([]); // pas attendu au pointage
    expect(lance("2026-10-12", base, [{ date: "2026-10-12", uid: "jean", nom: "KOUASSI JEAN", situation: "mission" }])).toEqual([]);
  });
  it("§15 et R09 : pointage non renseigné = à régulariser, jamais un épisode d'absence ; une saisie RH ou un classement le retire", () => {
    const j = { id: "2026-10-12_u:jean", date: "2026-10-12", uid: "jean", nom: "KOUASSI JEAN", etat: "non_renseignee" };
    const service = { du: "2026-10-10", avant: "2026-10-20", index };
    expect(aRegulariser({ ...service, jours: [j] })).toEqual([{ id: j.id, date: j.date, nom: j.nom, matricule: "LS-0001" }]);
    expect(aRegulariser({ ...service, du: null, jours: [j] })).toEqual([]);
    expect(aRegulariser({ ...service, jours: [j], classes: [j.id] })).toEqual([]);
    expect(aRegulariser({ ...service, jours: [j], lignes: [{ agent: "Kouassi Jean", date: j.date }] })).toEqual([]);
    expect(aRegulariser({ ...service, jours: [{ ...j, etat: "declaree" }] })).toEqual([]);
    expect(episodesAbsence([])).toEqual([]);
  });
  it("§09 : congés qui dispensent du pointage (exceptionnel accordé, maladie non annulée)", () => {
    const c = (agent, nature, statut) => ({ agent, nature, statut, jours: ["2026-10-12"] });
    expect([...enCongeLe([c("Yao Paul", "exceptionnel", "accorde"), c("A", "exceptionnel", "attente"), c("B", "exceptionnel", "refuse"), c("C", "maladie", "justificatif_attente"), c("D", "maladie", "annule")], "2026-10-12")]).toEqual(["YAO PAUL", "C"]);
    expect(enCongeLe([c("Yao Paul", "maladie", "justifie")], "2026-10-13").size).toBe(0);
  });

  const entries = [
    { id: "p1", type: "panne", camion: "1791-LR-01", ts: "2026-10-01T10:00:00Z", statut: "termine" }, // pendant CV1
    { id: "p2", type: "panne", camion: "1791LR01", ts: "2026-09-20T10:00:00Z" }, // avant toute conduite (R14)
    { id: "p3", type: "panne", camion: "3003BB01", ts: "2026-10-09T15:00:00Z" }, // Pointage seulement
    { id: "x", type: "maintenance_journaliere", camion: "1791LR01", ts: "2026-10-01T11:00:00Z" }, // jamais une panne (R05)
    { id: "n1", type: "incident_pneu", camion: "1745KE01", date_incident: "2026-10-02T09:00:00Z", incident_type: "eclatement", panne_liee: "p9" },
  ];
  const incidents = incidentsMaintenance(entries);
  it("R05 / R07 : une saisie de panne = 1 panne ; maintenance journalière jamais comptée ; pneu éclaté lié à une panne = 1 incident pneu", () => {
    expect(incidents.map((i) => `${i.type}:${i.id}`)).toEqual(["panne:p1", "panne:p2", "panne:p3", "pneu:n1"]);
    expect(incidents.at(-1)).toMatchObject({ nature: "eclatement", panne: "p9" });
  });
  it("R06 / R14 : panne pendant un convoi → conducteur confirmé ; panne antérieure : personne ; Pointage seul : à confirmer ; lien manuel prioritaire", () => {
    const a = Object.fromEntries(incidents.map((i) => [i.id, attribuerIncident(i, sessions)]));
    expect(a.p1).toMatchObject({ statut: "confirme", matricule: "LS-0001", source: "convoi" });
    expect(a.p2).toEqual({ statut: "a_attribuer" });
    expect(a.p3).toMatchObject({ statut: "a_confirmer", candidats: ["LS-0001"] });
    expect(a.n1).toMatchObject({ statut: "confirme", matricule: "LS-0001" });
    expect(attribuerIncident(incidents[2], sessions, { p3: { statut: "confirme", matricule: "LS-0002", par: { nom: "KAMARA" } } })).toMatchObject({ statut: "confirme", matricule: "LS-0002", source: "manuel" });
    expect(attribuerIncident(incidents[0], sessions, { p1: { statut: "non_determine" } })).toMatchObject({ statut: "non_determine" });
  });
});

describe("RH2 — absences et signaux trimestriels", () => {
  const abs = (date, type = "non_justifiee") => ({ cle: "KOUASSI_JEAN", agent: "KOUASSI JEAN", date, type });
  it("R08 : 4 jours consécutifs = 1 épisode ; maladie comptée ; congé exceptionnel non compté", () => {
    const e = episodesAbsence([abs("2026-10-01"), abs("2026-10-02"), abs("2026-10-03", "conge_maladie"), abs("2026-10-04"), abs("2026-10-10", "conge_exceptionnel")]);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ debut: "2026-10-01", fin: "2026-10-04", jours: 4, maladie: true, justifie: false });
  });
  const panne = (id, date, statut = "confirme") => ({ id, at: T(`${date}T10:00:00Z`), attribution: { statut } });
  it("R04 / R13 : 3 pannes confirmées → rien ; la 4e → signal ; les pannes à confirmer ne comptent pas", () => {
    const trois = [panne("a", "2026-10-01"), panne("b", "2026-10-05"), panne("c", "2026-11-01"), panne("d", "2026-11-02", "a_confirmer")];
    expect(compteursTrimestre({ trimestre: "2026-T4", pannes: trois }).signaux).toEqual([]);
    const quatre = [...trois, panne("e", "2026-12-01")];
    const r = compteursTrimestre({ trimestre: "2026-T4", pannes: quatre });
    expect(r.signaux).toEqual([expect.objectContaining({ indicateur: "pannes", compteur: 4, texte: "4 pannes / T4" })]);
    expect(compteursTrimestre({ trimestre: "2026-T4", pannes: [...quatre, panne("f", "2026-12-02")] }).signaux[0].compteur).toBe(5);
    expect(compteursTrimestre({ trimestre: "2026-T3", pannes: quatre }).signaux).toEqual([]);
  });
  it("R07 : un incident de pneu confirmé → signal rouge même avec moins de 4 pannes ; R08 : 4 épisodes → signal absences", () => {
    expect(compteursTrimestre({ trimestre: "2026-T4", pneus: [panne("n", "2026-10-02")] }).signaux.map((s) => s.texte)).toEqual(["1 incident pneu"]);
    const eps = ["2026-10-01", "2026-10-10", "2026-11-01", "2026-12-01"].map((d) => ({ id: d, debut: d, fin: d, jours: 1, justifie: true }));
    expect(compteursTrimestre({ trimestre: "2026-T4", episodes: eps }).signaux.map((s) => s.texte)).toEqual(["4 absences / T4"]);
  });
});
