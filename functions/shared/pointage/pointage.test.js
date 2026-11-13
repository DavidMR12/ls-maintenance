import { describe, it, expect } from "vitest";
import {
  cadenceRappels, rangDu, fenetreClose, horloge, controlerDeclaration, nettoyerEquipe, clePersonne, cleSite, idJour,
  fusionnerConfigPointage, bilanEquipe, resumeJour, RANG_ESCALADE, controlerFinDeJournee, ecartCompteur, soirAttendu,
  participantsDe, dernierSite,
} from "./index.js";

const PHOTO = { id: "p", path: "photos/pointage/p.jpg", url: "https://firebasestorage.googleapis.com/p" };

const hm = (l) => l.map((m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`);
describe("rappels (section 22) : deux pointages, 8 h et 21 h ; +30 min, +1 h, puis toutes les 2 h", () => {
  const cfg = fusionnerConfigPointage(null);
  it("matin de 8 h à 20 h, soir de 21 h à 23 h 30", () => {
    expect(hm(cadenceRappels(cfg))).toEqual(["8:00", "8:30", "9:00", "11:00", "13:00", "15:00", "17:00", "19:00"]);
    expect(hm(cadenceRappels(cfg, "soir"))).toEqual(["21:00", "21:30", "22:00"]);
    expect(RANG_ESCALADE).toBe(2);
    expect(rangDu(cfg, 21 * 60 + 35, [0], "soir")).toBe(1);
    expect(fenetreClose(cfg, 23 * 60 + 30, "soir")).toBe(true);
  });
  it("responsables communs à tous les sites", () => {
    const c = fusionnerConfigPointage({ superviseurs: [{ uid: "s1", nom: "ASSEKE" }, { uid: "s2", nom: "SEKA" }, { uid: "s1" }] });
    expect(c.superviseurUids).toEqual(["s1", "s2"]);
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
  it("fenêtre du matin close à 20 h ; heure d'Abidjan = UTC", () => {
    expect(fenetreClose(cfg, 20 * 60)).toBe(true);
    expect(fenetreClose(cfg, 19 * 60 + 59)).toBe(false);
    expect(horloge(Date.UTC(2026, 9, 14, 8, 15))).toEqual({ date: "2026-10-14", minutes: 495 });
  });
});

describe("déclaration de la situation du jour (PNT-09, VEH-01 à 04, photo obligatoire)", () => {
  const err = (v, o) => controlerDeclaration(v, o);
  it("avec camion : véhicule, compteur et photo du compteur", () => {
    expect(err({ site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, unite: "km", photo: PHOTO })).toEqual([]);
    expect(err({ site: "Tongon", situation: "en_fonction_camion", vehicule: "", compteur: 120000, photo: PHOTO })).toHaveLength(1);
    expect(err({ site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: "", photo: PHOTO })[0]).toMatch(/kilométrage/);
    expect(err({ site: "Tongon", situation: "en_fonction_camion", vehicule: "CAT950", compteur: "", unite: "h", photo: PHOTO })[0]).toMatch(/horamètre/);
    expect(err({ site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, photo: null })[0]).toMatch(/Photo du compteur/);
  });
  it("compteur inférieur au dernier relevé du véhicule : bloqué", () => {
    expect(err({ site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 119000, photo: PHOTO }, { dernierCompteur: 120000 })[0]).toMatch(/inférieur/);
    expect(err({ site: "Tongon", situation: "en_fonction_camion", vehicule: "1791LR01", compteur: 120000, photo: PHOTO }, { dernierCompteur: 120000 })).toEqual([]);
  });
  it("sans camion : motif obligatoire, pas de compteur", () => {
    expect(err({ site: "Tongon", situation: "sans_camion", photo: PHOTO })).toHaveLength(1);
    expect(err({ site: "Tongon", situation: "sans_camion", motif: "Attente", photo: PHOTO })).toEqual([]);
  });
  it("malade et congé : ni photo ni diagnostic", () => {
    expect(err({ site: "Tongon", situation: "malade" })).toEqual([]);
    expect(err({ site: "Tongon", situation: "conge" })).toEqual([]);
  });
  it("autre : commentaire obligatoire ; pointage assisté : motif obligatoire", () => {
    expect(err({ site: "Tongon", situation: "autre", photo: PHOTO })).toHaveLength(1);
    expect(err({ site: "Tongon", situation: "repos", photo: PHOTO }, { assiste: true })[0]).toMatch(/pourquoi/);
    expect(err({ site: "Tongon", situation: "repos", photo: PHOTO, motifAssistance: "Pas de téléphone" }, { assiste: true })).toEqual([]);
  });
});

describe("équipes et clés", () => {
  it("membres avec ou sans compte, sans doublon ; superviseurs", () => {
    const e = nettoyerEquipe({ site: "Tongon",
      membres: [{ nom: "Kouassi  Jean" }, { nom: "KOUASSI JEAN" }, { nom: "Yao Paul", uid: "u2" }, { nom: "x" }] });
    expect(e.membres.map((m) => m.cle)).toEqual(["n:kouassi-jean", "u:u2"]);
  });
  it("identifiants de documents", () => {
    expect(cleSite("PFO Grand-Béréby")).toBe("pfo-grand-bereby");
    expect(clePersonne({ nom: "N'DRI Konan" })).toBe("n:n-dri-konan");
    expect(idJour("2026-10-14", "u:abc")).toBe("2026-10-14_u:abc");
  });
  it("bilan de l'équipe du jour et résumé d'une journée", () => {
    const membres = [{ cle: "a" }, { cle: "b" }, { cle: "c" }];
    expect(bilanEquipe(membres, [{ cle: "a", etat: "validee" }, { cle: "b", etat: "declaree" }]))
      .toEqual({ attendus: 3, declares: 2, valides: 1, manquants: 1, aCorriger: 0, soirAttendus: 0, soirPointes: 0 });
    expect(resumeJour({ situation: "en_fonction_camion", details: { vehicule: "1791LR01", compteur: 120000, unite: "km" } }))
      .toBe("Avec camion · 1791LR01 · 120000 km");
  });
});

describe("pointage du soir (fin de journée)", () => {
  const PH = { id: "p", url: "u" };
  const matin = { situation: "en_fonction_camion", etat: "declaree", details: { vehicule: "1791LR01", compteur: 120000, unite: "km" } };
  it("attendu pour les situations de travail ou de présence, pas pour malade ni congé", () => {
    expect(soirAttendu(matin)).toBe(true);
    expect(soirAttendu({ situation: "malade", etat: "declaree" })).toBe(false);
    expect(soirAttendu({ situation: "repos", etat: "attendu" })).toBe(false);
  });
  it("compteur de fin ≥ départ ; inchangé seulement avec motif ; photo obligatoire", () => {
    expect(controlerFinDeJournee({ compteurFin: 120180, photo: PH }, matin)).toEqual([]);
    expect(controlerFinDeJournee({ compteurFin: 119000, photo: PH }, matin)[0]).toMatch(/inférieur/);
    expect(controlerFinDeJournee({ compteurFin: 120000, photo: PH }, matin)[0]).toMatch(/inchangé/);
    expect(controlerFinDeJournee({ compteurFin: 120000, motifEcart: "Attente chargement", photo: PH }, matin)).toEqual([]);
    expect(controlerFinDeJournee({ compteurFin: 120180 }, matin)[0]).toMatch(/Photo/);
    expect(controlerFinDeJournee({ photo: PH }, { situation: "repos", etat: "declaree" })).toEqual([]);
  });
  it("distance calculée, jamais saisie", () => {
    expect(ecartCompteur({ ...matin, soir: { compteurFin: 120180 } })).toBe(180);
    expect(resumeJour({ ...matin, soir: { compteurFin: 120180 } })).toBe("Avec camion · 1791LR01 · 120000 km → 120180 (180 km)");
  });
  it("changement de camion pendant la journée (13/11/2026) : remise ≥ départ, prise ≥ dernier relevé du nouveau, fin ≥ prise", () => {
    const ch = { vehicule: "AA-025-BJ01", unite: "km", compteurRemise: 120150, compteurPrise: 45000 };
    expect(controlerFinDeJournee({ compteurFin: 45200, changement: ch, photo: PH }, matin)).toEqual([]);
    // Le nouveau camion a un kilométrage plus petit que l'ancien : accepté (c'était le blocage signalé)
    expect(controlerFinDeJournee({ compteurFin: 45200, photo: PH }, matin)[0]).toMatch(/changé de camion/);
    expect(controlerFinDeJournee({ compteurFin: 45200, changement: { ...ch, compteurRemise: 119000 }, photo: PH }, matin)[0]).toMatch(/remise/);
    expect(controlerFinDeJournee({ compteurFin: 44000, changement: ch, photo: PH }, matin)[0]).toMatch(/prise/);
    expect(controlerFinDeJournee({ compteurFin: 45200, changement: ch, photo: PH }, matin, { dernierNouveau: 46000 })[0]).toMatch(/dernier relevé/);
    expect(controlerFinDeJournee({ compteurFin: 45200, changement: { ...ch, vehicule: "1791-LR-01" }, photo: PH }, matin)[0]).toMatch(/même/);
    expect(controlerFinDeJournee({ compteurFin: 45200, changement: { ...ch, compteurPrise: "" }, photo: PH }, matin)[0]).toMatch(/pris/);
    expect(controlerFinDeJournee({ compteurFin: 45000, changement: { ...ch, compteurRemise: 120000 }, photo: PH }, matin)[0]).toMatch(/inchangés/);
    const j = { ...matin, soir: { compteurFin: 45200, changement: ch } };
    expect(ecartCompteur(j)).toBe(150 + 200);
    expect(resumeJour(j)).toBe("Avec camion · 1791LR01 → AA-025-BJ01 (changement de camion) · 350 km");
  });
});

describe("chauffeurs non fixes sur un site : liste unique, site déclaré chaque matin", () => {
  it("le site est obligatoire à la déclaration", () => {
    expect(controlerDeclaration({ situation: "repos", photo: PHOTO })[0]).toMatch(/site/);
  });
  it("liste unique « tous », ou union des anciennes équipes par site", () => {
    expect(participantsDe([{ id: "tous", membres: [{ cle: "a" }] }, { id: "tongon", membres: [{ cle: "b" }] }]).map((m) => m.cle)).toEqual(["a"]);
    expect(participantsDe([{ id: "tongon", membres: [{ cle: "a" }, { cle: "b" }] }, { id: "cml", membres: [{ cle: "b" }, { cle: "c" }] }]).map((m) => m.cle)).toEqual(["a", "b", "c"]);
  });
  it("dernier site déclaré ; configuration d'avant (sites cochés) = en service", () => {
    expect(dernierSite([{ date: "2026-10-15" }, { date: "2026-10-14", site: "Nassian" }])).toBe("Nassian");
    expect(fusionnerConfigPointage({ sitesActifs: ["Tongon"] }).actif).toBe(true);
    expect(fusionnerConfigPointage(null).actif).toBe(false);
  });
});
import { veilleDe, finDeVeillePossible, soirOuvert } from "./index.js";
describe("service de nuit (08/11/2026)", () => {
  it("veille, limite de midi, fin de journée ouverte", () => {
    expect(veilleDe("2026-11-01")).toBe("2026-10-31");
    expect(veilleDe("2026-01-01")).toBe("2025-12-31");
    expect(finDeVeillePossible(Date.UTC(2026, 10, 8, 11, 59))).toBe(true);
    expect(finDeVeillePossible(Date.UTC(2026, 10, 8, 12, 0))).toBe(false);
    expect(soirOuvert({ situation: "en_fonction_camion", etat: "validee", soir: { etat: "non_renseignee" } })).toBe(true);
    expect(soirOuvert({ situation: "en_fonction_camion", etat: "validee", soir: { etat: "declaree" } })).toBe(false);
    expect(soirOuvert(null)).toBe(false);
  });
});
