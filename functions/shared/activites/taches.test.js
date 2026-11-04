// Tâches affectées (ACT-03)
import { describe, it, expect } from "vitest";
import { nettoyerTache, controlerTache, agirSurTache, apresLigne, apresDecision, peutAgirSurTache, peutAnnulerTache, tacheEnRetard, rappelDu, joursDeRetard, planRappels, planVeille, alertesDirection, modifierEcheance } from "./taches.js";

describe("tâches affectées", () => {
  it("une tâche a un intitulé et une échéance à venir", () => {
    const ctl = (v) => controlerTache(nettoyerTache(v), "2026-11-02");
    expect(ctl({ titre: "x", echeance: "2026-11-03" })).toMatch(/tâche/);
    expect(ctl({ titre: "Livrer le dossier" })).toMatch(/échéance/);
    expect(ctl({ titre: "Livrer le dossier", echeance: "2026-11-01" })).toMatch(/passée/);
    expect(ctl({ titre: "Livrer le dossier", echeance: "2026-11-02" })).toBeNull();
  });
  it("prise en charge, blocage motivé, reprise ; pas d'annulation d'une tâche réalisée", () => {
    expect(agirSurTache({ etat: "affectee" }, "prendre").etat).toBe("prise");
    expect(() => agirSurTache({ etat: "prise" }, "prendre")).toThrow(/déjà/);
    expect(() => agirSurTache({ etat: "prise" }, "bloquer", "")).toThrow(/motif/);
    expect(agirSurTache({ etat: "prise" }, "bloquer", "Pas de véhicule")).toEqual({ etat: "bloquee", blocage: "Pas de véhicule" });
    expect(agirSurTache({ etat: "bloquee" }, "prendre")).toEqual({ etat: "prise", blocage: null });
    expect(() => agirSurTache({ etat: "realisee" }, "annuler", "Plus utile")).toThrow(/annulée/);
    expect(agirSurTache({ etat: "prise" }, "annuler", "Plus utile").etat).toBe("annulee");
  });
  it("seule une ligne terminée réalise la tâche ; une autre ligne ne la remplace pas ; le retour la rouvre", () => {
    expect(apresLigne({ etat: "prise" }, "l1", { statut: "en_cours" }).etat).toBe("prise");
    expect(apresLigne({ etat: "prise" }, "l1", { statut: "bloquee", motif: "Bureau fermé" })).toMatchObject({ etat: "bloquee", blocage: "Bureau fermé" });
    expect(apresLigne({ etat: "affectee" }, "l1", { statut: "terminee" })).toMatchObject({ etat: "realisee", ligne: "l1" });
    expect(() => apresLigne({ etat: "realisee", ligne: "l1" }, "l2", { statut: "terminee" })).toThrow(/déjà/);
    expect(apresLigne({ etat: "realisee", ligne: "l1" }, "l1", { statut: "en_cours" }).etat).toBe("prise");
    expect(() => apresLigne({ etat: "validee" }, "l1", { statut: "terminee" })).toThrow(/close/);
    expect(apresDecision({ ligne: "l1" }, "l1", true)).toEqual({ etat: "validee" });
    expect(apresDecision({ ligne: "l1" }, "l1", false)).toEqual({ etat: "prise", ligne: null });
    expect(apresDecision({ ligne: "l1" }, "l2", true)).toBeNull();
  });
  it("rappels à 1, 3 et 7 jours de retard, puis chaque semaine", () => {
    expect([0, 1, 2, 3, 4, 7, 8, 14, 15, 21].filter(rappelDu)).toEqual([1, 3, 7, 14, 21]);
    expect(joursDeRetard({ echeance: "2026-10-31" }, "2026-11-03")).toBe(3);
  });
  it("le plan regroupe par destinataire ; bloquée ou sans compte : le responsable seul ; pas deux fois le même jour", () => {
    const b = { echeance: "2026-11-02", par: { uid: "r" } };
    const p = planRappels([
      { ...b, id: "1", etat: "prise", uid: "e" }, { ...b, id: "2", etat: "affectee", uid: "e" }, { ...b, id: "3", etat: "bloquee", uid: "e" },
      { ...b, id: "4", etat: "prise", uid: "s", sansCompte: true }, { ...b, id: "5", etat: "realisee", uid: "e" }, { ...b, id: "6", etat: "prise", uid: "e", relanceLe: "2026-11-03" },
      { ...b, id: "7", etat: "prise", uid: "e", echeance: "2026-11-01" },
    ], "2026-11-03");
    expect(p.dues.map((t) => t.id)).toEqual(["1", "2", "3", "4"]);
    expect(p.personnes.map((x) => [x.uid, x.taches.length])).toEqual([["e", 2]]);
    expect(p.responsables.map((x) => [x.uid, x.taches.length])).toEqual([["r", 4]]);
  });
  it("alerte à la Direction dès 14 jours de retard, une seule fois, jamais pour une tâche réalisée", () => {
    const t = { etat: "bloquee", echeance: "2026-10-20" };
    const ids = (l) => alertesDirection(l, "2026-11-03").map((x) => x.id);
    expect(ids([{ ...t, id: "14j" }, { ...t, id: "13j", echeance: "2026-10-21" }, { ...t, id: "deja", alerteDirection: "2026-11-02" }, { ...t, id: "faite", etat: "realisee" }])).toEqual(["14j"]);
  });
  it("veille de l'échéance : une fois, à qui doit agir ; ni bloquée, ni affectée le jour même", () => {
    const t = { etat: "prise", echeance: "2026-11-04", uid: "e", par: { uid: "r" }, at: Date.parse("2026-11-01T10:00:00Z") };
    const p = planVeille([{ ...t, id: "1" }, { ...t, id: "2", etat: "affectee" }, { ...t, id: "3", etat: "bloquee" }, { ...t, id: "4", rappelVeille: "2026-11-02" }, { ...t, id: "5", echeance: "2026-11-05" },
      { ...t, id: "6", at: Date.parse("2026-11-03T07:00:00Z") }, { ...t, id: "7", uid: "s", sansCompte: true }], "2026-11-03");
    expect(p.dues.map((x) => x.id)).toEqual(["1", "2", "7"]);
    expect(p.destinataires.map((x) => [x.uid, x.taches.length])).toEqual([["e", 2], ["r", 1]]);
  });
  it("modifier l'échéance : motif et date à venir ; l'échéance d'origine reste ; les rappels repartent", () => {
    const t = { etat: "bloquee", echeance: "2026-11-01", alerteDirection: "2026-11-02", relanceLe: "2026-11-02", rappelVeille: "2026-10-31" };
    const m = (x, e = "2026-11-10", n = "Pièce attendue") => modifierEcheance({ ...t, ...x }, e, n, "2026-11-03");
    expect(m()).toEqual({ echeance: "2026-11-10", echeanceInitiale: "2026-11-01", relanceLe: null, rappelVeille: null, alerteDirection: null });
    expect(m({ echeance: "2026-11-10", echeanceInitiale: "2026-10-20" }, "2026-11-12").echeanceInitiale).toBe("2026-10-20");
    expect(() => m({}, "2026-11-02")).toThrow(/passée/);
    expect(() => m({}, "2026-11-10", "")).toThrow(/motif/);
    expect(() => m({}, "")).toThrow(/nouvelle/);
    expect(() => m({}, "2026-11-01")).toThrow(/déjà/);
    expect(() => m({ etat: "realisee" })).toThrow(/plus/);
  });
  it("droits et retard", () => {
    const t = { uid: "e", par: { uid: "r" } };
    expect([peutAgirSurTache({ uid: "e" }, t), peutAgirSurTache({ uid: "r" }, t), peutAgirSurTache({ uid: "r" }, { ...t, sansCompte: true })]).toEqual([true, false, true]);
    expect([peutAnnulerTache({ uid: "r" }, t), peutAnnulerTache({ uid: "e" }, t), peutAnnulerTache({ uid: "d", roleCaisse: "DG" }, t)]).toEqual([true, false, true]);
    expect([tacheEnRetard({ etat: "prise", echeance: "2026-11-01" }, "2026-11-02"), tacheEnRetard({ etat: "realisee", echeance: "2026-11-01" }, "2026-11-02"), tacheEnRetard({ etat: "prise", echeance: "2026-11-02" }, "2026-11-02")]).toEqual([true, false, false]);
  });
});

describe("validation directe d'une tâche (Direction, 04/11/2026)", () => {
  it("avant, pendant ou après l'échéance, quel que soit l'avancement ; jamais une tâche close", () => {
    for (const etat of ["affectee", "prise", "bloquee", "realisee"]) expect(agirSurTache({ etat }, "valider", " ok ")).toEqual({ etat: "validee", validationDirecte: { avant: etat, note: "ok", enRetardDe: null } });
    expect(() => agirSurTache({ etat: "validee" }, "valider")).toThrow(/close/);
    expect(() => agirSurTache({ etat: "annulee" }, "valider")).toThrow(/close/);
  });
  it("une ligne de rapport décidée après coup ne rouvre pas une tâche validée", () => {
    expect(apresDecision({ etat: "validee", ligne: "l1" }, "l1", false)).toBeNull();
    expect(apresDecision({ etat: "realisee", ligne: "l1" }, "l1", false)).toEqual({ etat: "prise", ligne: null });
  });
});
