import { vi, describe, it, expect } from "vitest";
import {
  CONFIG_DEFAUT, creerDemande, modifier, fusionnerConfig, validerConfig, controlerDemande, calculerTotaux,
  POSTES_HSE_DEFAUT, postesHse, estServiceHse, demandeHorsModuleHse, MESSAGE_POSTE_HSE, MESSAGE_CHAUFFEUR_HSE, chauffeurExige,
} from "./index.js";
import { classementTdb } from "./export-saisie.js";
import REF from "./listes-tableau-de-bord.json";
import { depensesHseParPoste } from "../financier/depenses.js";

// Module HSE (demande du SAF du 04/11/2026) : demandes du service HSE avec un poste de dépense HSE
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-11-04T08:00:00Z"));

const config = JSON.parse(JSON.stringify(CONFIG_DEFAUT));
const NOW = Date.parse("2026-11-04T08:00:00Z");
const HSE = { uid: "assero", nom: "ASSERO MARTIN", roles: ["HSE"] };
const PHOTO = { id: "p0", label: "Justificatif", at: 1 };
const form = (o = {}) => ({
  type: "autre", service: "HSE", posteHse: "EPI / équipements de protection", sites: ["Tongon"], date: "2026-11-04",
  objet: "Achat de casques et gilets", lignes: [{ lib: "Casques de chantier", mt: 60000 }], mode: "Espèces",
  benef: "QUINCAILLERIE DU NORD", fournisseur: "QUINCAILLERIE DU NORD", executant: "m1", executantNom: "Caissier", demandeurNom: "ASSERO MARTIN", chauffeur: "KONE ALI", ...o,
});

