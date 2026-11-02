// Liste de la Caisse selon la personne connectée (demande de David du 02/11/2026).
import { describe, it, expect } from "vitest";
import { groupeAffichage, actionAttendue, classerParPriorite, titresGroupes } from "./index.js";

const FINALE = { roles: ["DG"], niveau: "SOULAMA", strict: true, finale: true };
const CIRCUIT = [{ roles: ["N1"], strict: true }, { roles: ["RAF"] }, FINALE];
const attente = (etape, plus = {}) => ({ id: `e${etape}`, statut: "attente", circuit: CIRCUIT, etape, demandeur: { uid: "sup" }, ...plus });
const payee = (plus = {}) => ({ statut: "valide", paiement: { at: 1 }, paiement_ok: true, demandeur: { uid: "sup" }, ...plus });

const DG = { uid: "dg", nom: "Direction", roles: ["DG"] };
const RAF = { uid: "raf", nom: "Finance", roles: ["RAF"], payeur: true };
const SUP = { uid: "sup", nom: "Superviseur", roles: ["SUP"] };
const AUTRE = { uid: "ops", nom: "Opérations", roles: ["OPS"] };

describe("groupes d'affichage", () => {
  it("Direction : ses validations, puis ce qui lui arrivera, puis le reste", () => {
    expect(groupeAffichage(attente(2), DG)).toBe(1);
    expect(groupeAffichage(attente(1), DG)).toBe(3);
    expect(groupeAffichage(attente(2, { circuit: [{ roles: ["N1"] }, { roles: ["RAF"] }, { roles: ["TECH"] }] }), DG)).toBe(4);
    expect(groupeAffichage(payee({ justificatif: { at: 1 } }), DG)).toBe(5);
  });
  it("demandeur : ce qu'il doit faire, puis ses demandes en cours, jamais les validations des autres", () => {
    expect(groupeAffichage(payee(), SUP)).toBe(1);
    expect(groupeAffichage({ statut: "refuse", refus: { paiement: true }, demandeur: { uid: "sup" } }, SUP)).toBe(1);
    expect(groupeAffichage(attente(0), SUP)).toBe(2);
    expect(groupeAffichage({ statut: "valide", demandeur: { uid: "sup" } }, SUP)).toBe(2);
    expect(groupeAffichage({ statut: "refuse", demandeur: { uid: "sup" } }, SUP)).toBe(5);
  });
  it("le rappel de justificatif ne concerne que le demandeur, pas ceux qui voient toutes les demandes", () => {
    expect(groupeAffichage(payee(), AUTRE)).toBe(5);
    expect(groupeAffichage(payee({ origine: { module: "maintenance" } }), DG)).toBe(5);
  });
  it("une même demande change de groupe selon le compte connecté", () => {
    const d = attente(1);
    expect([RAF, DG, SUP, AUTRE].map((u) => groupeAffichage(d, u))).toEqual([1, 3, 2, 4]);
  });
  it("le classement suit les groupes, puis la plus récente", () => {
    const l = classerParPriorite([attente(0, { id: "a", createdAt: 9, demandeur: { uid: "x" } }), attente(2, { id: "b", createdAt: 1 }), attente(2, { id: "c", createdAt: 2 })], DG);
    expect(l.map((x) => x.d.id)).toEqual(["c", "b", "a"]);
  });
});

describe("action attendue et titres", () => {
  it("chaque demande du groupe 1 dit quoi faire", () => {
    expect(actionAttendue(attente(2), DG)).toBe("À valider");
    expect(actionAttendue({ statut: "valide" }, RAF)).toBe("À payer");
    expect(actionAttendue(payee(), SUP)).toBe("Pièce justificative à joindre");
    expect(actionAttendue({ statut: "refuse", refus: { paiement: true }, demandeur: { uid: "sup" } }, SUP)).toMatch(/corriger/);
  });
  it("les titres couvrent les cinq groupes", () => {
    expect(Object.keys(titresGroupes(DG))).toHaveLength(5);
    expect(titresGroupes({ uid: "c", roles: ["CAISSE"], payeur: true })[3]).toMatch(/justificatif/);
  });
});
