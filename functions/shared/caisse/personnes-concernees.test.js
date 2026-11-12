// Anomalie du 12/11/2026 : une demande HSE ne dit plus « chauffeur » pour un superviseur ou l'administration
import { describe, it, expect } from "vitest";
import { libelleConcernes, nomAvecFonction } from "./lignes.js";

describe("personnes concernées d'une demande", () => {
  it("HSE : « personne(s) concernée(s) », jamais « chauffeur »", () => {
    expect(libelleConcernes({ service: "HSE", chauffeur: "A" }, 1)).toBe("Personne concernée");
    expect(libelleConcernes({ service: "HSE" }, 2)).toBe("Personnes concernées");
  });
  it("Maintenance : chauffeur présent sur le camion", () => {
    expect(libelleConcernes({ service: "Maintenance", chauffeur: "A" }, 1)).toBe("Chauffeur présent sur le camion");
    expect(libelleConcernes({ service: "Maintenance" }, 2)).toBe("Chauffeurs concernés");
  });
  it("fonction réelle reprise de la liste du personnel", () => {
    const liste = [{ nom: "KONE ALI", poste: "SUPERVISEUR DE SITE" }, { nom: "YAO PAUL", poste: "ASSISTANT COMPTABLE" }];
    expect(nomAvecFonction("KONE ALI", liste)).toBe("KONE ALI (SUPERVISEUR DE SITE)");
    expect(nomAvecFonction("yao paul", liste)).toBe("yao paul (ASSISTANT COMPTABLE)");
    expect(nomAvecFonction("INCONNU", liste)).toBe("INCONNU");
  });
});
