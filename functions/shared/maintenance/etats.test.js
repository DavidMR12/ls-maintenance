// Maintenance V5, lot M1 — recette (logique pure) : ETAT, JOU, PHO, TDB, PAN-05
import { describe, it, expect } from "vitest";
import {
  appliquerEtat, attesterRetour, etatAffiche, dureeImmobilisation, plusDe48h, statutPhotos, controlerJournal, recapJournal,
  tableauDisponibilite, activite24h, diagnosticComplet,
} from "./etats.js";

const T = (iso) => Date.parse(iso);
const SUP = { uid: "sup", nom: "SUPERVISEUR" }; const BORIS = { uid: "boris", nom: "BORIS" };

describe("M1 — états et épisodes", () => {
  const op = { immat: "1791LR01", etat: "operationnel", confirmeLe: T("2026-10-15T08:00:00Z") };
  it("ETAT-02 / 03 / 04 : entretien et lavage ne créent pas de panne ; panne ouvre un épisode et notifie l'indisponibilité", () => {
    expect(appliquerEtat(op, { etat: "lavage", at: T("2026-10-15T09:00:00Z"), source: "journal", par: SUP }).notification).toBe("indisponibilite");
    const p = appliquerEtat(op, { etat: "panne", at: T("2026-10-15T09:00:00Z"), source: "journal", par: SUP, motif: "Fuite" });
    expect(p.materiel).toMatchObject({ etat: "panne", episode: { debut: T("2026-10-15T09:00:00Z") } });
    expect(p.evenement).toMatchObject({ de: "operationnel", vers: "panne" });
  });
  it("ETAT-05 / ALR-02 : panne → attente de pièce garde l'épisode et sa date ; même état confirmé = aucune notification", () => {
    const p = appliquerEtat(op, { etat: "panne", at: T("2026-10-15T09:00:00Z"), source: "journal", par: SUP }).materiel;
    const a = appliquerEtat(p, { etat: "attente_piece", at: T("2026-10-16T14:00:00Z"), source: "journal", par: SUP, motif: "Pompe" });
    expect(a.materiel.episode.debut).toBe(T("2026-10-15T09:00:00Z"));
    expect(a.notification).toBe("mise_a_jour");
    const c = appliquerEtat(a.materiel, { etat: "attente_piece", at: T("2026-10-17T08:00:00Z"), source: "journal", par: SUP });
    expect([c.evenement, c.notification, c.materiel.confirmeLe]).toEqual([null, null, T("2026-10-17T08:00:00Z")]);
  });
  it("ETAT-08 : retour opérationnel seulement après les deux attestations (deux personnes différentes)", () => {
    const p = appliquerEtat(op, { etat: "panne", at: T("2026-10-15T09:00:00Z"), source: "journal", par: SUP }).materiel;
    expect(() => appliquerEtat(p, { etat: "operationnel", at: T("2026-10-19T10:00:00Z"), source: "journal", par: SUP })).toThrow(/attestations/);
    // Fin d'un lavage seul : directe, sans les deux visas
    const l = appliquerEtat(op, { etat: "lavage", at: T("2026-10-15T09:00:00Z"), source: "journal", par: SUP }).materiel;
    expect(appliquerEtat(l, { etat: "operationnel", at: T("2026-10-15T11:00:00Z"), source: "journal", par: SUP })).toMatchObject({ notification: "retour", materiel: { etat: "operationnel" } });
    const r1 = attesterRetour(p, { role: "superviseur", par: SUP, at: T("2026-10-19T09:00:00Z") });
    expect(r1.termine).toBe(false);
    expect(() => attesterRetour(r1.materiel, { role: "responsable", par: SUP, at: T("2026-10-19T10:00:00Z") })).toThrow(/deux personnes/);
    const r2 = attesterRetour(r1.materiel, { role: "responsable", par: BORIS, at: T("2026-10-19T10:00:00Z") });
    expect(r2).toMatchObject({ termine: true, materiel: { etat: "operationnel", episode: null }, episodeClos: { debut: T("2026-10-15T09:00:00Z"), fin: T("2026-10-19T10:00:00Z") } });
  });
  it("ETAT-07 / ETAT-09 / PAN-05 : sans confirmation récente « à confirmer » ; J1 / J2 / J3 en jours civils ; > 48 h strict", () => {
    expect(etatAffiche(op, T("2026-10-18T09:00:00Z"))).toBe("a_confirmer");
    expect(etatAffiche(op, T("2026-10-16T09:00:00Z"))).toBe("operationnel");
    expect(dureeImmobilisation(T("2026-10-15T09:00:00Z"), T("2026-10-17T08:00:00Z"))).toMatchObject({ jour: 3, heures: 47 });
    expect(plusDe48h(T("2026-10-15T09:00:00Z"), T("2026-10-17T09:00:00Z"))).toBe(false);
    expect(plusDe48h(T("2026-10-15T09:00:00Z"), T("2026-10-17T09:00:01Z"))).toBe(true);
  });
});

