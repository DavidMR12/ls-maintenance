import { describe, it, expect } from "vitest";
import { indicateursOps, rapprochementPointage } from "./index.js";

const T = (j, h = 8) => Date.parse(`2026-10-${String(j).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00Z`);
const MAINTENANT = T(16, 20);
const L = (immat, o = {}) => ({ immat, cleVehicule: `V_${immat}`, distance: 100, tonnage: 30, bl: `BL-${immat}`, ...o });

describe("Opérations O4 — lien Pointage et tableau de bord", () => {
  it("pointage : site proposé d'après l'affectation, écart signalé ; transit ; pas d'affectation = rien", () => {
    expect(rapprochementPointage({ statut: "actif", contexte: "Tongon" }, "Tongon")).toEqual({ siteAffecte: "Tongon", transit: false, ecart: false });
    expect(rapprochementPointage({ statut: "actif", contexte: "Tongon" }, "Nassian").ecart).toBe(true);
    expect(rapprochementPointage({ statut: "actif", contexte: "Hors site", transit: true }, "Tongon")).toMatchObject({ transit: true, ecart: true });
    expect(rapprochementPointage({ statut: "clos", contexte: "Tongon" }, "Nassian")).toBeNull();
    expect(rapprochementPointage(null, "Nassian")).toBeNull();
  });
  it("convois, camions distincts, production comptée une fois (BL distincts), pré-enregistrements", () => {
    const convois = [
      { id: "a", contexte: "Tongon", date: "2026-10-15", statut: "arrive", vehicules: [L("A"), L("B")] },
      { id: "b", contexte: "Tongon", date: "2026-10-16", statut: "en_route", vehicules: [L("A", { bl: "BL-A" })] },
      { id: "c", contexte: "Tongon", date: "2026-10-16", statut: "prevu", aCompleter: ["hse"], vehicules: [L("C")] },
      { id: "d", contexte: "Nassian", date: "2026-10-16", statut: "annule", vehicules: [L("D")] },
      { id: "e", contexte: "Tongon", date: "2026-10-01", statut: "arrive", vehicules: [L("E")] },
    ];
    const k = indicateursOps({ du: "2026-10-15", au: "2026-10-16", convois, maintenant: MAINTENANT,
      preenregistrements: [{ departPrevu: "2026-10-15T08:00:00Z", etat: "arrive", destination: "Tongon" }, { departPrevu: "2026-10-16T06:00:00Z", etat: "prevu", destination: "Nassian" }] });
    expect(k.convois).toEqual({ total: 4, prevu: 1, en_route: 1, arrive: 1, annule: 1, aCompleter: 1 });
    expect(k.camionsActifs).toBe(2); // A et B : le camion A a fait deux voyages
    expect(k.production).toEqual({ voyages: 3, distance: 300, tonnage: 90, bl: 2 });
    expect(k.preenregistrements).toMatchObject({ arrive: 1, prevu: 1 });
    expect(indicateursOps({ du: "2026-10-15", au: "2026-10-16", contexte: "Nassian", convois, maintenant: MAINTENANT }).convois.total).toBe(1);
  });
  it("séjours orange / rouge, heures par état coupées à la période, lectures et rapports non soumis", () => {
    const affectations = [
      { statut: "actif", type: "personne", contexte: "Tongon", depuis: MAINTENANT - 22 * 86400000 },
      { statut: "actif", type: "personne", contexte: "Tongon", depuis: MAINTENANT - 40 * 86400000 },
      { statut: "actif", type: "personne", contexte: "Hors site", depuis: MAINTENANT - 40 * 86400000 },
    ];
    const etats = [{ contexte: "Tongon", etat: "lavage", debut: T(14, 23), fin: T(15, 1) }, { contexte: "Tongon", etat: "maintenance", debut: T(16, 9), fin: T(16, 11) }];
    const rapports = [{ id: "r1", contexte: "Tongon", date: "2026-10-16", version: 2, hash: "h2" }];
    const k = indicateursOps({ du: "2026-10-15", au: "2026-10-16", affectations, etats, rapports, attestations: [{ rapport: "r1", version: 1, hash: "h1" }], maintenant: MAINTENANT,
      convois: [{ id: "x", contexte: "Nassian", date: "2026-10-15", statut: "arrive", vehicules: [] }] });
    expect(k.sejours).toEqual({ orange: 1, rouge: 1 }); // Hors site ne compte pas comme séjour sur un site
    expect(k.heuresEtats).toEqual({ lavage: 1, maintenance: 2 });
    expect(k.lectures).toEqual({ lu: 0, a_lire: 0, a_relire: 1, nonSoumis: 2 }); // Nassian le 15 (convoi sans rapport) et Hors site le 16 (mission en cours)
    expect(k.horsSite.personnes).toBe(1);
  });
});
