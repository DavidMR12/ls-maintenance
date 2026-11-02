import { describe, it, expect } from "vitest";
import { personnesDuLot, bilanRemise, etatRemise, ajouterReception, emarger, declarerRetour, confirmerRetour, cloturer, blocagesCloture, signatureValide, ficheAvecAttente } from "./remise.js";

const par = { uid: "s", nom: "SUP" };
const base = { id: "L", total: 57500, lignes: [
  { date: "2026-11-03", cle: "a", nom: "A", poste: "Chauffeur", montant: 5000 },
  { date: "2026-11-04", cle: "a", nom: "A", poste: "Chauffeur", montant: 5000 },
  { date: "2026-11-03", cle: "b", nom: "B", poste: "Chauffeur", montant: 40000 },
  { date: "2026-11-03", cle: "c", nom: "C", poste: "Chauffeur", montant: 7500 },
] };
const opts = (now = 1) => ({ now, par, paye: 57500, id: `r${now}` });
const recu = (montant = 57500) => ({ ...base, remise: ajouterReception(base, { montant }, opts()) });
const remiseVide = () => recu().remise;
const signe = (lot, cle) => ({ ...lot, remise: emarger(lot, cle, opts(2)).remise });

describe("remise sur site", () => {
  it("réunit les journées d'une personne", () => { expect(personnesDuLot(base).map((p) => [p.nom, p.jours, p.montant])).toEqual([["A", 2, 10000], ["B", 1, 40000], ["C", 1, 7500]]); });
  it("REC25 : 57 500 reçus, 50 000 distribués, 7 500 restent ; réception différente de distribution", () => {
    const lot = signe(signe(recu(), "a"), "b");
    expect(bilanRemise(lot, 57500)).toMatchObject({ recu: 57500, distribue: 50000, resteADistribuer: 7500 });
    expect(etatRemise(lot, 57500)).toBe("distribution");
    expect(etatRemise(recu(), 57500)).toBe("recu");
  });
  it("les états se suivent", () => {
    expect(etatRemise(base, 0)).toBe("attente");
    expect(etatRemise(base, 57500)).toBe("decaisse");
    expect(etatRemise(signe(signe(signe(recu(), "a"), "b"), "c"), 57500)).toBe("a_cloturer");
  });
  it("jamais plus que le décaissé ; les frais de transfert ne comptent pas comme argent reçu", () => {
    expect(() => ajouterReception(base, { montant: 60000 }, opts())).toThrow(/trop élevé/);
    expect(() => ajouterReception(base, { montant: 58000 }, { ...opts(), paye: 58000 })).toThrow(/trop élevé/);
    expect(() => ajouterReception(base, { montant: 20000 }, { ...opts(), paye: 10000 })).toThrow(/trop élevé/);
  });
  it("une seule signature par personne, et jamais sans l'argent sur site", () => {
    const lot = signe(recu(), "a");
    expect(() => emarger(lot, "a", opts())).toThrow(/déjà émargé/);
    expect(() => emarger(recu(5000), "a", opts())).toThrow(/pas assez/);
    expect(() => emarger(recu(), "z", opts())).toThrow(/pas dans le lot/);
  });
});

