// Avenant V94c : relances quotidiennes, statut des sites (logique pure)
import { describe, it, expect } from "vitest";
import { creneauDu, fusionnerConfigRelances, personnelAttendu, statutSite, sitesControles, tableauSites } from "./relances.js";

const T = (h, m = 0) => Date.UTC(2026, 9, 18, h, m);
describe("Relances Maintenance", () => {
  it("heures de David par défaut (11 h, 15 h, limite 19 h) ; créneau de 15 minutes ; désactivables", () => {
    const c = fusionnerConfigRelances(null);
    expect([creneauDu(T(11, 5), c), creneauDu(T(15, 14), c), creneauDu(T(19, 0), c), creneauDu(T(15, 15), c)])
      .toEqual([{ sorte: "relance", heure: "11:00" }, { sorte: "relance", heure: "15:00" }, { sorte: "limite", heure: "19:00" }, null]);
    expect(creneauDu(T(11, 5), fusionnerConfigRelances({ actif: false }))).toBeNull();
    expect(fusionnerConfigRelances({ heures: ["25:00", "08:30"], limite: "x" })).toEqual({ heures: ["08:30"], limite: "19:00", actif: true });
  });
  it("personnel attendu : service Maintenance affecté sur un site ; ni transit, ni Hors site, ni malade / congé / repos", () => {
    const comptes = [{ uid: "a", nom: "A", roleMaintenance: "saisie" }, { uid: "b", nom: "B", roleMaintenance: "consultation" }, { uid: "c", nom: "C", roleMaintenance: "responsable" },
      { uid: "d", nom: "D", roleMaintenance: "saisie" }, { uid: "e", nom: "E", roleMaintenance: "saisie" }];
    const affectations = [{ uid: "a", type: "personne", statut: "actif", contexte: "Tongon" }, { uid: "b", type: "personne", statut: "actif", contexte: "Tongon" },
      { uid: "c", type: "personne", statut: "actif", contexte: "Hors site" }, { uid: "d", type: "personne", statut: "actif", contexte: "Tongon", transit: true }, { uid: "e", type: "personne", statut: "actif", contexte: "Fonondara" }];
    expect(personnelAttendu({ comptes, affectations, pointage: [{ uid: "e", situation: "conge" }] })).toEqual([{ uid: "a", nom: "A", site: "Tongon" }]);
    expect(sitesControles([{ site: "Tongon" }], [{ site: "Sissingué" }, { site: "Hors site" }, {}])).toEqual(["Sissingué", "Tongon"]);
  });
  it("statut : activité > RAS > aucune donnée ; tableau Direction (pannes, OT, pièces, pneus sans série)", () => {
    const act = [{ site: "Tongon", nature: "ras", at: T(10), par: { nom: "A" } }, { site: "Fonondara", nature: "ras", at: T(10), par: { nom: "B" } }, { site: "Fonondara", nature: "creation", at: T(12) },
      { site: "Sissingué", nature: "creation", at: T(8) - 86400000 }];
    expect(["Tongon", "Fonondara", "Sissingué"].map((s) => statutSite(s, "2026-10-18", act).statut)).toEqual(["ras", "activite", "aucune"]);
    const [l] = tableauSites({ date: "2026-10-18", sites: ["Sissingué"], activites: act, entries: [{ type: "panne", site: "Sissingué", statut: "en_cours", ot_numero: "OT-1" }],
      demandes: [{ site: "Sissingué", statut: "a_valider" }, { site: "Sissingué", statut: "cloturee" }], lots: [{ site: "Sissingué", qte: 10, series: ["1", "2"] }] });
    expect([l.statut, l.pannes, l.ot, l.pieces, l.sansSerie, l.derniereSaisie]).toEqual(["aucune", 1, 1, 1, 8, T(8) - 86400000]);
  });
});
