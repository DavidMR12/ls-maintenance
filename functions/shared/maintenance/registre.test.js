// Registre modifiable du parc (v184)
import { describe, it, expect } from "vitest";
import { ENGINS_BASE } from "./parc-base.js";
import { peutGererParc, nettoyerFiche, fusionnerRegistre, controlerFiche, avecAncienneImmat, differencesFiche } from "./registre.js";

const base = ENGINS_BASE.length;
const camion = { id: " aa-123-bb01 ", famille: "BENNES", marque: "HOWO", compteur: "km", alias: "ww-1, AA123BB01" };

describe("registre du parc", () => {
  it("droits : superviseurs, responsables, coordinateurs, responsable Maintenance, Direction, support ; pas un maintenancier", () => {
    const cfg = { superviseurs: [{ uid: "s" }], responsables: [{ uid: "r" }], coordinateurs: [], maintenance: [{ uid: "m" }] };
    expect(["s", "r", "m"].map((uid) => peutGererParc({ uid }, cfg))).toEqual([true, true, true]);
    expect(peutGererParc({ uid: "x", roleCaisse: "DG" }, cfg)).toBe(true);
    expect(peutGererParc({ uid: "x", roleMaintenance: "responsable" }, cfg)).toBe(true);
    expect(peutGererParc({ uid: "x", support: true }, cfg)).toBe(true);
    expect(peutGererParc({ uid: "x", roleMaintenance: "saisie" }, cfg)).toBe(false);
  });
  it("fiche nettoyée : majuscules, l'immatriculation elle-même n'est pas une autre écriture, attelage sans compteur", () => {
    expect(nettoyerFiche(camion)).toEqual({ id: "AA-123-BB01", famille: "BENNES", marque: "HOWO", compteur: "km", alias: ["WW-1"] });
    expect(nettoyerFiche({ id: "x1", famille: "ATTELAGES", compteur: "km" }).compteur).toBeNull();
    expect(nettoyerFiche({ id: "x1", famille: "INCONNUE" }).famille).toBe("");
  });
  it("ajout, modification et retrait fusionnés avec la base", () => {
    const b = ENGINS_BASE[0];
    const fiches = {
      AA123BB01: { fiche: nettoyerFiche(camion) },
      [b.id.replace(/[^A-Z0-9]/g, "")]: { fiche: { ...b, marque: "RENAULT T" }, retire: { motif: "Vendu" } },
    };
    const tous = fusionnerRegistre(fiches);
    expect(tous).toHaveLength(base + 1);
    expect(tous[0]).toMatchObject({ id: b.id, marque: "RENAULT T", modifie: true, retire: { motif: "Vendu" } });
    expect(tous.at(-1)).toMatchObject({ id: "AA-123-BB01", origine: "ajout", cle: "AA123BB01" });
  });
  it("contrôles : champs obligatoires et aucune écriture en double, même chez un retiré", () => {
    const tous = fusionnerRegistre({});
    const f = nettoyerFiche(camion);
    expect(controlerFiche(f, tous)).toBeNull();
    expect(controlerFiche({ ...f, marque: "" }, tous)).toMatch(/marque/);
    expect(controlerFiche({ ...f, compteur: null }, tous)).toMatch(/compteur/);
    expect(controlerFiche(nettoyerFiche({ ...camion, id: "1792-LR-01" }), tous)).toMatch(/déjà utilisé par 1792LR01/);
    expect(controlerFiche(nettoyerFiche({ ...camion, alias: "36967WWCI01" }), tous)).toMatch(/AA-034-CK/);
    // Le matériel modifié ne se gêne pas lui-même
    const lui = tous.find((e) => e.id === "1792LR01");
    expect(controlerFiche(nettoyerFiche({ ...lui, marque: "HOWO A7" }), tous, lui.cle)).toBeNull();
    const retire = fusionnerRegistre({ AA123BB01: { fiche: f, retire: { motif: "Vendu" } } });
    expect(controlerFiche(f, retire)).toMatch(/retiré/);
  });
  it("nouvelle immatriculation : l'ancienne reste une autre écriture ; journal lisible", () => {
    const avant = { id: "LS-005", alias: [], famille: "ATTELAGES", marque: "Semi-remorque SALIF" };
    const apres = avecAncienneImmat(nettoyerFiche({ ...avant, id: "AB-777-CD01" }), avant);
    expect(apres.alias).toEqual(["LS-005"]);
    expect(differencesFiche(avant, apres)).toEqual(["Immatriculation : LS-005 → AB-777-CD01", "Autres écritures : LS-005"]);
  });
});

describe("Sortie d'un site (09/11/2026)", () => {
  it("RAF, Direction, responsable Maintenance et support ; pas les superviseurs", async () => {
    const { peutSortirDuSite } = await import("./registre.js");
    const cfg = { superviseurs: [{ uid: "s" }], maintenance: [{ uid: "m" }] };
    expect([{ uid: "a", roleCaisse: "RAF" }, { uid: "b", roleCaisse: "DG" }, { uid: "m" }, { uid: "r", roleMaintenance: "responsable" }, { uid: "t", support: true }].every((u) => peutSortirDuSite(u, cfg))).toBe(true);
    expect([{ uid: "s" }, { uid: "x", roleCaisse: "SUP" }, null].some((u) => peutSortirDuSite(u, cfg))).toBe(false);
  });
});
