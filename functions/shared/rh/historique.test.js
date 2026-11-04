// Historique complet du collaborateur dans son dossier RH (04/11/2026)
import { describe, it, expect } from "vitest";
import { historiqueSalarie, demandePayee } from "./historique.js";

const ALI = { nom: "KONE ALI", uid: "ali" };
const paye = { paiement: { at: Date.parse("2026-11-02T10:00:00Z"), mode: "Wave", photo: { url: "https://r/recu.jpg" } }, statut: "valide" };

describe("historique RH d'un collaborateur", () => {
  it("pointages par compte ou par nom, du plus récent au plus ancien, avec les sites", () => {
    const r = historiqueSalarie(ALI, { jours: [
      { id: "1", nom: "KONÉ ALI", date: "2026-11-01", site: "Tongon", situation: "en_fonction_camion", vehicule: "443WWCI01" },
      { id: "2", uid: "ali", nom: "autre", date: "2026-11-03", site: "Fonondara", situation: "repos" },
      { id: "3", nom: "YAO PAUL", date: "2026-11-02", site: "Tongon", situation: "mission" },
    ] });
    expect(r.pointages.map((p) => [p.date, p.site, p.travail])).toEqual([["2026-11-03", "Fonondara", false], ["2026-11-01", "Tongon", true]]);
    expect(r.totaux).toMatchObject({ journees: 2, travail: 1, sites: ["Fonondara", "Tongon"] });
  });

  it("rations : la ligne au nom de la personne, jamais le lot au superviseur bénéficiaire ; non payée = non comptée", () => {
    const lot = { id: "r1", num: "LS-2611-001", type: "ration", typeNom: "Ration", benef: "SUP CHEF", demandeur: { uid: "sup" }, date: "2026-11-01", total: 6000, ...paye,
      lignes: [{ benef: "KONE ALI", mt: 3000, date: "2026-11-01", lib: "01/11 · KONE ALI" }, { benef: "YAO PAUL", mt: 3000, date: "2026-11-01" }] };
    const enAttente = { ...lot, id: "r2", paiement: null, statut: "attente" };
    const sup = historiqueSalarie({ nom: "SUP CHEF", uid: "sup" }, { demandes: [lot] });
    expect(sup.versements).toEqual([]);
    expect(sup.depenses.map((d) => [d.lien, d.montant])).toEqual([["Créée", 6000]]); // le lot est une dépense qu'il a créée
    const r = historiqueSalarie(ALI, { demandes: [lot, enAttente] });
    expect(r.versements.map((v) => [v.num, v.montant, v.mode])).toEqual([["LS-2611-001", 3000, "Wave"]]);
    expect(r.depenses).toEqual([]);
  });

  it("paiement groupé, avance au bénéficiaire, acomptes ; le versement n'est pas aussi une dépense", () => {
    const groupe = { id: "g", type: "heures_sup", typeNom: "Heures sup.", date: "2026-10-30", ...paye, groupe: [{ nom: "KONE ALI", montant: 15000 }, { nom: "YAO PAUL", montant: 9000 }] };
    const avance = { id: "a", type: "avance", typeNom: "Avance sur salaire", benef: "Kone Ali", demandeur: { uid: "ali" }, objet: "Avance novembre", date: "2026-11-02", total: 50000, statut: "valide",
      acomptes: [{ montant: 20000, at: Date.parse("2026-11-03T08:00:00Z") }] };
    const r = historiqueSalarie(ALI, { demandes: [groupe, avance] });
    expect(r.versements.map((v) => [v.nature, v.montant, v.datePaiement])).toEqual([["Avance sur salaire", 50000, "2026-11-03"], ["Heures sup.", 15000, "2026-11-02"]]);
    expect(r.totaux.verse).toBe(65000);
    expect(r.depenses).toEqual([]);
    expect(demandePayee({ ...avance, annulation: { at: 1 } })).toBe(false);
  });

  it("dépenses : créées, carburant au chauffeur, pannes et pneus, pièces sans doublon avec la Caisse ; justificatifs", () => {
    const creee = { id: "c1", num: "LS-2611-010", type: "pneu", typeNom: "Pneus", demandeur: { uid: "ali", nom: "KONE ALI" }, objet: "Pneu éclaté", camion: "443WWCI01", date: "2026-11-01", total: 180000,
      statut: "attente", photos: [{ label: "Photo du pneu", url: "https://p/1.jpg" }] };
    const carbu = { id: "c2", num: "LS-2611-011", type: "carburant", typeNom: "Carburant", demandeur: { uid: "sup" }, date: "2026-11-02", total: 90000, ...paye,
      lignes: [{ lib: "Gasoil", mt: 60000, chauffeur: "KONE ALI" }, { lib: "Gasoil", mt: 30000, chauffeur: "YAO PAUL" }] };
    const entries = [
      { id: "e1", type: "panne", chauffeur_nom: "KONE ALI", camion: "443WWCI01", ts: Date.parse("2026-10-29T09:00:00Z"), description: "Fuite d'huile", photoURL: "https://m/p.jpg" },
      { id: "e2", type: "panne", chauffeur_nom: "KONE ALI", doublon_de: "e1", ts: 1 },
      { id: "e3", type: "incident_pneu", chauffeur_nom: "kone ali", camion: "443WWCI01", date_incident: "2026-10-31T08:00:00Z", incident_type: "eclatement", cout_incident: 120000 },
    ];
    const mnt = [{ id: "m1", demandeur: { uid: "ali" }, caisseId: "c1", lignes: [{ qte: 1, pu: 180000 }] },
      { id: "m2", chauffeur: "KONE ALI", num: "DP-7", immat: "443WWCI01", motif: "Filtre", creeLe: Date.parse("2026-10-28T08:00:00Z"), lignes: [{ qte: 2, pu: 5000, photos: [{ url: "https://f/1.jpg" }] }] }];
    const r = historiqueSalarie(ALI, { demandes: [creee, carbu], entries, mntDemandes: mnt });
    expect(r.depenses.map((d) => [d.date, d.nature, d.lien, d.montant])).toEqual([
      ["2026-11-02", "Carburant", "Chauffeur bénéficiaire", 60000],
      ["2026-11-01", "Pneus", "Créée", 180000],
      ["2026-10-31", "Incident de pneu", "Chauffeur présent", 120000],
      ["2026-10-29", "Panne", "Chauffeur présent", null],
      ["2026-10-28", "Demande de pièces", "Chauffeur présent", 10000],
    ]);
    expect(r.depenses[0].justificatifs.map((j) => j.libelle)).toEqual(["Reçu de paiement"]);
    expect(r.depenses[1]).toMatchObject({ etat: "En validation", motif: "Pneu éclaté", justificatifs: [{ libelle: "Photo du pneu", url: "https://p/1.jpg" }] });
    expect(r.totaux.depenses).toBe(370000);
    expect(r.versements).toEqual([]);
  });
});
