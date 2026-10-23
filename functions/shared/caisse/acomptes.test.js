import { describe, it, expect } from "vitest";
import {
  payerAcompte, payer, joindreRecuPaiement, montantPaye, resteAPayer, enPaiementPartiel, etatDe, libelleEtat, groupePriorite,
  peutRefuserPaiement, peutAnnuler, peutJoindreRecuPaiement, recusDe, montantSaisi, aRecuPaiement,
} from "./index.js";

// Paiement partiel par acomptes et reçus de la comptabilité (demande du SAF du 23/10/2026)
const NOW = 1_790_000_000_000;
const CAISSE = { uid: "c", nom: "OUATTARA", roles: ["CAISSE"], payeur: true };
const RAF = { uid: "raf", nom: "TANO", roles: ["RAF"] };
const SUP = { uid: "sup", nom: "SUP", roles: ["SUP"] };
const PHOTO = { id: "p", path: "photos/caisse/p.jpg", url: "u", label: "Reçu" };
const PDF = { id: "f", path: "photos/caisse/f.pdf", url: "u2", label: "Reçu", pdf: true };
const validee = () => ({ id: "x", num: "LS-2610-100", statut: "valide", total: 300000, mode: "Espèces", histo: [], demandeur: { uid: "sup" } });

describe("Paiement partiel par acomptes", () => {
  it("acompte : date, montant, mode ; jamais plus que le reste ; état « Paiement partiel » dans « À payer »", () => {
    const d0 = validee();
    expect(() => payerAcompte(d0, CAISSE, {}, { now: NOW, montant: 0 })).toThrow(/montant/);
    expect(() => payerAcompte(d0, CAISSE, {}, { now: NOW, montant: 400000 })).toThrow(/dépasse le reste/);
    expect(() => payerAcompte(d0, SUP, {}, { now: NOW, montant: 1000 })).toThrow();
    const d1 = payerAcompte(d0, CAISSE, {}, { now: NOW, montant: 100000, mode: "Mobile money (Wave)", date: "2026-10-22", photo: PHOTO });
    expect([montantPaye(d1), resteAPayer(d1), enPaiementPartiel(d1), d1.paiement]).toEqual([100000, 200000, true, undefined]);
    expect(etatDe(d1)).toBe("paiement_partiel");
    expect(libelleEtat(d1)).toBe("Paiement partiel");
    expect(groupePriorite(d1, CAISSE)).toBe(1);
    expect(d1.acomptes[0]).toMatchObject({ date: "2026-10-22", montant: 100000, mode: "Mobile money (Wave)", recus: [PHOTO] });
    expect(recusDe(d1)).toHaveLength(1);
    // Plus de refus de paiement ni d'annulation une fois un acompte versé
    expect(peutRefuserPaiement(d1, CAISSE)).toBe(false);
    expect(peutAnnuler(d1, RAF)).toBe(false);
  });
  it("le dernier acompte solde la demande : « Payée » ; « Marquer payé » solde aussi le reste", () => {
    const d1 = payerAcompte(validee(), CAISSE, {}, { now: NOW, montant: 100000 });
    const d2 = payerAcompte(d1, CAISSE, {}, { now: NOW + 1, montant: 200000, mode: "Espèces" });
    expect([resteAPayer(d2), !!d2.paiement, d2.paiement.acomptes]).toEqual([0, true, true]);
    expect(etatDe(d2)).toBe("paye_attente");
    const d3 = payer(d1, CAISSE, {}, { now: NOW + 2, mode: "Espèces" });
    expect(d3.acomptes.at(-1)).toMatchObject({ montant: 200000, solde: true });
    expect(montantPaye(d3)).toBe(300000);
  });
  it("reçus : la comptabilité (CAISSE, RAF) en joint plusieurs (photo ou PDF), à un acompte précis", () => {
    const d1 = payerAcompte(validee(), CAISSE, {}, { now: NOW, montant: 100000 });
    expect(peutJoindreRecuPaiement(d1, RAF)).toBe(true);
    expect(peutJoindreRecuPaiement(d1, SUP)).toBe(false);
    expect(() => joindreRecuPaiement(d1, RAF, {}, { now: NOW, photos: [] })).toThrow(/au moins un reçu/);
    const d2 = joindreRecuPaiement(d1, RAF, {}, { now: NOW, photos: [PHOTO, PDF], acompteId: "a1" });
    expect(d2.recusPaiement).toHaveLength(2);
    expect(d2.acomptes[0].recus).toEqual([PHOTO, PDF]);
    expect(aRecuPaiement(d2)).toBe(true);
    const d3 = joindreRecuPaiement(d2, CAISSE, {}, { now: NOW, photos: [PHOTO] });
    expect(d3.recusPaiement).toHaveLength(3);
  });
  it("montant saisi lisible", () => {
    expect(montantSaisi("150 000 F")).toBe(150000);
  });
});
