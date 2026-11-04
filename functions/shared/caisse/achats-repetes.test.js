import { describe, it, expect } from "vitest";
import {
  achatsRepetes, estElementFiltrant, controlerDemande, creerDemande, notificationRepetition, fusionnerConfig, validerConfig, CONFIG_DEFAUT,
  calculerTotaux, synchroniserDemande,
} from "./index.js";

// Réponses de David (16/10/2026) : 90 jours, éléments filtrants non concernés, motif obligatoire, alerte à Boris et au HSE
const config = fusionnerConfig(null);
const ligne = (nom, engin, fam = "Freinage") => ({ lib: `1 × ${nom}`, mt: 20000, piece: { fam, nom, engin, qte: 1, pu: 20000, pos: "Avant gauche", qual: "Origine", spec: "", ref: "R1" } });
const ancienne = (id, date, l, o = {}) => ({ id, num: `LS-${id}`, date, statut: "valide", lignes: [l], ...o });
const autres = [
  ancienne("1", "2026-08-01", ligne("Plaquette de frein", "1791LR01")),   // 76 jours avant
  ancienne("2", "2026-06-01", ligne("Plaquette de frein", "1745KE01")),   // plus de 90 jours
  ancienne("3", "2026-10-01", ligne("Filtre à huile", "1791LR01", "Filtration")),
  ancienne("4", "2026-10-02", ligne("Plaquette de frein", "443WWCI01"), { statut: "refuse" }),
];
const v = (lignes, o = {}) => ({ date: "2026-10-16", lignes, ...o });

describe("achats répétés (90 jours)", () => {
  it("même pièce, même engin, dans les 90 jours ; plaques comparées sans tirets ni espaces", () => {
    const r = achatsRepetes(v([ligne("Plaquette de frein", "1791 LR 01")]), autres);
    expect(r).toEqual([{ piece: "Plaquette de frein", engin: "1791 LR 01", achats: [{ id: "1", num: "LS-1", date: "2026-08-01" }] }]);
  });
  it("au-delà de 90 jours, autre engin, demande refusée, éléments filtrants, stock du site : rien", () => {
    expect(achatsRepetes(v([ligne("Plaquette de frein", "1745KE01")]), autres)).toEqual([]);
    expect(achatsRepetes(v([ligne("Plaquette de frein", "443WWCI01")]), autres)).toEqual([]);
    expect(achatsRepetes(v([ligne("Filtre à huile", "1791LR01", "Filtration")]), autres)).toEqual([]);
    expect(achatsRepetes(v([ligne("Plaquette de frein", "STOCK DU SITE")]), autres)).toEqual([]);
    expect(estElementFiltrant({ nom: "Filtre décanteur (séparateur)" })).toBe(true);
    expect(estElementFiltrant({ nom: "Décanteur" })).toBe(true);
  });
  it("demande bloquée sans motif ; avec motif, enregistrée avec les achats précédents", () => {
    const form = (o = {}) => {
      const lignes = [ligne("Plaquette de frein", "1791LR01")];
      return { type: "pieces", service: "Maintenance", sites: ["Tongon"], site: "Tongon", date: "2026-10-16", objet: "Plaquettes 1791LR01",
        lignes, ...calculerTotaux(lignes, "Espèces", 1), mode: "Espèces", benef: "Garage", fournisseur: "CFAO", executant: "c", executantNom: "C",
        demandeurNom: "Nom sup", chauffeur: "KONE ALI", modele: "HOWO", cause: "Usure", sansProforma: true, motifSansProforma: "Urgence", ...o };
    };
    const ctl = (o) => controlerDemande(form(o), { config, photos: [{ label: "Photo de l’ancienne pièce" }], autres });
    expect(ctl().checks.some((c) => c.s === "ko" && /indiquer le motif/.test(c.m))).toBe(true);
    expect(ctl({ motifRepetition: "Casse chantier" }).checks.some((c) => /indiquer le motif/.test(c.m))).toBe(false);
    const u = { uid: "s", nom: "S", roles: ["SUP"] };
    expect(() => creerDemande(form(), u, config, { now: 1, num: "n", autres, photos: [{ label: "Photo de l’ancienne pièce" }] })).toThrow(/indiquer le motif/);
    const d = creerDemande(form({ motifRepetition: "Casse chantier" }), u, config, { now: 1, num: "n", autres, photos: [{ label: "Photo de l’ancienne pièce" }] });
    expect(d.repetition).toMatchObject({ jours: 90, motif: "Casse chantier", achats: [{ piece: "Plaquette de frein", engin: "1791LR01" }] });
    expect(notificationRepetition(undefined, d, "x").titre).toContain("Plaquette de frein");
    expect(notificationRepetition(d, d, "x")).toBeNull();
  });
  it("alertes : Boris et le HSE par défaut, liste modifiable dans les Paramètres", () => {
    expect(config.destinatairesRepetition).toContain("ANOMAN ASSEMIEN BORIS DIDIER");
    expect(validerConfig({ ...CONFIG_DEFAUT, destinatairesRepetition: ["djirobo alexandra"] }).config.destinatairesRepetition).toEqual(["DJIROBO ALEXANDRA"]);
  });
  it("achat saisi dans la Maintenance : signalé dans la Caisse avec le motif de la saisie, sans blocage", () => {
    const e = { ts: "2026-10-16T08:00:00Z", type: "achat", maintenancier: "KOFFI", camion: "1791LR01", site: "Tongon", piece: "Plaquette de frein",
      quantite: 1, montant: 20000, fournisseur: "CFAO", mode_paiement: "Espèces", validation_achat: "en_attente", motif_repetition: "Casse" };
    const r = synchroniserDemande(e, null, { idSaisie: "e9", config, now: 1, autres });
    expect(r.demande.repetition).toMatchObject({ motif: "Casse", achats: [{ engin: "1791LR01" }] });
  });
});