describe("M1 — photos non bloquantes", () => {
  const p = { type: "panne", t0: T("2026-10-10T08:00:00Z") };
  it("PHO-04 / 05 / 08 : 167 h 59 orange, 168 h rouge à la seconde, photo tardive = régularisé", () => {
    expect(statutPhotos(p, T("2026-10-10T08:00:00Z") + (168 * 3600 - 1) * 1000)).toBe("orange");
    expect(statutPhotos(p, T("2026-10-10T08:00:00Z") + 168 * 3600 * 1000)).toBe("rouge");
    expect(statutPhotos({ ...p, photoURL: "x", photoRouge: true })).toBe("regularise");
    expect(statutPhotos({ ...p, photoURL: "x" })).toBe("complet");
    expect(statutPhotos({ type: "vidange" })).toBeNull();
  });
  it("PAN-03 : diagnostic à compléter tant que système, sous-système et symptôme manquent", () => {
    expect(diagnosticComplet({ diag_systeme: "moteur", diag_sous_systeme: "Refroidissement" })).toBe(false);
    expect(diagnosticComplet({ diag_systeme: "moteur", diag_sous_systeme: "Refroidissement", diag_symptome: "Surchauffe" })).toBe(true);
  });
});

describe("M1 — journal quotidien", () => {
  const lignes = [{ immat: "A", ancien: "operationnel", confirme: true }, { immat: "B", ancien: "panne", confirme: false, nouveau: "attente_piece", motif: "Pompe" }];
  it("JOU-05 / 06 / 07 : chaque ligne confirmée, nouvel état + motif, équipe et récapitulatif avant signature", () => {
    expect(controlerJournal({ site: "Tongon", date: "2026-10-17", lignes: [{ immat: "A", ancien: "operationnel" }] })).toEqual(expect.arrayContaining([expect.stringMatching(/A : confirmer/), expect.stringMatching(/équipe/), expect.stringMatching(/récapitulatif/)]));
    expect(controlerJournal({ site: "Tongon", date: "2026-10-17", lignes, equipeConfirmee: true, recapLu: true })).toEqual([]);
    expect(controlerJournal({ site: "Tongon", date: "2026-10-17", lignes: [{ immat: "B", ancien: "panne", confirme: false, nouveau: "operationnel" }], equipeConfirmee: true, recapLu: true })[0]).toMatch(/deux attestations/);
    expect(recapJournal(lignes)).toMatchObject({ operationnel: 1, attente_piece: 1, panne: 0 });
  });
});

describe("M1 — tableau de bord", () => {
  const conf = T("2026-10-17T08:00:00Z"); const now = T("2026-10-17T12:00:00Z");
  const m = (immat, site, etat, o = {}) => ({ immat, site, etat, confirmeLe: conf, categorie: "camion", ...o });
  const parc = [
    ...Array.from({ length: 10 }, (_, i) => m(`T${i}`, "Tongon", "operationnel")),
    m("T10", "Tongon", "entretien"), m("T11", "Tongon", "entretien"), m("T12", "Tongon", "panne", { panneActive: "p1", episode: { debut: T("2026-10-14T08:00:00Z") } }),
    m("T13", "Tongon", "attente_piece", { panneActive: "p2", episode: { debut: T("2026-10-16T08:00:00Z") } }),
    ...Array.from({ length: 4 }, (_, i) => m(`G${i}`, "Tengréla", "operationnel")), m("G4", "Tengréla", "lavage"),
    m("E1", "Tongon", "operationnel", { categorie: "engin" }), m("H1", "Hors site", "operationnel"),
  ];
  it("TDB-01 / ETAT-01 / ETAT-06 / REF-03 : 10/14 à Tongon, 4/5 à Tengréla ; somme des états = total ; attente pièce comptée une fois ; Hors site séparé", () => {
    const t = Object.fromEntries(tableauDisponibilite(parc, { categorie: "camion", maintenant: now }).map((x) => [x.site, x]));
    expect([t.Tongon.etats.operationnel, t.Tongon.total, t.Tongon.taux]).toEqual([10, 14, 71.4]);
    expect([t["Tengréla"].etats.operationnel, t["Tengréla"].total]).toEqual([4, 5]);
    expect(Object.values(t.Tongon.etats).reduce((a, b) => a + b, 0)).toBe(14);
    expect([t.Tongon.pannesActives, t.Tongon.attentePanne, t.Tongon.plus48]).toEqual([2, 1, 1]);
    expect(t["Hors site"].total).toBe(1);
    expect(tableauDisponibilite(parc, { categorie: "engin", maintenant: now })[0].total).toBe(1);
  });
  it("TDB-02 / 03 / JOU-10 : créations, mises à jour, RAS, matériels distincts sur 24 h ; doublons ignorés", () => {
    const ev = [{ site: "Tongon", at: now - 3600000, nature: "creation", materiel: "T12", cle: "p1" }, { site: "Tongon", at: now - 3600000, nature: "creation", materiel: "T12", cle: "p1" },
      { site: "Tongon", at: now - 7200000, nature: "ras", materiel: null, cle: "j1" }, { site: "Tongon", at: now - 2 * 86400000, nature: "creation", materiel: "T1" }];
    expect(activite24h(ev, "Tongon", now)).toMatchObject({ creations: 1, ras: 1, total: 2, materiels: 1, derniere: now - 3600000 });
    expect(activite24h(ev, "Tengréla", now)).toMatchObject({ total: 0, derniere: null });
  });
});
