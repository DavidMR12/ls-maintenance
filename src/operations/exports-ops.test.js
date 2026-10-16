import { describe, it, expect } from "vitest";
import { tableExport, lignesCsv, resumeExport } from "./exports-ops.js";

const T = (iso) => Date.parse(iso);
const filtre = { du: "2026-10-10", au: "2026-10-16", contexte: "" };
const maintenant = T("2026-10-16T18:00:00Z");

describe("Exports Opérations (lot O4)", () => {
  it("convois : une ligne par véhicule, seulement la période et le site demandés", () => {
    const convois = [
      { id: "CV-1", date: "2026-10-12", contexte: "Tongon", statut: "arrive", departAt: T("2026-10-12T06:00:00Z"), arriveeAt: T("2026-10-12T15:30:00Z"), duree: 570,
        vehicules: [{ immat: "1791LR01", chauffeurNom: "KONE ALI", kmDepart: 1000, kmArrivee: 1180, distance: 180, tonnage: 32.5, bl: "BL-9" }, { immat: "1745KE01", chauffeurNom: "OUATTARA" }] },
      { id: "CV-2", date: "2026-10-09", contexte: "Tongon", statut: "arrive", vehicules: [{ immat: "X" }] },
      { id: "CV-3", date: "2026-10-13", contexte: "CML", statut: "prevu", vehicules: [{ immat: "Y" }] },
    ];
    const t = tableExport("convois", { convois }, { ...filtre, contexte: "Tongon", maintenant });
    expect(t.lignes).toHaveLength(2);
    expect(t.lignes[0]).toEqual(expect.arrayContaining(["CV-1", "12/10/2026", "Tongon", "Arrivé", "9 h 30", "1791LR01", "KONE ALI", "180", "32,5", "BL-9"]));
    expect(tableExport("convois", { convois }, { ...filtre, maintenant }).lignes).toHaveLength(3);
  });
  it("rapports : état de lecture et preuves par version", () => {
    const rapports = [{ id: "Tongon_2026-10-15", contexte: "Tongon", date: "2026-10-15", version: 2, hash: "h2", soumisPar: { nom: "SUP" }, soumisAt: T("2026-10-15T19:00:00Z"), contenu: {} }];
    const attestations = [{ rapport: "Tongon_2026-10-15", version: 1, hash: "h1", par: { nom: "KAMARA" }, at: T("2026-10-15T20:00:00Z") }];
    const [l] = tableExport("rapports", { rapports, attestations }, { ...filtre, maintenant }).lignes;
    expect(l[4]).toBe("Nouvelle version à relire");
    expect(l[7]).toBe("v1 · KAMARA · 15/10/2026 20:00");
  });
  it("Hors site : missions closes et en cours qui touchent la période ; états camions coupés aux bornes", () => {
    const mouvements = [
      { nom: "A", type: "personne", contexte: "Hors site", lieu: "Abidjan", mission: "Formation", depuis: T("2026-10-08T08:00:00Z"), jusqu: T("2026-10-11T08:00:00Z"), statut: "clos" },
      { nom: "B", type: "personne", contexte: "Hors site", depuis: T("2026-10-01T08:00:00Z"), jusqu: T("2026-10-05T08:00:00Z"), statut: "clos" },
    ];
    const affectations = [{ nom: "C", type: "personne", contexte: "Hors site", transit: true, depuis: T("2026-10-16T07:00:00Z"), statut: "actif" }];
    const h = tableExport("horsSite", { mouvements, affectations }, { ...filtre, maintenant }).lignes;
    expect(h.map((l) => l[2])).toEqual(["A", "C"]);
    expect(h[1][4]).toBe("En transit");
    const etats = [{ immat: "1791LR01", contexte: "Tongon", etat: "lavage", debut: T("2026-10-09T22:00:00Z"), fin: T("2026-10-10T02:00:00Z") }];
    expect(tableExport("etats", { etats }, { ...filtre, maintenant }).lignes[0][5]).toBe("2");
  });
  it("CSV : période, date de génération et nombre de lignes en tête", () => {
    const t = tableExport("refus", { tentatives: [{ at: T("2026-10-14T09:00:00Z"), nom: "KONE ALI", origine: "Tongon", demande: "CML", par: { nom: "SUP" } }] }, { ...filtre, maintenant });
    const csv = lignesCsv(t, filtre, maintenant);
    expect(csv[1]).toEqual(["Période", "du 10/10/2026 au 16/10/2026"]);
    expect(csv[3]).toEqual(["Généré le", "16/10/2026 18:00"]);
    expect(csv[4]).toEqual(["Nombre de lignes", "1"]);
    expect(csv.at(-1)).toEqual(["14/10/2026 09:00", "KONE ALI", "Tongon", "CML", "SUP", ""]);
    expect(resumeExport(filtre, 1)).toBe("Période du 10/10/2026 au 16/10/2026 · Tous les sites · 1 ligne");
  });
});
