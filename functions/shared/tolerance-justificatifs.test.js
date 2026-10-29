import { vi, describe, it, expect, afterEach } from "vitest";
import { justificatifsExiges, FIN_TOLERANCE_JUSTIFICATIFS } from "./justificatifs.js";
import { CONFIG_DEFAUT, fusionnerConfig, controlerDemande, calculerTotaux, joindreJustificatif } from "./caisse/index.js";
import { controlerSoumission, lignesARegulariser, decider, recevoir } from "./maintenance/pieces.js";
import { appliquerTransition, controlerSaisieAvancee, fusionnerConfigFin } from "./financier/index.js";

// Décision de Mme SOULAMA du 21/10/2026 : justificatifs facultatifs jusqu'au dimanche 25/10/2026 à 6 h (Abidjan = UTC),
// puis toutes les restrictions reprennent d'elles-mêmes (les règles complètes sont testées dans les autres fichiers).
const AVANT = new Date("2026-10-25T05:59:00Z");
const APRES = new Date("2026-10-25T06:00:00Z");
afterEach(() => vi.useRealTimers());
const a = (d) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(d); };

describe("Tolérance sur les justificatifs jusqu'au 25/10/2026 à 6 h", () => {
  it("bascule à 6 h pile", () => {
    expect(FIN_TOLERANCE_JUSTIFICATIFS).toBe(APRES.getTime());
    expect(justificatifsExiges(AVANT.getTime())).toBe(false);
    expect(justificatifsExiges(APRES.getTime())).toBe(true);
  });

  it("Caisse : ration sans photo, gros montant sans devis → acceptés avant, bloqués après", () => {
    const config = JSON.parse(JSON.stringify(CONFIG_DEFAUT));
    // Ration sans photo (photo imposée pour les rations)
    const v = (o) => { const x = { type: "ration", service: "Opération", site: "TONGON", date: "2026-10-24", objet: "Ration chauffeurs", camion: "",
      lignes: [{ date: "2026-10-24", benef: "Koné Ali", poste: "Chauffeur", engin: "1791LR01", mt: 5000 }], mode: "Espèces", benef: "Koné Ali", wave: "",
      executant: "m1", executantNom: "Caissier", demandeurNom: "Nom sup", fournisseur: "Maquis du site", beneficiaires: ["Koné Ali"], ...o };
      return { ...x, ...calculerTotaux(x.lignes, x.mode, config.fraisPct) }; };
    a(AVANT);
    expect(controlerDemande(v(), { config, photos: [], aujourdhui: "2026-10-24" }).checks.some((c) => c.s === "ko" && /Photo/.test(c.m))).toBe(false);
    a(APRES);
    expect(controlerDemande(v(), { config, photos: [], aujourdhui: "2026-10-25" }).checks.some((c) => c.s === "ko" && /Photo/.test(c.m))).toBe(true);
    // Option explicite : l'instant peut aussi être donné au contrôle
    expect(controlerDemande(v(), { config, photos: [], aujourdhui: "2026-10-24", maintenant: AVANT.getTime() }).checks.some((c) => c.s === "ko" && /Photo/.test(c.m))).toBe(false);
  });

  it("Caisse : photo des articles achetés facultative avant, exigée après", () => {
    const d = { id: "x", num: "LS-1", type: "pieces", statut: "valide", paiement: { at: 1 }, demandeur: { uid: "sup", nom: "Sup" }, histo: [] };
    const SUP = { uid: "sup", nom: "Sup", roles: ["SUP"] };
    const PHOTO = { id: "p", path: "photos/caisse/p.jpg", url: "u", label: "Justificatif" };
    a(AVANT);
    expect(joindreJustificatif(d, SUP, {}, { now: AVANT.getTime(), nature: "facture", photo: PHOTO }).justificatif.photo).toEqual(PHOTO);
    a(APRES);
    expect(() => joindreJustificatif(d, SUP, {}, { now: APRES.getTime(), nature: "facture", photo: PHOTO })).toThrow(/photo des articles/);
  });

  it("Maintenance : photo par ligne, devis avant la RAF, BL à la réception", () => {
    const d = { immat: "1791LR01", site: "Tongon", origine: "panne", chauffeur: "FOFANA HAROUNA", nature: "achat", motif: "Panne frein", superviseur: { uid: "sup" }, demandeur: { uid: "dem" },
      etapes: [2, 3, 4], ticketId: null, motifSansTicket: { code: "preventif" },
      lignes: [{ designation: "Plaquettes", qte: 2, pu: 1000, fournisseur: "CFAO", ref: "WG9100443050", famille: "freinage", photos: [] }] };
    expect(controlerSoumission(d, AVANT.getTime()).some((m) => /photo/.test(m))).toBe(false);
    expect(controlerSoumission(d, APRES.getTime()).some((m) => /photo/.test(m))).toBe(true);
    expect(lignesARegulariser({ ...d, incomplet: true }, AVANT.getTime())).toEqual([]);
    expect(lignesARegulariser({ ...d, incomplet: true }, APRES.getTime())).toHaveLength(1);
    const tano = { uid: "tano", nom: "TANO", roleCaisse: "RAF" };
    const aLaRaf = { ...d, statut: "a_valider", etape: 3, version: 1, visas: [] };
    a(AVANT);
    expect(decider(aLaRaf, { decision: "valider", u: tano, at: AVANT.getTime() }).etape).toBe(4);
    a(APRES);
    expect(() => decider(aLaRaf, { decision: "valider", u: tano, at: APRES.getTime() })).toThrow(/Devis/);
    const approuvee = { ...d, statut: "approuvee", lignes: d.lignes.map((l) => ({ ...l, recue: 0, montee: 0, anomalies: [] })) };
    a(AVANT);
    expect(recevoir(approuvee, { lignes: [{ index: 0, conforme: 2 }], par: { uid: "sup" }, at: AVANT.getTime() }).statut).toBeTruthy();
    a(APRES);
    expect(() => recevoir(approuvee, { lignes: [{ index: 0, conforme: 2 }], par: { uid: "sup" }, at: APRES.getTime() })).toThrow(/bon de livraison/);
  });

  it("Financier : photo du chèque déposé facultative avant, exigée après", () => {
    const cfg = fusionnerConfigFin({ banques: [{ id: "sgbci", nom: "SGBCI", actif: true }] });
    const u = { uid: "c", roleCaisse: "CAISSE" };
    const op = { categorie: "client", statut: "recu", dateReception: "2026-10-10" };
    expect(appliquerTransition(op, "deposer", { date: "2026-10-11", banque: "sgbci" }, { u, cfg, maintenant: AVANT.getTime() }).champs.statut).toBe("depose");
    expect(() => appliquerTransition(op, "deposer", { date: "2026-10-11", banque: "sgbci" }, { u, cfg, maintenant: APRES.getTime() })).toThrow(/photo/);
    expect(controlerSaisieAvancee({ categorie: "client", dateDepot: "2026-10-11" }, u, [], AVANT.getTime())).toBeNull();
    expect(controlerSaisieAvancee({ categorie: "client", dateDepot: "2026-10-11" }, u, [], APRES.getTime())).toMatch(/photo/);
  });
});