describe("reliquat et clôture", () => {
  const avecRetour = () => {
    const lot = signe(signe(recu(), "a"), "b");
    return { ...lot, remise: declarerRetour(lot, { montant: 7500, motif: "C absent" }, opts(3)) };
  };
  const conf = (lot) => ({ ...lot, remise: confirmerRetour(lot, "r3", { now: 4, par, compte: "especes" }).remise });
  it("retour limité à ce qui reste, motif obligatoire, argent déclaré plus distribuable", () => {
    expect(() => declarerRetour(recu(), { montant: 60000, motif: "trop" }, opts())).toThrow(/trop élevé/);
    expect(() => declarerRetour(recu(), { montant: 100, motif: "" }, opts())).toThrow(/motif/);
    expect(() => emarger(avecRetour(), "c", opts())).toThrow(/pas assez/);
  });
  it("CAI-05 : le reliquat confirmé clôture le lot et libère les seules journées non remises", () => {
    const lot = avecRetour();
    expect(blocagesCloture(lot, { paye: 57500 })[0]).toMatch(/confirmation/);
    const fin = cloturer(conf(lot), { now: 5, par, paye: 57500 });
    expect(fin.lignesLiberees).toEqual(["2026-11-03_c"]);
    expect(fin.remise.cloture.nonRemis).toEqual([{ cle: "c", nom: "C", montant: 7500 }]);
    expect(fin.remise.cloture.bilan).toMatchObject({ distribue: 50000, retourConfirme: 7500 });
    expect(() => emarger({ ...base, remise: fin.remise }, "c", opts())).toThrow(/clôturé/);
  });
  it("lot de complément non remis : la journée d'origine, déjà payée, ne revient jamais au calcul", () => {
    let lot = { ...avecRetour(), complementDe: "LS-1" };
    lot = conf(lot);
    expect(cloturer(lot, { now: 5, par, paye: 57500 }).lignesLiberees).toEqual([]);
  });
  it("argent resté sur site, demande pas soldée : pas de clôture", () => {
    expect(() => cloturer(recu(), { now: 5, par, paye: 57500 })).toThrow(/restent sur site/);
    expect(blocagesCloture(recu(), { paye: 57500, resteAPayer: 100 })[0]).toMatch(/à payer/);
  });
  it("écart entre décaissé et reçu : seule la Direction clôture, avec un motif", () => {
    let lot = recu(50000);
    lot = signe(signe(lot, "a"), "b");
    expect(() => cloturer(lot, { now: 5, par, paye: 57500 })).toThrow(/Direction/);
    expect(() => cloturer(lot, { now: 5, par, paye: 57500, direction: true })).toThrow(/Direction/);
    expect(cloturer(lot, { now: 5, par, paye: 57500, direction: true, motif: "Perte constatée" }).remise.cloture.motif).toBe("Perte constatée");
  });
  it("signature : image PNG seulement", () => {
    expect(signatureValide(`data:image/png;base64,${"A".repeat(200)}`)).toBe(true);
    expect(signatureValide("data:image/png;base64,")).toBe(false);
    expect(signatureValide(`data:text/html;base64,${"A".repeat(200)}`)).toBe(false);
  });
});

describe("sans réseau", () => {
  const fiche = { id: "L", lignes: base.lignes, remise: {}, bilan: bilanRemise(base, 57500), personnes: personnesDuLot(base) };
  const file = [
    { id: "r", type: "recevoirFondsRations", at: 1, par, data: { id: "L", montant: 10000 } },
    { id: "s", type: "emargerRation", at: 2, par, data: { id: "L", cle: "a", signature: "x" } },
    { id: "t", type: "emargerRation", at: 3, par, data: { id: "L", cle: "b", signature: "y" } },
    { id: "u", type: "emargerRation", at: 4, par, data: { id: "AUTRE", cle: "c", signature: "z" } },
  ];
  it("la fiche suit ce qui attend, selon les mêmes règles ; rien de plus que l'argent reçu", () => {
    const f = ficheAvecAttente(fiche, file);
    expect(f.bilan).toMatchObject({ recu: 10000, distribue: 10000, resteADistribuer: 0 });
    expect(f.personnes.find((p) => p.cle === "a").emargement).toMatchObject({ enAttente: true, signature: "x" });
    expect(f.personnes.find((p) => p.cle === "b").emargement).toBeUndefined();
    expect(f.personnes.find((p) => p.cle === "c").emargement).toBeUndefined();
  });
  it("une opération non retenue bloque la clôture, sauf décision motivée de la Direction", () => {
    let lot = signe(signe(signe(recu(), "a"), "b"), "c");
    lot = { ...lot, remise: { ...lot.remise, tentatives: [{ id: "x", nom: "A", montant: 10000, raison: "déjà émargé" }] } };
    expect(blocagesCloture(lot, { paye: 57500 })[0]).toMatch(/sans réseau/);
    expect(blocagesCloture(lot, { paye: 57500, direction: true, motif: "Vérifié sur site" })).toEqual([]);
  });
});

