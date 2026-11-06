// Achat de consommables pour plusieurs matériels (demande de David du 06/11/2026)
import { describe, it, expect } from "vitest";
import { nettoyerEntete, nettoyerLigne, demandeMiroir, materielsDe, libelleMateriel, plusieursMateriels, controlerSoumission } from "./pieces.js";
import { fusionnerConfig } from "../caisse/config.js";
import { achatsRepetes } from "../caisse/controles.js";
import { chauffeursDemande } from "../caisse/lignes.js";

const ligne = nettoyerLigne({ famille: "autre", designation: "Graisse", qte: 10, pu: 5000, fournisseur: "CFAO", photos: [{ path: "photos/caisse/a.jpg", url: "https://x/a.jpg" }] });
const demande = (immats) => ({ id: "PDR-2026-000009", ...nettoyerEntete({ site: "Tongon", immat: "LS 1", immats, origine: "entretien", chauffeur: "KONE ALI", nature: "remplacement", motif: "Graisse pour la flotte" }),
  demandeur: { uid: "d", nom: "MECANICIEN" }, superviseur: { uid: "s", nom: "SUP" }, lignes: [ligne], statut: "brouillon", etape: 0, version: 1, visas: [], devis: [], etapes: [1, 2, 3, 4] });

describe("plusieurs matériels", () => {
  it("nettoie la liste : majuscules, sans doublon, premier matériel dans immat", () => {
    const e = nettoyerEntete({ immat: "x", immats: [" ls 101 ", "LS 102", "ls 101", ""] });
    expect([e.immat, e.immats]).toEqual(["LS 101", ["LS 101", "LS 102"]]);
    expect(nettoyerEntete({ immat: "ls 5", immats: ["ls 7"] })).toMatchObject({ immat: "LS 5", immats: [] });
  });
  it("libellé et liste des matériels", () => {
    const d = demande(["LS 1", "LS 2", "LS 3", "LS 4"]);
    expect([plusieursMateriels(d), materielsDe(d).length, libelleMateriel(d)]).toEqual([true, 4, "4 matériels (LS 1, LS 2, LS 3, …)"]);
    expect([plusieursMateriels(demande([])), libelleMateriel(demande([]))]).toEqual([false, "LS 1"]);
  });
  it("demande de la Caisse : tous les camions, pas d'engin par ligne (pas d'achat répété attribué au premier)", () => {
    const m = demandeMiroir(demande(["LS 1", "LS 2"]), { config: fusionnerConfig(null), now: 1000, demandeur: { uid: "d", nom: "MECANICIEN" } });
    expect([m.camions, m.camion, m.lignes[0].engin, m.lignes[0].piece.engin]).toEqual([["LS 1", "LS 2"], "LS 1, LS 2", "", ""]);
    expect(m.objet).toContain("2 matériels (LS 1, LS 2)");
    expect(achatsRepetes({ ...m, date: "2026-11-06" }, [{ ...m, id: "x", num: "LS-1", date: "2026-11-01", statut: "payee" }])).toEqual([]);
    const seul = demandeMiroir(demande([]), { config: fusionnerConfig(null), now: 1000, demandeur: { uid: "d", nom: "MECANICIEN" } });
    expect([seul.camions, seul.lignes[0].engin]).toEqual([["LS 1"], "LS 1"]);
  });
  it("la soumission accepte une demande à plusieurs matériels", () => {
    expect(controlerSoumission(demande(["LS 1", "LS 2"])).filter((p) => /immatriculation/i.test(p))).toEqual([]);
  });
});

describe("plusieurs chauffeurs", () => {
  it("liste nettoyée, texte « A, B » gardé, repris dans la Caisse", () => {
    const e = nettoyerEntete({ chauffeurs: [" kone ali ", "TRAORE SEYDOU", "KONE ALI", ""] });
    expect([e.chauffeurs, e.chauffeur]).toEqual([["KONE ALI", "TRAORE SEYDOU"], "KONE ALI, TRAORE SEYDOU"]);
    expect(nettoyerEntete({ chauffeur: "fofana harouna" })).toMatchObject({ chauffeurs: ["FOFANA HAROUNA"], chauffeur: "FOFANA HAROUNA" });
    const d = { ...demande(["LS 1", "LS 2"]), ...nettoyerEntete({ site: "Tongon", immat: "LS 1", immats: ["LS 1", "LS 2"], chauffeurs: ["KONE ALI", "TRAORE SEYDOU"], origine: "entretien", motif: "x" }) };
    const m = demandeMiroir(d, { config: fusionnerConfig(null), now: 1000, demandeur: { uid: "d", nom: "MECANICIEN" } });
    expect([m.chauffeurs, m.chauffeur]).toEqual([["KONE ALI", "TRAORE SEYDOU"], "KONE ALI, TRAORE SEYDOU"]);
    expect(chauffeursDemande(m)).toEqual(["KONE ALI", "TRAORE SEYDOU"]);
  });
});
