import { describe, it, expect } from "vitest";
import {
  CONFIG_DEFAUT, fusionnerConfig, creerDemande, valider, refuser, demanderInfos, repondreInfos, peutValider, peutRefuser,
  peutDemanderInfos, peutRepondreInfos, infosEnAttente, groupePriorite, libelleEtat, notificationInfos, avecEtat, modifier, peutModifier,
} from "./index.js";

// Demande d'informations complémentaires au demandeur (demande de la Direction du 18/10/2026)
const cfg = fusionnerConfig(JSON.parse(JSON.stringify(CONFIG_DEFAUT)));
const NOW = 1_790_000_000_000;
const u = (uid, roles, x = {}) => ({ uid, nom: `Nom ${uid}`, roles, ...x });
const LEONIE = u("leonie", ["DG"]);
const RAF = u("raf", ["RAF"], { payeur: true });
const SUP = u("sup", ["SUP"]);
const AUTRE = u("autre", ["SUP"]);
const form = (o = {}) => ({
  type: "carburant", service: "Administration", site: "Tongon", sites: ["Tongon"], date: "2026-10-14", objet: "Frais de route Tongon",
  lignes: [{ lib: "Route", mt: 20000 }], benef: "KOUASSI JEAN", fournisseur: "Péage", mode: "Espèces",
  executant: "c", executantNom: "Caisse", demandeurNom: "Nom sup", camions: ["1791LR01"], ...o,
});
const demande = () => creerDemande(form(), SUP, cfg, { now: NOW, num: "LS-2610-050", photos: [{ id: "p", label: "Photo" }] });
const aLaDirection = () => valider(demande(), RAF, cfg, { now: NOW });

describe("Demander des informations au demandeur", () => {
  it("la Direction peut demander des informations à son étape ; la demande reste en attente, sans validation possible", () => {
    const d0 = aLaDirection();
    expect(peutDemanderInfos(d0, LEONIE, cfg)).toBe(true);
    const d = avecEtat(demanderInfos(d0, LEONIE, cfg, { now: NOW + 1, question: "Préciser le trajet et joindre le ticket" }));
    expect(d.statut).toBe("attente");
    expect(d.etape).toBe(d0.etape);
    expect(infosEnAttente(d)).toBe(true);
    expect(libelleEtat(d)).toBe("En attente d’informations du demandeur");
    expect(peutValider(d, LEONIE, cfg)).toBe(false);
    expect(() => valider(d, LEONIE, cfg, { now: NOW + 2 })).toThrow(/informations ont été demandées/);
    expect(peutDemanderInfos(d, LEONIE, cfg)).toBe(false); // une question à la fois
    expect(peutRefuser(d, LEONIE, cfg)).toBe(true); // le refus reste possible
    expect(refuser(d, LEONIE, cfg, { now: NOW + 2, motif: "Pas de réponse" }).statut).toBe("refuse");
  });
  it("la Direction peut aussi demander avant son étape ; ni le demandeur ni un autre compte", () => {
    const d = demande();
    expect(peutDemanderInfos(d, LEONIE, cfg)).toBe(true);
    expect(peutDemanderInfos(d, RAF, cfg)).toBe(true); // valideur de l'étape en cours
    expect(peutDemanderInfos(d, SUP, cfg)).toBe(false);
    expect(peutDemanderInfos(d, AUTRE, cfg)).toBe(false);
    expect(() => demanderInfos(d, LEONIE, cfg, { now: NOW, question: "?" })).toThrow(/Précisez/);
  });
  it("seul le demandeur répond ; la validation reprend à la même étape", () => {
    const d = demanderInfos(aLaDirection(), LEONIE, cfg, { now: NOW + 1, question: "Joindre le ticket de péage" });
    expect(peutRepondreInfos(d, SUP)).toBe(true);
    expect(peutRepondreInfos(d, AUTRE)).toBe(false);
    expect(peutRepondreInfos(d, LEONIE)).toBe(false);
    expect(() => repondreInfos(d, SUP, cfg, { now: NOW + 2, reponse: "" })).toThrow(/texte ou photo/);
    const r = repondreInfos(d, SUP, cfg, { now: NOW + 2, reponse: "", photos: [{ id: "t", url: "u" }] });
    expect(infosEnAttente(r)).toBe(false);
    expect(r.infos.echanges.map((x) => x.sorte)).toEqual(["question", "reponse"]);
    expect(peutValider(r, LEONIE, cfg)).toBe(true);
    expect(valider(r, LEONIE, cfg, { now: NOW + 3 }).statut).toBe("valide");
    expect(r.histo.map((h) => h.action)).toContain("Informations fournies");
  });
  it("classement : plus « à valider par moi » pendant l'attente des informations", () => {
    const d0 = aLaDirection();
    expect(groupePriorite(d0, LEONIE)).toBe(1);
    expect(groupePriorite(demanderInfos(d0, LEONIE, cfg, { now: NOW, question: "Préciser le trajet" }), LEONIE)).toBe(3); // 13/11/2026 : chez le demandeur, plus en tête chez le valideur
  });
  it("notifications : la question au demandeur, la réponse à l'auteur de la question", () => {
    const d0 = aLaDirection();
    const q = demanderInfos(d0, LEONIE, cfg, { now: NOW, question: "Préciser le trajet" });
    expect(notificationInfos(d0, q, "x").uids).toEqual(["sup"]);
    const r = repondreInfos(q, SUP, cfg, { now: NOW + 1, reponse: "Tongon - Korhogo" });
    expect(notificationInfos(q, r, "x").uids).toEqual(["leonie"]);
    expect(notificationInfos(r, r, "x")).toBe(null);
  });
  it("le demandeur peut aussi modifier sa demande : validations gardées, retour direct à l'étape qui a posé la question", () => {
    const d0 = aLaDirection();
    const q = demanderInfos(d0, LEONIE, cfg, { now: NOW + 1, question: "Le montant semble élevé, préciser" });
    expect(peutModifier(d0, SUP)).toBe(false); // déjà validée par la RAF : pas de modification hors demande d'informations
    expect(peutModifier(q, SUP)).toBe(true);
    expect(peutModifier(q, AUTRE)).toBe(false);
    const m = modifier(q, { ...form({ lignes: [{ lib: "Route", mt: 15000 }] }), reponseInfos: "Un seul péage" }, SUP, cfg, { now: NOW + 2 });
    expect(m.etape).toBe(q.etape);
    expect(m.circuit[0].fait).toBeTruthy(); // validation RAF gardée
    expect(m.total).toBe(15000);
    expect(infosEnAttente(m)).toBe(false);
    expect(m.infos.echanges.at(-1)).toMatchObject({ sorte: "reponse", modification: true });
    expect(m.infos.echanges.at(-1).texte).toMatch(/montant.*Un seul péage/);
    expect(peutValider(m, LEONIE, cfg)).toBe(true);
    expect(notificationInfos(q, m, "x").uids).toEqual(["leonie"]);
  });
});