describe("Module HSE", () => {
  it("postes de départ = onglet HSE du tableau de bord, liste modifiable", () => {
    expect(POSTES_HSE_DEFAUT).toHaveLength(10);
    for (const p of POSTES_HSE_DEFAUT) expect(REF.postes.HSE).toContain(p);
    expect(fusionnerConfig({}).postesHse).toEqual(POSTES_HSE_DEFAUT);
    const { config: c } = validerConfig({ ...fusionnerConfig({}), postesHse: ["EPI / équipements de protection", " Nouveau poste "] });
    expect(c.postesHse).toEqual(["EPI / équipements de protection", "Nouveau poste"]);
    expect(postesHse({ postesHse: [] })).toEqual(POSTES_HSE_DEFAUT);
  });
  it("poste HSE obligatoire pour le service HSE, gardé dans la demande", () => {
    const d = creerDemande(form(), HSE, config, { now: NOW, num: "LS-2611-001", photos: [PHOTO] });
    expect(d).toMatchObject({ service: "HSE", posteHse: "EPI / équipements de protection" });
    expect(() => creerDemande(form({ posteHse: "" }), HSE, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow(MESSAGE_POSTE_HSE);
    // Autre service : pas de poste HSE
    const v = form({ service: "Administration", posteHse: "EPI / équipements de protection" });
    expect(creerDemande(v, { uid: "x", nom: "X", roles: ["SUP"] }, config, { now: NOW, num: "n", photos: [PHOTO] }).posteHse).toBe("");
    const ctl = controlerDemande({ ...form({ posteHse: "" }), ...calculerTotaux(form().lignes, "Espèces", config.fraisPct) }, { config, photos: [PHOTO] });
    expect(ctl.checks.some((c) => c.s === "ko" && c.m === MESSAGE_POSTE_HSE)).toBe(true);
  });
  it("chauffeur exigé sur toute demande HSE (décision de David du 04/11/2026)", () => {
    expect(() => creerDemande(form({ chauffeur: "" }), HSE, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow(MESSAGE_CHAUFFEUR_HSE);
    expect(creerDemande(form(), HSE, config, { now: NOW, num: "n", photos: [PHOTO] }).chauffeur).toBe("KONE ALI");
    // Plusieurs chauffeurs (05/11/2026)
    const d2 = creerDemande(form({ chauffeur: "", chauffeurs: ["kone ali", "TRAORE SEYDOU"] }), HSE, config, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d2.chauffeurs).toEqual(["KONE ALI", "TRAORE SEYDOU"]);
    expect(d2.chauffeur).toBe("KONE ALI, TRAORE SEYDOU");
    expect(chauffeurExige({ service: "HSE", type: "ration" })).toBe(true);
  });
  it("prestation de service : chauffeur facultatif, gardé s'il est choisi (05/11/2026)", () => {
    expect(creerDemande(form({ type: "prestation", chauffeur: "" }), HSE, config, { now: NOW, num: "n", photos: [PHOTO] }).chauffeur).toBe("");
    expect(creerDemande(form({ type: "prestation" }), HSE, config, { now: NOW, num: "n", photos: [PHOTO] }).chauffeur).toBe("KONE ALI");
  });
  it("le profil HSE ne fait que des demandes du service HSE", () => {
    expect(estServiceHse({ service: "HSE" })).toBe(true);
    expect(demandeHorsModuleHse(["HSE"], { service: "HSE" })).toBe(false);
    expect(demandeHorsModuleHse(["HSE"], { service: "Opération" })).toBe(true);
    expect(demandeHorsModuleHse(["SUP"], { service: "Opération" })).toBe(false);
  });
  it("modification : le poste se change, reste obligatoire", () => {
    const d = { id: "d1", ...creerDemande(form(), HSE, config, { now: NOW, num: "LS-2611-001", photos: [PHOTO] }) };
    const m = modifier(d, form({ posteHse: "Visites médicales / aptitude" }), HSE, config, { now: NOW + 1000 });
    expect(m.posteHse).toBe("Visites médicales / aptitude");
  });
  it("export SAISIE CAISSE : le poste HSE donne poste, catégorie et type des listes du tableau de bord", () => {
    for (const p of POSTES_HSE_DEFAUT) {
      const c = classementTdb({ type: "autre", service: "HSE", posteHse: p, lignes: [] });
      expect(c.verifier).toBe(false);
      expect(REF.postes.HSE).toContain(c.poste);
      expect(REF.categories).toContain(c.categorie);
      expect(REF.types).toContain(c.type);
    }
    expect(classementTdb({ type: "autre", service: "HSE", posteHse: "Poste ajouté", lignes: [] })).toMatchObject({ poste: "Divers HSE", verifier: true });
  });
  it("synthèse du mois par poste (refusées et annulées exclues)", () => {
    const d = (id, poste, total, o = {}) => ({ id, service: "HSE", posteHse: poste, total, statut: "attente", createdAt: Date.parse("2026-11-03T10:00:00Z"), ...o });
    const s = depensesHseParPoste([
      d("a", "EPI / équipements de protection", 60000), d("b", "EPI / équipements de protection", 40000),
      d("c", "Frais de mission", 150000), d("e", "", 5000), d("f", "Frais de mission", 1, { statut: "refuse" }),
      d("g", "Frais de mission", 1, { service: "Opération" }), d("h", "Frais de mission", 1, { createdAt: Date.parse("2026-10-31T10:00:00Z") }),
    ], { du: "2026-11-01", au: "2026-11-30" });
    expect(s.total).toBe(255000);
    expect(s.postes.map((p) => [p.poste, p.nombre])).toEqual([["Frais de mission", 1], ["EPI / équipements de protection", 2], ["Poste non précisé", 1]]);
  });
});

import { circuitPour, VALIDEUR_HSE, peutValider, notificationValidation } from "./index.js";
describe("premier valideur des demandes HSE (06/11/2026)", () => {
  const ANKRA = { uid: "ank", nom: VALIDEUR_HSE, roles: ["SUP"] };
  it("étape nominative en tête du circuit HSE, absente ailleurs", () => {
    const c = circuitPour("HSE", 20000, config, "fourn").etapes;
    expect(c[0]).toMatchObject({ nom: VALIDEUR_HSE, hse: true });
    expect(c[c.length - 1].finale).toBe(true);
    expect(circuitPour("Maintenance", 20000, config, "fourn").etapes.some((e) => e.hse)).toBe(false);
  });
  it("seul M. Ankra valide cette étape ; notification vers le module HSE", () => {
    const d = creerDemande(form(), HSE, config, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.circuit[0].hse).toBe(true);
    expect(peutValider(d, ANKRA, config)).toBe(true);
    expect(peutValider(d, { uid: "x", nom: "AUTRE", roles: ["SUP"] }, config)).toBe(false);
    expect(peutValider(d, { uid: "r", nom: "TANO", roles: ["RAF"] }, config)).toBe(false);
    expect(notificationValidation(null, d, "id1")).toMatchObject({ nom: VALIDEUR_HSE, url: "/?module=hse" });
  });
  it("pas d'étape quand M. Ankra est lui-même le demandeur", () => {
    const d = creerDemande(form({ demandeurNom: VALIDEUR_HSE }), ANKRA, config, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.circuit.some((e) => e.hse)).toBe(false);
  });
});
