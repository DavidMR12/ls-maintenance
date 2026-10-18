// Avenant V94 (17/10/2026), §2 : ticket de panne unique, cycle horodaté, participation des maintenanciers
import { describe, it, expect } from "vitest";
import { chronologie, etatTicket, otSuivant, interventionsMaintenancier, etapeCycle, peutAgirSurTache } from "./cycle.js";

describe("Ticket de panne unique", () => {
  it("numéro d'OT suivant de l'année (format de la saisie), remis à 1 au changement d'année", () => {
    expect([otSuivant("OT-2026-0041", 2026), otSuivant("OT-2025-0300", 2026), otSuivant(null, 2026)]).toEqual(["OT-2026-0042", "OT-2026-0001", "OT-2026-0001"]);
  });
  it("sans maintenancier : « affectation Maintenance en attente » ; puis prise en charge, attente de pièces, réparée, clôturée", () => {
    const e = { type: "panne", ts: "2026-10-17T08:00:00Z", statut: "en_cours", maintenancier: "CHAUFFEUR" };
    expect(etatTicket(e).cle).toBe("attente_affectation");
    const pris = { ...e, ot_intervenants: ["KONE (Mécanicien)"], cycle: [etapeCycle("declaration", { at: 1 }), etapeCycle("affectation", { at: 2 })] };
    expect(etatTicket(pris).cle).toBe("affectation");
    expect(etatTicket({ ...pris, cycle: [...pris.cycle, etapeCycle("attente_pieces", { at: 3 })] }).cle).toBe("attente_pieces");
    expect(etatTicket({ ...pris, statut: "termine" }).nom).toMatch(/remise en service à attester/);
    expect(etatTicket({ ...pris, statut: "termine", cycle: [...pris.cycle, etapeCycle("cloture", { at: 9 })] }).cle).toBe("cloture");
  });
  it("anciens tickets : chronologie reconstituée (déclaration, diagnostic, réparation)", () => {
    const c = chronologie({ type: "panne", ts: "2026-10-01T08:00:00Z", maintenancier: "A", diagnostic: { at: "2026-10-01T10:00:00Z" }, statut: "termine", closed_at: "2026-10-02T08:00:00Z", closed_by: "B" });
    expect(c.map((x) => x.etape)).toEqual(["declaration", "diagnostic", "reparation"]);
  });
});

describe("Dossier RH du maintenancier (§2.2)", () => {
  it("une participation par maintenancier affecté au même ticket, sans copie de la panne ; noms inconnus ignorés", () => {
    const e = { id: "p1", type: "panne", ts: "2026-10-10T08:00:00Z", camion: "1791LR01", site: "Tongon", ot_numero: "OT-2026-0042", statut: "termine",
      closed_at: "2026-10-10T18:00:00Z", resolution_note: "Pompe remplacée", ot_intervenants: ["KONE (Mécanicien)", "TRAORE (Électricien)", "INCONNU"],
      cycle: [etapeCycle("affectation", { at: Date.parse("2026-10-10T10:00:00Z") })] };
    const res = interventionsMaintenancier([e, { id: "x", type: "vidange", ot_intervenants: ["KONE"] }], (nom) => ({ KONE: "LS-0001", TRAORE: "LS-0002" })[nom] || null);
    expect(res.map((x) => [x.matricule, x.id, x.ot, x.duree, x.resultat])).toEqual([["LS-0001", "p1", "OT-2026-0042", 8 * 3600000, "Pompe remplacée"], ["LS-0002", "p1", "OT-2026-0042", 8 * 3600000, "Pompe remplacée"]]);
  });
});

describe("Tâche ouverte : modifiée et fermée par son auteur (18/10/2026)", () => {
  it("l'auteur oui, un autre maintenancier non ; panne venue du Pointage : aussi les maintenanciers affectés ; responsable en secours", () => {
    const e = { type: "reparation", maintenancier: "KONE ALI (Mécanicien)" };
    expect([peutAgirSurTache(e, "KONE ALI"), peutAgirSurTache(e, "KONE ALI (Mécanicien)"), peutAgirSurTache(e, "YAO PAUL"), peutAgirSurTache(e, "BORIS", true)]).toEqual([true, true, false, true]);
    const p = { type: "panne", origine: "pointage", maintenancier: "CHAUFFEUR X", ot_intervenants: ["KONE ALI (Mécanicien)"] };
    expect([peutAgirSurTache(p, "KONE ALI"), peutAgirSurTache(p, "YAO PAUL"), peutAgirSurTache({ ...p, origine: undefined }, "KONE ALI")]).toEqual([true, false, false]);
  });
});

