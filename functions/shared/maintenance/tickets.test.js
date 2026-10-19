import { describe, it, expect } from "vitest";
import {
  formatTicket, cleCompteurTicket, numeroTicket, resumeTicket, rechercherTickets, controlerTicketSoumission, controlerTicketFinal, divergencesTicket,
  piecesEtCoutsTicket, dureeTicketHeures, interventionsTicket, estTicket, origineDuTicket, nettoyerMotifSansTicket, instantaneTicket,
} from "./tickets.js";

// Lot P3 — tickets et « Ticket lié » (spécification du 19/10/2026)
const NOW = Date.parse("2026-10-19T12:00:00Z");
const t = (id, o = {}) => ({ id, type: "panne", site: "Tongon", camion: "1791LR01", statut: "en_cours", ts: "2026-10-17T08:30:00.000Z", description: "Frein qui chauffe", ...o });

describe("Numérotation et résumé (§8)", () => {
  it("TYPE-AAAA-MM-NNNN par type et par mois ; ancien ticket : n° d'OT", () => {
    const at = Date.parse("2026-10-17T08:30:00Z");
    expect(formatTicket("accident", at, 24)).toBe("ACC-2026-10-0024");
    expect(cleCompteurTicket("incident_pneu", at)).toBe("TK-INC-2026-10");
    expect(numeroTicket({ ticket_numero: "PAN-2026-10-0001", ot_numero: "OT-2026-0042" })).toBe("PAN-2026-10-0001");
    expect(numeroTicket({ ot_numero: "OT-2026-0042" })).toBe("OT-2026-0042");
  });
  it("résumé du sélecteur : numéro — site | type et description | engin | date et heure ; statut", () => {
    const r = resumeTicket(t("p1", { type: "accident", ticket_numero: "ACC-2026-10-0024", site: "Fonondara", camion: "CAT 333", description: "vitre cabine" }));
    expect(r.texte).toBe("ACC-2026-10-0024 — Fonondara | Accident / incident : vitre cabine | CAT 333 | 17/10/2026 08:30");
    expect(r.statut.nom).toBe("Ouvert");
    expect(resumeTicket(t("p2", { ticket_numero: "PAN-2026-10-0002" })).statut.nom).toBe("Affectation Maintenance en attente");
    expect(instantaneTicket(t("p1", { ticket_numero: "X" }))).toMatchObject({ id: "p1", numero: "X", site: "Tongon", immat: "1791LR01" });
  });
  it("un doublon n'est pas un ticket proposé ; origine déduite du type", () => {
    expect(estTicket(t("p", { doublon_de: "p1" }))).toBe(false);
    expect(estTicket({ type: "vidange" })).toBe(false);
    expect(origineDuTicket({ type: "incident_pneu" })).toBe("pneus");
  });
});

describe("Recherche (recette « Ticket ancien »)", () => {
  const liste = [
    t("p1", { ticket_numero: "PAN-2026-10-0001" }),
    t("p2", { ticket_numero: "PAN-2026-07-0004", ts: "2026-07-02T10:00:00Z", site: "Tengréla", camion: "1745KE01", description: "Embrayage" }),
    t("p3", { ot_numero: "OT-2026-0042", ts: "2026-05-02T10:00:00Z" }),
    t("a1", { type: "accident", ticket_numero: "ACC-2026-10-0001", site: "Fonondara" }),
  ];
  it("par défaut : les deux derniers mois seulement", () => {
    expect(rechercherTickets(liste, { now: NOW }).map((x) => x.id)).toEqual(["p1", "a1"]);
  });
  it("un ticket de plus de deux mois se retrouve par son numéro (complet ou partiel), par mots, ou par les dates", () => {
    expect(rechercherTickets(liste, { q: "PAN-2026-07-0004", now: NOW }).map((x) => x.id)).toEqual(["p2"]);
    expect(rechercherTickets(liste, { q: "0042", now: NOW }).map((x) => x.id)).toEqual(["p3"]);
    expect(rechercherTickets(liste, { q: "embrayage", now: NOW }).map((x) => x.id)).toEqual(["p2"]);
    expect(rechercherTickets(liste, { du: "2026-05-01", au: "2026-05-31", now: NOW }).map((x) => x.id)).toEqual(["p3"]);
  });
  it("filtres site, type, immatriculation (tirets et espaces ignorés)", () => {
    expect(rechercherTickets(liste, { type: "accident", now: NOW }).map((x) => x.id)).toEqual(["a1"]);
    expect(rechercherTickets(liste, { site: "Tengréla", q: "PAN", now: NOW }).map((x) => x.id)).toEqual(["p2"]);
    expect(rechercherTickets(liste, { immat: "1791-LR-01", now: NOW }).map((x) => x.id)).toEqual(["p1", "a1"]);
  });
});

