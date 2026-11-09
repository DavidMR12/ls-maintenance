import { describe, it, expect } from "vitest";
import { expliquerRefus } from "./refus.js";
import { texteRefusPresence } from "./rations/presence.js";

describe("refus expliqués clairement (08/11/2026)", () => {
  it("ration refusée : une ligne par personne et la marche à suivre", () => {
    const m = "❌ " + texteRefusPresence([{ nom: "SAVANE ALPHA", date: "2026-11-08", libelle: "pointé(e) à Olodio" }, { nom: "KONE ALI", date: "2026-11-08", libelle: "pas pointé(e) ce jour" }]);
    const r = expliquerRefus(m);
    expect(r.titre).toBe("Pointage manquant");
    expect(r.raison).toBe("Ration ou plat impossible sans pointage confirmé.");
    expect(r.details).toEqual([{ quoi: "SAVANE ALPHA le 08/11/2026", pourquoi: "pointé(e) à Olodio" }, { quoi: "KONE ALI le 08/11/2026", pourquoi: "pas pointé(e) ce jour" }]);
    expect(r.conseil).toMatch(/^La RH planifie la personne/);
  });
  it("message simple : pourquoi, puis que faire ; conseil par défaut selon le cas", () => {
    expect(expliquerRefus("Cette journée est déjà confirmée par le responsable : demandez-lui une correction.")).toMatchObject({ titre: "Action refusée", details: [] });
    expect(expliquerRefus("Déclaration trop ancienne. À régulariser avec les RH.")).toMatchObject({ titre: "Délai dépassé", raison: "Déclaration trop ancienne.", conseil: "À régulariser avec les RH." });
    expect(expliquerRefus("❌ Pas de connexion Internet.")).toMatchObject({ titre: "Pas de connexion", conseil: expect.stringMatching(/réseau/) });
    expect(expliquerRefus("Seul un responsable peut corriger un relevé de compteur.").titre).toBe("Action réservée");
    expect(expliquerRefus("Compteur inchangé : indiquez pourquoi (attente, pas de déplacement…).").details).toEqual([]);
    expect(expliquerRefus("").raison).toBe("L'action n'a pas pu être faite.");
  });
});

describe("messages techniques traduits (09/11/2026)", () => {
  it("erreur du navigateur en anglais → français, détail gardé pour le support", () => {
    const r = expliquerRefus("randomUUID is not a function");
    expect(r).toMatchObject({ titre: "Téléphone à mettre à jour", details: [] });
    expect(r.raison).toMatch(/navigateur de ce téléphone est trop ancien/);
    expect(r.conseil).toMatch(/Play Store.*Détail pour le support : randomUUID is not a function/);
    expect(expliquerRefus("Failed to fetch").titre).toBe("Pas de connexion");
    expect(expliquerRefus("Missing or insufficient permissions.").titre).toBe("Action réservée");
    expect(expliquerRefus("Something went wrong in the worker").titre).toBe("Problème technique");
  });
  it("les messages français du serveur restent tels quels", () => {
    expect(expliquerRefus("Le serveur ne répond pas. Réessayez dans un instant.")).toMatchObject({ raison: "Le serveur ne répond pas.", conseil: "Réessayez dans un instant." });
    expect(expliquerRefus("Compteur inchangé : indiquez pourquoi.").titre).toBe("Action refusée");
  });
});
