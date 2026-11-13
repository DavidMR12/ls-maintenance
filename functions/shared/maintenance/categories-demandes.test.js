import { describe, it, expect } from "vitest";
import { categorieDemande, CATEGORIES_DEMANDE } from "./pieces.js";

// Demande de David du 13/11/2026 : six boutons disjoints dans la liste des demandes d'achat
describe("categorieDemande", () => {
  const cas = [
    [{ statut: "brouillon" }, "a_corriger"], [{ statut: "renvoyee" }, "a_corriger"], [{ statut: "a_valider" }, "a_valider"],
    [{ statut: "approuvee" }, "a_payer"], [{ statut: "recue" }, "a_payer"],
    [{ statut: "commandee", paiement: { at: 1 } }, "en_cours"], [{ statut: "en_livraison", paiement: { at: 1 } }, "en_cours"],
    [{ statut: "recue_partielle", paiement: { at: 1 } }, "en_cours"], [{ statut: "recue", paiement: { at: 1 } }, "terminees"],
    [{ statut: "montee", paiement: { at: 1 } }, "terminees"], [{ statut: "cloturee" }, "terminees"],
    [{ statut: "refusee" }, "refusees"], [{ statut: "annulee", paiement: null }, "refusees"],
  ];
  it.each(cas)("%o → %s", (d, c) => expect(categorieDemande(d)).toBe(c));
  it("toutes les catégories sont déclarées", () => {
    const cles = CATEGORIES_DEMANDE.map(([k]) => k);
    cas.forEach(([d]) => expect(cles).toContain(categorieDemande(d)));
  });
});
