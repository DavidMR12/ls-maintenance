import { describe, it, expect } from "vitest";
import { controlerContrat, dateContrat, typeContrat, nettoyerLigneContrat, etatContrat, joursAvantFin, alerteContratDue, groupeContrat } from "./contrats.js";

describe("Contrats : lecture du tableur et échéances", () => {
  it("dates (ISO, JJ/MM/AAAA, n° de série Excel), types, groupes", () => {
    expect(dateContrat("2024-10-22T00:00:00")).toBe("2024-10-22");
    expect(dateContrat("22/10/2024")).toBe("2024-10-22");
    expect(dateContrat(45587)).toBe("2024-10-22");
    expect(typeContrat("Durée indéterminée")).toBe("cdi");
    expect(typeContrat("Durée déterminée")).toBe("cdd");
    expect(groupeContrat("Operateur De Pelle Hydraulique")).toBe("conducteurs_engins");
    expect(groupeContrat("Conducteur 12 Roues")).toBe("chauffeurs");
    expect(nettoyerLigneContrat({ "Nom et prénoms": "kanate lassana", "Date de fin": "2026-12-30", "Type de contrat": "Durée indéterminée" })).toMatchObject({ nom: "KANATE LASSANA", type: "cdi", fin: "" });
  });
  it("état et alerte à J-5", () => {
    const c = { type: "cdd", fin: "2026-10-30" };
    expect(joursAvantFin(c, "2026-10-25")).toBe(5);
    expect([etatContrat(c, "2026-09-01"), etatContrat(c, "2026-10-20"), etatContrat(c, "2026-10-26"), etatContrat(c, "2026-11-01")]).toEqual(["en_cours", "fin_proche", "alerte", "echu"]);
    expect([alerteContratDue(c, "2026-10-24"), alerteContratDue(c, "2026-10-25"), alerteContratDue(c, "2026-10-30"), alerteContratDue(c, "2026-10-31")]).toEqual([false, true, true, false]);
    expect(etatContrat({ type: "cdi" }, "2026-10-25")).toBe("indetermine");
    expect(controlerContrat(nettoyerLigneContrat({ "Nom et prénoms": "Lignes surlignées en jaune : informations à confirmer" }))).toMatch(/sans date ni type/);
  });
});

describe("Rapprochement des noms à l'import", async () => {
  const { similariteNoms, fichesProches } = await import("./contrats.js");
  it("orthographes proches retrouvées, noms différents écartés", () => {
    const fiches = [{ matricule: "LS-0010", nom: "HIEN AMED" }, { matricule: "LS-0011", nom: "OUATTARA OULA IDRISSA" }, { matricule: "LS-0012", nom: "KONE ADAMA" }];
    expect(fichesProches("HIEN HAMED", fiches)[0].matricule).toBe("LS-0010");
    expect(fichesProches("OUATTRA OULA IDRISSA", fiches)[0].matricule).toBe("LS-0011");
    expect(fichesProches("TRAORE SEYDOU", fiches)).toEqual([]);
    expect(similariteNoms("SORGO ANTOINE", "SORGHO ANTOINE")).toBeGreaterThan(0.85);
    expect(similariteNoms("KONE SIGATA LASSINA", "KONE CHICATA LASSINA")).toBeGreaterThan(0.75);
  });
});
