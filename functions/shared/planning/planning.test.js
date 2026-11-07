import { describe, it, expect } from "vitest";
import {
  nettoyerInscription, controlerInscription, estGestionnairePlanning, peutReglerPlanning, indexPlanning, inscrit, enActivite,
  personnesNourries, nonInscritsNourriture, filtrerPersonnesPlanning, etatPlanning, rubriqueDe, MESSAGE_NON_INSCRIT,
} from "./index.js";

// Demande du SAF du 29/10/2026, point 1 : planning des sites, inscription préalable au pointage et à la nourriture
const docs = [
  { nom: "FOFANA HAROUNA", poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-10-01" },
  { nom: "KONE MOUSSA", poste: "maintenancier", site: "", situation: "repos", debut: "2026-10-20" },
  { nom: "SEA JORES", poste: "chauffeur", site: "Tongon", situation: "activite", debut: "2026-10-01", retire: true },
];
const idx = indexPlanning(docs);

describe("Planning du personnel", () => {
  it("inscription : personne, poste, site si en activité, date de début ; deux rubriques", () => {
    expect(controlerInscription(nettoyerInscription({ nom: "x", poste: "chauffeur", situation: "activite", debut: "2026-10-29" }))).toMatch(/site/);
    expect(controlerInscription(nettoyerInscription({ nom: "x", poste: "chauffeur", situation: "repos", debut: "2026-10-29" }))).toBe("");
    expect(controlerInscription(nettoyerInscription({ nom: "x", poste: "chauffeur", situation: "activite", site: "Tongon", debut: "2026-10-29", finPrevue: "2026-10-01" }))).toMatch(/fin prévue/);
    expect(controlerInscription(nettoyerInscription({ nom: "x", poste: "", debut: "2026-10-29" }))).toMatch(/poste/);
    expect([rubriqueDe("chauffeur"), rubriqueDe("superviseur"), rubriqueDe("administratif")]).toEqual(["terrain", "terrain", "administratif"]);
  });
  it("seules les gestionnaires (Mme YTE, Mme KONE TILOKENI, Mme TANO) renseignent ; la Direction règle", () => {
    expect(estGestionnairePlanning({ uid: "y", nom: "YTE FATIMAH KPILE" }, null)).toBe(true);
    expect(estGestionnairePlanning({ uid: "k", nom: "KOUMA OUMOU" }, null)).toBe(false);
    expect(estGestionnairePlanning({ uid: "dg", nom: "SOULAMA LEONIE", c: "DG" }, null)).toBe(false);
    expect(estGestionnairePlanning({ uid: "t", nom: "KONE TILOKENI" }, null)).toBe(true);
    expect(estGestionnairePlanning({ uid: "s", nom: "SUPPORT TECHNIQUE", support: true }, null)).toBe(true);
    expect(estGestionnairePlanning({ uid: "a", nom: "TANO AXELLE MARIE-ANDREE" }, null)).toBe(true);
    expect(estGestionnairePlanning({ uid: "y", nom: "YTE FATIMAH KPILE" }, { gestionnaires: [{ uid: "autre" }] })).toBe(true);
    expect(estGestionnairePlanning({ uid: "autre", nom: "AUTRE" }, { gestionnaires: [{ uid: "autre" }] })).toBe(true);
    expect([peutReglerPlanning({ c: "DG" }), peutReglerPlanning({ support: true }), peutReglerPlanning({ c: "RAF" })]).toEqual([true, true, false]);
  });
  it("inscrits, en activité ; une personne retirée n'est plus inscrite", () => {
    expect([inscrit(idx, "fofana harouna"), inscrit(idx, "KONE MOUSSA"), inscrit(idx, "SEA JORES"), inscrit(idx, "INCONNU")]).toEqual([true, true, false, false]);
    expect([enActivite(idx, "FOFANA HAROUNA"), enActivite(idx, "KONE MOUSSA")]).toEqual([true, false]);
    expect(etatPlanning(idx, "INCONNU").libelle).toBe(MESSAGE_NON_INSCRIT);
  });
  it("nourriture : rations, plats, rations du personnel administratif ; refus toujours (le planning commande depuis le 08/11/2026)", () => {
    const d = { type: "ration", lignes: [{ benef: "FOFANA HAROUNA" }, { benef: "SEA JORES" }], beneficiaires: ["KONE MOUSSA"] };
    expect(personnesNourries(d)).toEqual(["FOFANA HAROUNA", "SEA JORES", "KONE MOUSSA"]);
    expect(nonInscritsNourriture(d, idx, { blocage: false })).toEqual(["SEA JORES"]);
    expect(nonInscritsNourriture(d, idx, { blocage: true })).toEqual(["SEA JORES"]);
    expect(personnesNourries({ type: "transport_admin", lignes: [{ benef: "A", nature: "Transport" }, { benef: "B", nature: "Ration" }] })).toEqual(["B"]);
    expect(personnesNourries({ type: "repas", groupe: [{ nom: "C" }] })).toEqual(["C"]);
    expect(personnesNourries({ type: "carburant", lignes: [{ benef: "D" }] })).toEqual([]);
  });
  it("listes : inscrits seulement (pointage : en activité), même avec un ancien réglage « sans blocage »", () => {
    const p = [{ nom: "FOFANA HAROUNA" }, { nom: "KONE MOUSSA" }, { nom: "INCONNU" }];
    expect(filtrerPersonnesPlanning(p, idx, { blocage: false })).toHaveLength(2);
    expect(filtrerPersonnesPlanning(p, idx, { blocage: true }).map((x) => x.nom)).toEqual(["FOFANA HAROUNA", "KONE MOUSSA"]);
    expect(filtrerPersonnesPlanning(p, idx, { blocage: true }, { activiteSeulement: true }).map((x) => x.nom)).toEqual(["FOFANA HAROUNA"]);
  });
});
