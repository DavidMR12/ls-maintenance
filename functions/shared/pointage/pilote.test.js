import { describe, it, expect } from "vitest";
import { attendusPilote, fusionnerConfigPointage, situationDe } from "./index.js";

describe("site pilote", () => {
  const liste = [{ cle: "n:a", nom: "A B", uid: null, fonction: "CHAUFFEUR" }, { cle: "n:z", nom: "Z", uid: null, fonction: "CHAUFFEUR" }];
  const planning = [{ nom: "a b", site: "Tongon" }, { nom: "C", site: "Tongon", poste: "chauffeur" }, { nom: "Z", site: "Hiré" }, { nom: "R", site: "Tongon", retire: true }];
  it("seuls les inscrits du site, avec leur fiche de la liste s'ils y sont", () => {
    const r = attendusPilote(liste, planning, ["Tongon"]);
    expect(r.map((m) => m.nom)).toEqual(["A B", "C"]);
    expect(r[0].cle).toBe("n:a");
    expect(r[1]).toMatchObject({ uid: null, fonction: "chauffeur" });
  });
  it("Tongon par défaut, vide possible", () => {
    expect(fusionnerConfigPointage(null).sitesPilotes).toEqual(["Tongon"]);
    expect(fusionnerConfigPointage({ sitesPilotes: [] }).sitesPilotes).toEqual([]);
  });
  it("journée mixte : lieu demandé", () => { expect(situationDe("mixte").lieu).toBe(true); });
});
