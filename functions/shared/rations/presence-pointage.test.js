import { describe, it, expect } from "vitest";
import { presentsAvecPointage } from "./presence.js";

const jour = (nom, x = {}) => ({ nom, date: "2026-12-06", site: "Tongon", situation: "travail", etat: "validee", ...x });

describe("presentsAvecPointage (v375)", () => {
  const personnes = [{ nom: "KONE ALI", site: "Tongon" }];
  it("ajoute une personne pointée et confirmée absente de la liste du personnel", () => {
    const r = presentsAvecPointage(personnes, [jour("KONE ALI"), jour("TRAORE JEAN-MARC", { fonction: "Chauffeur" })], "2026-12-06", ["Tongon"]);
    expect(r.map((p) => p.nom)).toEqual(["KONE ALI", "TRAORE JEAN-MARC"]);
    expect(r[1].poste).toBe("Chauffeur");
  });
  it("ne double pas un nom connu écrit dans un autre ordre", () => {
    const r = presentsAvecPointage(personnes, [jour("ALI KONE")], "2026-12-06", ["Tongon"]);
    expect(r).toHaveLength(1);
  });
  it("n'ajoute ni journée non confirmée, ni autre site, ni journée déjà dans un lot", () => {
    const jours = [jour("A B", { etat: "attendu" }), jour("C D", { site: "Fonondara" }), jour("E F")];
    const r = presentsAvecPointage([], jours, "2026-12-06", ["Tongon"], new Set(["2026-12-06|E F"]));
    expect(r).toEqual([]);
  });
});
