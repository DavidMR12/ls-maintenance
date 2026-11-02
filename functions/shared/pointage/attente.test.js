// Pointage hors connexion : date retenue, affichage et reprise de la file (TEC-03, TEC-04, REC34, REC46)
import { describe, it, expect } from "vitest";
import { dateDeclaration, erreurReseau, jourAvecAttente, viderFile } from "./attente.js";

const T = (iso) => Date.parse(iso);
const NOW = T("2026-10-14T12:00:00Z");

describe("dateDeclaration", () => {
  it("sans identifiant : date du serveur, quelle que soit l'heure envoyée", () => {
    expect(dateDeclaration({ heureAppareil: T("2026-10-10T08:00:00Z") }, NOW)).toMatchObject({ date: "2026-10-14", horsLigne: false });
  });
  it("envoi immédiat, envoi tardif, trop ancien, horloge dans le futur", () => {
    const d = (iso) => dateDeclaration({ horsLigneId: "x", heureAppareil: T(iso) }, NOW);
    expect(d("2026-10-14T11:59:00Z")).toMatchObject({ date: "2026-10-14", horsLigne: false, horlogeSuspecte: false });
    expect(d("2026-10-13T08:00:00Z")).toMatchObject({ date: "2026-10-13", horsLigne: true, tropAncienne: false });
    expect(d("2026-10-01T08:00:00Z")).toMatchObject({ tropAncienne: true });
    expect(d("2026-10-20T08:00:00Z")).toMatchObject({ date: "2026-10-14", horsLigne: true, horlogeSuspecte: true });
  });
});

it("erreurReseau : coupure à garder, refus à montrer", () => {
  expect(["unavailable", "deadline-exceeded", "storage/retry-limit-exceeded", "auth/network-request-failed"].every((code) => erreurReseau({ code }))).toBe(true);
  expect(["invalid-argument", "permission-denied", ""].some((code) => erreurReseau({ code }))).toBe(false);
});

it("jourAvecAttente : la journée en attente s'affiche, le soir devient possible, les autres jours ne bougent pas", () => {
  const attentes = [
    { type: "declarerSituation", date: "2026-10-14", data: { site: "Tongon", situation: "en_fonction_camion", vehicule: "A", compteur: 10, unite: "km" } },
    { type: "declarerFinDeJournee", date: "2026-10-14", data: { compteurFin: 20 } },
  ];
  expect(jourAvecAttente(null, attentes, "2026-10-14")).toMatchObject({ etat: "declaree", enAttente: true, site: "Tongon", details: { compteur: 10 }, soir: { etat: "declaree", compteurFin: 20 } });
  expect(jourAvecAttente(null, attentes, "2026-10-15")).toBeNull();
});

describe("viderFile", () => {
  const file = () => {
    const l = [{ id: "soir", at: 2 }, { id: "matin", at: 1 }, { id: "x", at: 3 }];
    return { l, lister: async () => l, retirer: async (id) => l.splice(l.findIndex((e) => e.id === id), 1) };
  };
  it("envoie dans l'ordre de saisie et retire après la réponse ; compte ce qui n'est pas retenu", async () => {
    const f = file(); const vus = [];
    const r = await viderFile({ ...f, envoyer: async (e) => { vus.push(e.id); return e.id === "x" ? { nonRetenue: "non" } : {}; } });
    expect(vus).toEqual(["matin", "soir", "x"]);
    expect(r).toMatchObject({ envoyes: 3, nonRetenues: ["non"], erreur: null });
    expect(f.l).toEqual([]);
  });
  it("coupure en cours : rien n'est perdu, le reste attend", async () => {
    const f = file();
    const r = await viderFile({ ...f, envoyer: async (e) => { if (e.id === "soir") throw Object.assign(new Error("x"), { code: "unavailable" }); } });
    expect(r.envoyes).toBe(1);
    expect(f.l.map((e) => e.id)).toEqual(["soir", "x"]);
  });
});