describe("remise bloquée par une correction", () => {
  const a = (etat, plus = {}) => ({ cle: "a", date: "2026-11-03", etat, ecart: -2500, apres: 2500, ...plus });
  it("correction en attente : la personne ne signe pas, les autres si", () => {
    const lot = recu();
    expect(() => emarger(lot, "a", { ...opts(2), ajustements: [a("proposee")] })).toThrow(/bloquée/);
    expect(() => emarger(lot, "a", { ...opts(2), ajustements: [a("a_rembourser")] })).toThrow(/bloquée/);
    expect(emarger(lot, "b", { ...opts(2), ajustements: [a("proposee")] }).personne.nom).toBe("B");
  });
  it("décision prise : refus = montant d'origine ; baisse = bon montant, le surplus reste à retourner", () => {
    expect(emarger(recu(), "a", { ...opts(2), ajustements: [a("refusee")] }).personne.montant).toBe(10000);
    const { remise, personne } = emarger(recu(), "a", { ...opts(2), ajustements: [a("deduite")] });
    expect(personne.montant).toBe(7500);
    expect(bilanRemise({ ...base, remise }, 57500)).toMatchObject({ distribue: 7500, resteADistribuer: 50000 });
  });
  it("journée ramenée à zéro : rien à signer, et elle ne revient pas au calcul à la clôture", () => {
    const seule = { id: "S", total: 5000, lignes: [{ date: "2026-11-03", cle: "a", nom: "A", montant: 5000 }] };
    const aj = [a("deduite", { ecart: -5000, apres: 0 })];
    const lot = { ...seule, remise: ajouterReception(seule, { montant: 5000 }, { now: 1, par, paye: 5000, id: "r" }) };
    expect(() => emarger(lot, "a", { now: 2, par, paye: 5000, ajustements: aj })).toThrow(/Rien à remettre/);
    const avecRetour = { ...lot, remise: declarerRetour(lot, { montant: 5000, motif: "Corrigé" }, { now: 3, par, paye: 5000, id: "x" }) };
    const pret = { ...avecRetour, remise: confirmerRetour(avecRetour, "x", { now: 4, par, compte: "especes" }).remise };
    const fin = cloturer(pret, { now: 5, par, paye: 5000, ajustements: aj });
    expect(fin.lignesLiberees).toEqual([]);
    expect(fin.remise.cloture.nonRemis).toEqual([]);
  });
  it("pas de clôture tant qu'une correction attend ; la fiche sans réseau applique le même blocage", () => {
    const lot = signe(signe(signe(recu(), "a"), "b"), "c");
    expect(blocagesCloture(lot, { paye: 57500, ajustements: [a("proposee")] })[0]).toMatch(/décision de la Finance/);
    const fiche = { id: "L", lignes: base.lignes, remise: remiseVide(), bilan: bilanRemise(recu(), 57500), personnes: personnesDuLot(base), ajustements: [a("proposee")] };
    const f = ficheAvecAttente(fiche, [{ id: "s", type: "emargerRation", at: 2, par, data: { id: "L", cle: "a", signature: "x" } }]);
    expect(f.personnes.find((p) => p.cle === "a")).toMatchObject({ bloquee: true, aRemettre: 10000 });
    expect(f.personnes.find((p) => p.cle === "a").emargement).toBeUndefined();
  });
});

describe("clôture et montant corrigé", () => {
  const seule = { id: "S", total: 5000, lignes: [{ date: "2026-11-03", cle: "a", nom: "A", montant: 5000 }] };
  const pret = () => {
    const lot = { ...seule, remise: ajouterReception(seule, { montant: 5000 }, { now: 1, par, paye: 5000, id: "r" }) };
    const r = { ...lot, remise: declarerRetour(lot, { montant: 5000, motif: "Absent" }, { now: 2, par, paye: 5000, id: "x" }) };
    return { ...r, remise: confirmerRetour(r, "x", { now: 3, par, compte: "especes" }).remise };
  };
  const aj = (plus) => ({ cle: "a", date: "2026-11-03", ...plus });
  const fin = (ajustements) => cloturer(pret(), { now: 4, par, paye: 5000, ajustements });
  it("sans correction : pas de montant imposé, le pointage décide", () => { expect(fin([]).montantsCorriges).toEqual({}); });
  it("baisse validée : le montant corrigé suit la journée", () => {
    expect(fin([aj({ etat: "deduite", ecart: -2500, apres: 2500 })]).montantsCorriges).toEqual({ "2026-11-03_a": 2500 });
  });
  it("complément validé : payé à part, la journée revient à son montant d'origine ; rejeté, rien n'est imposé", () => {
    expect(fin([aj({ etat: "complement", ecart: 2500 })]).montantsCorriges).toEqual({ "2026-11-03_a": 5000 });
    expect(fin([aj({ etat: "complement", ecart: 2500, rejete: true })]).montantsCorriges).toEqual({});
  });
});
