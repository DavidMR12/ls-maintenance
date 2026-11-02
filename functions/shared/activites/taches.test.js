// Tâches affectées (ACT-03)
import { describe, it, expect } from "vitest";
import { nettoyerTache, controlerTache, agirSurTache, apresLigne, apresDecision, peutAgirSurTache, peutAnnulerTache, tacheEnRetard } from "./taches.js";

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
  it("droits et retard", () => {
    const t = { uid: "e", par: { uid: "r" } };
    expect([peutAgirSurTache({ uid: "e" }, t), peutAgirSurTache({ uid: "r" }, t), peutAgirSurTache({ uid: "r" }, { ...t, sansCompte: true })]).toEqual([true, false, true]);
    expect([peutAnnulerTache({ uid: "r" }, t), peutAnnulerTache({ uid: "e" }, t), peutAnnulerTache({ uid: "d", roleCaisse: "DG" }, t)]).toEqual([true, false, true]);
    expect([tacheEnRetard({ etat: "prise", echeance: "2026-11-01" }, "2026-11-02"), tacheEnRetard({ etat: "realisee", echeance: "2026-11-01" }, "2026-11-02"), tacheEnRetard({ etat: "prise", echeance: "2026-11-02" }, "2026-11-02")]).toEqual([true, false, false]);
  });
});
