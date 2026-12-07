import { describe, it, expect, vi } from "vitest";
vi.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: (_o, f) => f }));
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => ({}), FieldValue: {}, FieldPath: { documentId: () => "id" } }));
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({}) }));
const { fichiersDe, purgerEntrainement } = await import("./entrainement.js");

describe("purge des sites d'entraînement", () => {
  it("trouve tous les fichiers de la caisse d'une demande", () => {
    const d = { photos: [{ path: "photos/caisse/a.jpg" }], proformas: [{ path: "photos/caisse/b.pdf" }],
      justificatif: { photo: { path: "photos/caisse/c.jpg" } }, autre: { path: "ailleurs/x.jpg" } };
    expect([...fichiersDe(d)].sort()).toEqual(["photos/caisse/a.jpg", "photos/caisse/b.pdf", "photos/caisse/c.jpg"]);
  });
  it("ne fait rien avant le 11/12/2026 17 h", async () => {
    expect(await purgerEntrainement(Date.UTC(2026, 11, 11, 16, 59))).toEqual({ attente: true });
  });
});
