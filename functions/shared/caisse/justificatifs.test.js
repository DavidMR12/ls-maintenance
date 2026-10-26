import { describe, it, expect } from "vitest";
import { justificatifsEnRetard, joindreJustificatif, deciderSansRecu, aJustificatif, justificatifFourni, etatDe, justificatifsManquants, peutJoindreJustificatif } from "./index.js";

// Formation du 19/10/2026, point 15 (délai de 48 h fixé par David le 21/10/2026)
const NOW = Date.parse("2026-10-21T12:00:00Z");
const H = 3600000;
const SUP = { uid: "sup", nom: "SEKA", roles: ["SUP"] };
const DG = { uid: "dg", nom: "SOULAMA", roles: ["DG"] };
const payee = (num, heures, o = {}) => ({ id: num, num, statut: "valide", demandeur: { uid: "sup" }, paiement: { at: NOW - heures * H, photo: { url: "r" } }, histo: [], type: "carburant", ...o });

describe("Justificatifs : blocage après 48 h et opération sans reçu", () => {
  it("bloque seulement les demandes payées depuis plus de 48 h sans pièce justificative, du même demandeur", () => {
    const l = [payee("LS-1", 30), payee("LS-2", 60), payee("LS-3", 70, { justificatif: { photo: {} } }), payee("LS-4", 80, { demandeur: { uid: "autre" } }),
      payee("LS-5", 90, { origine: { module: "maintenance" } }), payee("LS-6", 100, { justificatif: { sansRecu: true, motif: "Soudure sur la route", validation: "attente" } })];
    expect(justificatifsEnRetard(l, "sup", NOW).map((d) => d.num)).toEqual(["LS-2"]);
  });
  it("sans reçu : motif obligatoire, compte comme fourni, reste « justificatif en attente » jusqu'à la validation de la Direction", () => {
    const d = payee("LS-7", 10);
    expect(() => joindreJustificatif(d, SUP, {}, { now: NOW, sansRecu: "x" })).toThrow(/motif/);
    const s = joindreJustificatif(d, SUP, {}, { now: NOW, sansRecu: "Dépannage sur la route, payé sur place" });
    expect(s.justificatif).toMatchObject({ sansRecu: true, validation: "attente" });
    expect([justificatifFourni(s), aJustificatif(s), etatDe(s), peutJoindreJustificatif(s, SUP)]).toEqual([true, false, "paye_attente", false]);
    expect(justificatifsManquants(s)).toEqual(["validation de la Direction (sans reçu)"]);
    expect(() => deciderSansRecu(s, SUP, {}, { now: NOW, decision: "valider" })).toThrow(/Direction/);
    const v = deciderSansRecu(s, DG, {}, { now: NOW, decision: "valider" });
    expect([aJustificatif(v), etatDe(v)]).toEqual([true, "justifiee"]);
    expect(() => deciderSansRecu(s, DG, {}, { now: NOW, decision: "refuser" })).toThrow(/motif/);
    const r = deciderSansRecu(s, DG, {}, { now: NOW, decision: "refuser", note: "Reçu exigé : garage connu" });
    expect([r.justificatif, peutJoindreJustificatif(r, SUP)]).toEqual([null, true]);
  });
});

describe("Nature de la pièce justificative (SAF, 26/10/2026)", async () => {
  const { NATURES_JUSTIFICATIF } = await import("./transitions.js");
  it("facture, reçu d'achat ou reçu de prestation exigé ; la preuve Wave n'en est pas une", () => {
    expect(Object.keys(NATURES_JUSTIFICATIF)).toEqual(["facture", "recu_achat", "recu_prestation"]);
    const d = payee("LS-8", 10);
    expect(() => joindreJustificatif(d, SUP, {}, { now: NOW, photo: { id: "f" } })).toThrow(/Wave/);
    expect(() => joindreJustificatif(d, SUP, {}, { now: NOW, photo: { id: "f" }, nature: "preuve_wave" })).toThrow(/Wave/);
    expect(joindreJustificatif(d, SUP, {}, { now: NOW, photo: { id: "f" }, nature: "recu_prestation" }).justificatif.nature).toBe("recu_prestation");
  });
});
