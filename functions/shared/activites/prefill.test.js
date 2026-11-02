// Favoris et préremplissage (ACT-01, ACT-02, ACT-07)
import { describe, it, expect } from "vitest";
import { favoriDepuis, ajouterFavori, brouillonsDeLaVeille, suggestionsCaisse, suggestionsMaintenance, suggestionsConvois, MAX_FAVORIS } from "./prefill.js";

describe("favoris et préremplissage", () => {
  it("un favori ne garde ni mesure, ni numéro, ni heure, ni résultat", () => {
    const f = favoriDepuis({ code: "CHA04", champs: { camion: "AA-1", trajet: "Tongon → Korhogo", bon: "B12", rotations: 3, production: 30, unite: "tonnes" }, debut: "08:00", resultat: "Livré", preuve: {} }, "chauffeur");
    expect(f.champs).toEqual({ camion: "AA-1", trajet: "Tongon → Korhogo" });
    expect(f).not.toHaveProperty("resultat");
    expect(f).not.toHaveProperty("debut");
    expect(favoriDepuis({ code: "COU01" }, "chauffeur")).toBeNull();
  });
  it("pas de favori en double ; nombre limité", () => {
    const f = favoriDepuis({ code: "CHA01", champs: { camion: "AA-1" } }, "chauffeur");
    const l = ajouterFavori([], f, "a");
    expect(() => ajouterFavori(l, f, "b")).toThrow(/existe/);
    const plein = Array.from({ length: MAX_FAVORIS }, (_, i) => ({ code: "X", champs: { n: i } }));
    expect(() => ajouterFavori(plein, f, "b")).toThrow(/au plus/);
  });
  it("reprise de la dernière journée : un brouillon par activité, sans ce qui vient de l'application ou d'une tâche", () => {
    const base = { metier: "chauffeur", code: "CHA01", champs: { camion: "AA-1" } };
    const lignes = [{ ...base, date: "2026-11-01" }, { ...base, date: "2026-11-01", resultat: "autre" }, { ...base, date: "2026-11-01", code: "CHA06" }, { ...base, date: "2026-11-01", code: "CHA02", source: "convoi:1" }, { ...base, date: "2026-11-01", code: "CHA08", communeDe: "o" }, { ...base, date: "2026-10-30", code: "CHA07" }, { ...base, date: "2026-11-02", code: "CHA05" }];
    const r = brouillonsDeLaVeille(lignes, "2026-11-02", "chauffeur");
    expect(r.date).toBe("2026-11-01");
    expect(r.brouillons.map((b) => b.code)).toEqual(["CHA01", "CHA06"]);
    expect(brouillonsDeLaVeille([], "2026-11-02", "chauffeur").date).toBeNull();
  });
  it("ACT-07 : une validation reste une validation, seul un paiement enregistré devient un décaissement ; pas de montant", () => {
    const by = { uid: "u" };
    const d = { id: "d1", num: "LS-1", type: "carburant", histo: [{ at: 10, by: { uid: "x" }, action: "Paiement effectué" }, { at: 200, by, action: "Validé : RAF" }, { at: 300, by, action: "Acompte de 5 000 F (Espèces)" }, { at: 400, by, action: "Paiement effectué" }, { at: 50, by, action: "Validé : ancien" }] };
    const l = suggestionsCaisse([d], "u", 100, "finance");
    expect(l.map((s) => s.code)).toEqual(["TRE01", "CAI03", "CAI03"]);
    expect(l[0].application).toMatch(/Validation/);
    expect(l[0].verrou).toEqual({ reference: "LS-1" });
    expect(JSON.stringify(l)).not.toMatch(/5 000/);
    expect(suggestionsCaisse([{ ...d, type: "ration" }], "u", 100, "finance")[0].code).toBe("TRE02");
    expect(suggestionsCaisse([d], "u", 100, "direction").map((s) => s.code)).toEqual(["DIR03"]);
    expect(suggestionsCaisse([d], "u", 100, "coursier")).toEqual([]);
  });
  it("saisies de la Maintenance et convois réellement partis seulement", () => {
    const m = suggestionsMaintenance([{ id: "e1", type: "panne", ticket_numero: "PAN-1", camion: "AA-1", at: 1000 }, { id: "e2", type: "achat" }], 1);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ source: "entree:e1", code: "MNT01", verrou: { ticket: "PAN-1", materiel: "AA-1" } });
    const v = [{ chauffeur: "KONE", immat: "AA-1", bl: "B1", tonnage: 30 }, { chauffeur: "BA", suppleant: "KONE", immat: "BB-2" }, { chauffeur: "TRAORE", immat: "CC-3" }];
    const c = { id: "CV1", depart: "A", destination: "B", departAt: 1000, statut: "en_route", vehicules: v };
    expect(suggestionsConvois([{ ...c, statut: "prevu" }], "KONE")).toEqual([]);
    const s = suggestionsConvois([c], "KONE");
    expect(s).toHaveLength(2);
    expect(s[0].verrou).toMatchObject({ camion: "AA-1", bon: "B1", production: 30, unite: "tonnes" });
  });
});
