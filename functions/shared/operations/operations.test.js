import { describe, it, expect } from "vitest";
import { joursDeSejour, niveauSejour, conflitAffectation, fusionnerConfigOps, peutEcrireSur, accesOps, personnesOps, estChauffeur } from "./index.js";

const J = (n) => Date.parse("2026-10-16T08:00:00Z") - (n - 1) * 86400000; // arrivée il y a n-1 jours → jour n
const AUJ = Date.parse("2026-10-16T20:00:00Z");

describe("Opérations — séjours et droits", () => {
  it("T05 à T08, T10 : 20 j aucune alerte, 21 et 30 j orange, 31 j rouge, date inconnue à documenter", () => {
    expect(joursDeSejour(new Date(J(20)).toISOString(), AUJ)).toBe(20);
    expect(niveauSejour(20)).toBe("ok");
    expect(niveauSejour(21)).toBe("orange");
    expect(niveauSejour(30)).toBe("orange");
    expect(niveauSejour(31)).toBe("rouge");
    expect(niveauSejour(joursDeSejour(null, AUJ))).toBe("a_documenter");
    expect(joursDeSejour(new Date(Date.parse("2026-10-16T23:30:00Z")).toISOString(), Date.parse("2026-10-16T23:59:00Z"))).toBe(1); // jour d'arrivée compris
  });
  it("conflit : actif ailleurs, ou Hors site ; le transit du même pré-enregistrement permet l'arrivée", () => {
    expect(conflitAffectation(null, { contexte: "Tongon" })).toBeNull();
    expect(conflitAffectation({ statut: "actif", contexte: "Nassian" }, { contexte: "Tongon" })).toEqual({ origine: "Nassian", demande: "Tongon" });
    expect(conflitAffectation({ statut: "actif", contexte: "Hors site", lieu: "Bouaké" }, { contexte: "Tongon" })).toEqual({ origine: "Hors site (Bouaké)", demande: "Tongon" });
    expect(conflitAffectation({ statut: "actif", contexte: "Hors site", transit: true, preenregistrementId: "p1" }, { contexte: "Tongon", preenregistrementId: "p1" })).toBeNull();
    expect(conflitAffectation({ statut: "clos", contexte: "Nassian" }, { contexte: "Tongon" })).toBeNull();
  });
  it("droits : superviseur sur ses sites (Hors site si habilité), responsable et coordinateur partout ; T50 : deux Traoré distincts", () => {
    const cfg = fusionnerConfigOps({
      responsables: [{ uid: "r", nom: "R" }], coordinateurs: [{ uid: "c", nom: "TRAORE X" }], preenregistreurs: [{ uid: "i", nom: "TRAORE IBRAHIMA" }],
      superviseurs: [{ uid: "s", nom: "S", sites: ["Tongon"], horsSite: false }],
    });
    expect(peutEcrireSur({ uid: "s" }, cfg, "Tongon")).toBe(true);
    expect(peutEcrireSur({ uid: "s" }, cfg, "Nassian")).toBe(true); // décision du 18/10/2026 : tous les sites
    expect(peutEcrireSur({ uid: "s" }, cfg, "Hors site")).toBe(true);
    expect(peutEcrireSur({ uid: "c" }, cfg, "Hors site")).toBe(true);
    expect(peutEcrireSur({ uid: "i" }, cfg, "Tongon")).toBe(false); // le pré-enregistrement ne donne pas la saisie des sites
    expect(peutEcrireSur({ uid: "dg", roleCaisse: "DG" }, cfg, "Tongon")).toBe(true); // Direction : saisie partout (18/10/2026)
    expect(accesOps({ uid: "dg", roleCaisse: "DG" }, cfg)).toBe(true);
    expect(accesOps({ uid: "x", roleCaisse: "CAISSE" }, cfg)).toBe(true); // service financier : consultation (formation du 19/10/2026)
    expect(accesOps({ uid: "x", roleCaisse: "SUP" }, cfg)).toBe(false);
    expect(cfg.acteurUids.sort()).toEqual(["c", "i", "r", "s"]);
  });
  it("personnes : liste du personnel + comptes, sans doublon ; chauffeurs reconnus", () => {
    const l = personnesOps([{ nom: "Kouassi Jean", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" }], [{ uid: "u1", nom: "KOUASSI JEAN" }]);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ uid: "u1", nom: "KOUASSI JEAN" });
    expect(estChauffeur(l[0])).toBe(true);
  });
});

describe("Réglages : « Tous les superviseurs » (18/10/2026)", () => {
  it("décision du 18/10/2026 : tout superviseur de la liste, la Direction et le support saisissent sur tous les sites et Hors site", () => {
    const cfg = fusionnerConfigOps({ superviseurs: [{ uid: "s1", nom: "SEKA", sites: [] }] });
    expect(accesOps({ uid: "s1" }, cfg)).toBe(true);
    expect(["Tongon", "Fonondara", "Hors site"].map((c) => peutEcrireSur({ uid: "s1" }, cfg, c))).toEqual([true, true, true]);
    expect([peutEcrireSur({ uid: "x", support: true }, cfg, "Tongon"), peutEcrireSur({ uid: "y", c: "DG" }, cfg, "Hors site"), peutEcrireSur({ uid: "z", roleCaisse: "RAF" }, cfg, "Tongon")]).toEqual([true, true, false]);
  });
});
