import { describe, it, expect } from "vitest";
import {
  cadenceRappels, rangDu, fenetreClose, horloge, controlerDeclaration, nettoyerEquipe, clePersonne, cleSite, idJour,
  fusionnerConfigPointage, bilanEquipe, resumeJour, RANG_ESCALADE,
} from "./index.js";

const PHOTO = { id: "p", path: "photos/pointage/p.jpg", url: "https://firebasestorage.googleapis.com/p" };

describe("rappels (section 22) : 8 h, +30 min, +1 h, puis toutes les 2 h", () => {
  const cfg = fusionnerConfigPointage(null);
  it("cadence par défaut de 8 h à 18 h", () => {
    expect(cadenceRappels(cfg).map((m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`))
      .toEqual(["8:00", "8:30", "9:00", "11:00", "13:00", "15:00", "17:00"]);
    expect(RANG_ESCALADE).toBe(2);
  });
  it("un seul envoi par rang, jamais avant l'heure prévue", () => {
    expect(rangDu(cfg, 7 * 60 + 59)).toBeNull();
    expect(rangDu(cfg, 8 * 60)).toBe(0);
    expect(rangDu(cfg, 8 * 60 + 10, [0])).toBeNull();
    expect(rangDu(cfg, 9 * 60 + 5, [0, 1])).toBe(2);
    expect(rangDu(cfg, 12 * 60, [0, 1, 2])).toBe(3);
  });
  it("après une longue panne du serveur, on n'envoie que le dernier rang dû", () => {
    expect(rangDu(cfg, 14 * 60, [0])).toBe(4);
  });
  it("fenêtre close à 18 h ; heure d'Abidjan = UTC", () => {
    expect(fenetreClose(cfg, 18 * 60)).toBe(true);
    expect(fenetreClose(cfg, 17 * 60 + 59)).toBe(false);
    expect(horloge(Date.UTC(2026, 9, 14, 8, 15))).toEqual({ date: "2026-10-14", minutes: 495 });
  });
});

describe("déclaration de la situation du jour (PNT-09, VEH-01 à 04, photo obligatoire)", () => {
  const err = (v, o) => controlerDeclaration(v, o);
  it("avec camion : véhicule, compteur et photo du compteur", () => {
    expect(err({ situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO })).toEqual([]);
    expect(err({ situation: "en_fonction_camion", vehicule: "", compteur: 120000, photo: PHOTO })).toHaveLength(1);
    expect(err({ situation: "en_fonction_camion", vehicule: "1791LR01", compteur: "", photo: PHOTO })[0]).toMatch(/kilométrage/);
    expect(err({ situation: "en_fonction_camion", vehicule: "CAT950", compteur: "", unite: "h", photo: PHOTO })[0]).toMatch(/horamètre/);
    expect(err({ situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, photo: null })[0]).toMatch(/Photo du compteur/);
  });
  it("compteur inférieur au dernier relevé du véhicule : bloqué", () => {
    expect(err({ situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 119000, photo: PHOTO }, { dernierCompteur: 120000 })[0]).toMatch(/inférieur/);
    expect(err({ situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, photo: PHOTO }, { dernierCompteur: 120000 })).toEqual([]);
  });
  it("sans camion : motif obligatoire, pas de compteur", () => {
    expect(err({ situation: "sans_camion", photo: PHOTO })).toHaveLength(1);
    expect(err({ situation: "sans_camion", motif: "Attente", photo: PHOTO })).toEqual([]);
  });
  it("malade et congé : ni photo ni diagnostic", () => {
    expect(err({ situation: "malade" })).toEqual([]);
    expect(err({ situation: "conge" })).toEqual([]);
  });
  it("autre : commentaire obligatoire ; pointage assisté : motif obligatoire", () => {
    expect(err({ situation: "autre", photo: PHOTO })).toHaveLength(1);
    expect(err({ situation: "repos", photo: PHOTO }, { assiste: true })[0]).toMatch(/pourquoi/);
    expect(err({ situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }, { assiste: true })).toEqual([]);
  });
});

describe("équipes et clés", () => {
  it("membres avec ou sans compte, sans doublon ; superviseurs", () => {
    const e = nettoyerEquipe({ site: "Tongon", superviseurs: [{ uid: "s1", nom: "ASSEKE" }, { uid: "s1" }],
      membres: [{ nom: "Kouassi  Jean" }, { nom: "KOUASSI JEAN" }, { nom: "Yao Paul", uid: "u2" }, { nom: "x" }] });
    expect(e.membres.map((m) => m.cle)).toEqual(["n:kouassi-jean", "u:u2"]);
    expect(e.superviseurUids).toEqual(["s1"]);
  });
  it("identifiants de documents", () => {
    expect(cleSite("PFO Grand-Béréby")).toBe("pfo-grand-bereby");
    expect(clePersonne({ nom: "N'DRI Konan" })).toBe("n:n-dri-konan");
    expect(idJour("2026-10-14", "u:abc")).toBe("2026-10-14_u:abc");
  });
  it("bilan de l'équipe du jour et résumé d'une journée", () => {
    const membres = [{ cle: "a" }, { cle: "b" }, { cle: "c" }];
    expect(bilanEquipe(membres, [{ cle: "a", etat: "validee" }, { cle: "b", etat: "declaree" }]))
      .toEqual({ attendus: 3, declares: 2, valides: 1, manquants: 1, aCorriger: 0 });
    expect(resumeJour({ situation: "en_fonction_camion", details: { vehicule: "1791LR01", compteur: 120000, unite: "km" } }))
      .toBe("Avec camion · 1791LR01 · 120000 km");
  });
});