describe("Ticket lié d'une demande d'achat (§8)", () => {
  const ticket = { id: "p1", numero: "PAN-2026-10-0001", site: "Tongon", immat: "1791LR01" };
  it("sans ticket : motif structuré exigé (sauf panne / accident, exigé seulement à l'accord final)", () => {
    expect(controlerTicketSoumission({ origine: "entretien" })[0]).toMatch(/motif sans ticket/);
    expect(controlerTicketSoumission({ origine: "entretien", motifSansTicket: nettoyerMotifSansTicket({ code: "autre" }) })[0]).toMatch(/Préciser/);
    expect(controlerTicketSoumission({ origine: "entretien", motifSansTicket: nettoyerMotifSansTicket({ code: "stock" }) })).toEqual([]);
    expect(controlerTicketSoumission({ origine: "panne" })).toEqual([]);
    expect(controlerTicketFinal({ origine: "panne" })[0]).toMatch(/ticket avant la validation finale/);
    expect(controlerTicketFinal({ origine: "panne", ticket })).toEqual([]);
    expect(nettoyerMotifSansTicket({ code: "inconnu" })).toBe(null);
  });
  it("divergence de site ou de matériel : signalée, justification exigée", () => {
    expect(divergencesTicket(ticket, { site: "Tengréla", immat: "1791-LR-01" })).toEqual(["Site du ticket Tongon ≠ site de la demande Tengréla"]);
    expect(controlerTicketSoumission({ ticket, site: "Tengréla", immat: "1791LR01" })[0]).toMatch(/justifier/);
    expect(controlerTicketSoumission({ ticket, site: "Tengréla", immat: "1791LR01", justificationDivergence: "Pièce envoyée depuis Tengréla" })).toEqual([]);
  });
});

describe("Fiche ticket : pièces et coûts (§9, recette « Stock / coût »)", () => {
  const ticket = t("p1", { ticket_numero: "PAN-2026-10-0001", ot_numero: "OT-2026-0042", closed_at: "2026-10-18T08:30:00.000Z", statut: "termine" });
  const demandes = [
    { id: "PDR-1", ticket: { id: "p1" }, statut: "montee", paiement: { at: 1 }, lignes: [{ designation: "Plaquettes", qte: 2, pu: 45000, recue: 2, montee: 2, articleCode: "LS-PIE-FRE-000001" }] },
    { id: "PDR-2", lien: "p1", statut: "a_valider", lignes: [{ designation: "Disque", qte: 1, pu: 90000 }] },
    { id: "PDR-3", ticket: { id: "autre" }, statut: "montee", paiement: { at: 1 }, lignes: [{ designation: "X", qte: 1, pu: 1 }] },
  ];
  const entries = [
    { id: "m1", type: "piece_changee", provenance: "demande_pieces", pdr: "PDR-1", ticket_lie: "p1", quantite: 2, piece: "Plaquettes", ts: "2026-10-18T07:00:00Z" },
    { id: "s1", type: "piece_changee", provenance: "stock", ot_numero: "OT-2026-0042", quantite: 4, prix_unitaire: 2500, piece: "Graisse", ts: "2026-10-18T07:30:00Z" },
    { id: "s2", type: "piece_changee", provenance: "stock", ot_numero: "OT-2026-0042", quantite: 1, prix_unitaire: 9999, validation: "rejetee", piece: "Refusée" },
  ];
  it("achat compté une fois (demande payée), même reçue puis montée ; sortie du stock comptée à son prix ; demande non payée = engagée", () => {
    const c = piecesEtCoutsTicket(ticket, demandes, entries);
    expect(c.lignes.map((l) => [l.source, l.designation, l.cout])).toEqual([["demande", "Disque", 0], ["demande", "Plaquettes", 90000], ["stock", "Graisse", 10000]]);
    expect([c.achats, c.sorties, c.total, c.engage]).toEqual([90000, 10000, 100000, 180000]);
  });
  it("immobilisation de la survenue à la clôture ; interventions du même OT ou rattachées", () => {
    expect(dureeTicketHeures(ticket, NOW)).toBe(24);
    expect(dureeTicketHeures(t("p9"), NOW)).toBe(52);
    expect(interventionsTicket(ticket, entries).map((e) => e.id)).toEqual(["s2", "m1", "s1"]);
  });
});
