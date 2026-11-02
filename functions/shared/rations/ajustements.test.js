import { describe, it, expect } from "vitest";
import { proposerAjustement, deciderAjustement, montantActuel, reglerRemboursement, abandonnerRemboursement, lotDuComplement } from "./ajustements.js";
import { baremesDe } from "./index.js";

const par = { uid: "s", nom: "SUP" };
const raf = { uid: "r", nom: "RAF" };
const lot = { id: "L", num: "LS-1", demande: "D", site: "Tongon", lignes: [{ date: "2026-11-03", cle: "a", nom: "A", poste: "Chauffeur", montant: 5000 }] };
const opts = { paye: 5000, baremes: baremesDe(null), now: 1, par };
const v = { date: "2026-11-03", cle: "a", valeur: "reduit", motif: "Était en repos" };

describe("correction après paiement", () => {
  it("le montant vient du barème de la journée, jamais d'une saisie libre", () => {
    expect(proposerAjustement(lot, [], v, opts)).toMatchObject({ avant: 5000, apres: 2500, ecart: -2500, etat: "proposee" });
    expect(proposerAjustement(lot, [], { ...v, valeur: "zero" }, opts).apres).toBe(0);
    expect(() => proposerAjustement(lot, [], { ...v, valeur: "12000" }, opts)).toThrow(/nouveau montant/);
    expect(() => proposerAjustement(lot, [], { ...v, valeur: "plein" }, opts)).toThrow(/vaut déjà/);
  });
  it("refus : lot non payé, journée absente, motif manquant, complément, personne qui n'a rien reçu", () => {
    expect(() => proposerAjustement(lot, [], v, { ...opts, paye: 0 })).toThrow(/pas encore payé/);
    expect(() => proposerAjustement(lot, [], { ...v, cle: "z" }, opts)).toThrow(/pas dans le lot/);
    expect(() => proposerAjustement(lot, [], { ...v, motif: "" }, opts)).toThrow(/motif/);
    expect(() => proposerAjustement({ ...lot, complementDe: "LS-0" }, [], v, opts)).toThrow(/lot d'origine/);
    expect(() => proposerAjustement({ ...lot, remise: { cloture: { nonRemis: [{ cle: "a" }] } } }, [], v, opts)).toThrow(/rien reçu/);
  });
  it("les corrections validées se cumulent ; refusées et compléments rejetés ne comptent pas", () => {
    const l = lot.lignes[0];
    const a = { date: l.date, cle: l.cle, ecart: -2500 };
    expect(montantActuel(l, [{ ...a, etat: "rembourse" }])).toBe(2500);
    expect(montantActuel(l, [{ ...a, etat: "refusee" }])).toBe(5000);
    expect(montantActuel(l, [{ ...a, ecart: 2500, etat: "complement", rejete: true }])).toBe(5000);
    expect(proposerAjustement(lot, [{ ...a, etat: "rembourse" }], { ...v, valeur: "plein" }, opts)).toMatchObject({ avant: 2500, ecart: 2500 });
  });
  it("décision indépendante, motif du refus, parcours du remboursement", () => {
    const a = proposerAjustement(lot, [], v, opts);
    expect(() => deciderAjustement(a, "valider", { now: 2, par })).toThrow(/propre correction/);
    expect(() => deciderAjustement(a, "refuser", { now: 2, par: raf })).toThrow(/motif/);
    const b = deciderAjustement(a, "valider", { now: 2, par: raf });
    expect(b.etat).toBe("a_rembourser");
    expect(() => deciderAjustement(b, "valider", { now: 3, par: raf })).toThrow(/déjà/);
    expect(reglerRemboursement(b, { now: 3, par: raf, compte: "especes" }).etat).toBe("rembourse");
    expect(() => abandonnerRemboursement(b, { now: 3, par: raf, motif: "" })).toThrow(/motif/);
    expect(abandonnerRemboursement(b, { now: 3, par: raf, motif: "Parti" }).etat).toBe("abandonne");
  });
  it("complément : une seule ligne, date de la journée conservée", () => {
    const m = lotDuComplement({ id: "A", lotNum: "LS-1", site: "Tongon", date: "2026-11-03", cle: "a", nom: "A", poste: "Chauffeur", ecart: 2500 }, { id: "M", num: "LS-2", demande: "rat-M", now: 5, par });
    expect(m).toMatchObject({ total: 2500, du: "2026-11-03", au: "2026-11-03", complementDe: "LS-1", ajustement: "A" });
    expect(m.lignes).toHaveLength(1);
  });
});
