import { vi, describe, it, expect } from "vitest";
import { SITES, siteActuel, tousLesSites, verifierNouveauSite } from "../sites.js";
import {
  CONFIG_DEFAUT, calculerTotaux, lignePiece, estMobileMoney, formatF,
  palierPour, circuitPour, etapesDuPalier,
  peutValider, peutRefuser, peutPayer, peutJoindreRecuPaiement, peutJoindreJustificatif, peutModifier, peutAnnuler,
  peutVoirDemande, voitToutesLesDemandes, rolesEtape, executantsPossibles, codeCaisseValide, peutRecompterSolde,
  controlerDemande, exigencesFamille, PHOTO_ANCIENNE_PIECE,
  creerDemande, valider, refuser, payer, joindreRecuPaiement, joindreJustificatif, modifier, annuler, ErreurMetier,
  ETATS, etatDe, libelleEtat, compteDuMode, compteDe, soldeWaveInsuffisant, libelleMouvement, periodeRaccourci, bornesPeriode,
  filtrerOperations, totauxOperations, peutVoirOperations, doublonsRations, FILTRE_DATE_VIDE, plageDuFiltre, filtreActif, filtrerParDateEtMontant, resumeFiltre, niveauAttendu, justificatifsManquants, groupePriorite, classerParPriorite, avecEtat, CONSTANTES,
  alerteAchatMaintenance, nettoyerProformas, proformaRetenue, MESSAGE_SANS_PROFORMA, notificationValidation, CIRCUIT_TRANSPORT_RATION, CIRCUIT_RATION, ajusterCircuitN1Rh,
  formaterNumero, cleCompteur, decalerMois, fusionnerConfig, validerConfig, nettoyerBeneficiaires, validerPersonnel,
  fournisseurManquant, POUR_STOCK, exigePhotoArticles, listeCamions, nettoyerCamions, listeSites, lireSaisieRapide, nettoyerGroupe, peutVoirSolde, soldeBas, montantMouvement, SEUIL_SOLDE_DEFAUT,
} from "./index.js";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-10-26T08:00:00Z"));

const config = JSON.parse(JSON.stringify(CONFIG_DEFAUT));
const NOW = 1_790_000_000_000;
const user = (uid, roles) => ({ uid, nom: `Nom ${uid}`, roles });
const DG = user("dg", ["DG"]);
const RAF = user("raf", ["RAF"]);
const TECH = user("tech", ["TECH"]);
const CAISSE = { ...user("caisse", ["CAISSE"]), payeur: true };
const SUP = user("sup", ["SUP"]);
const AUTRE = user("autre", ["SUP"]);

/** Formulaire valide minimal (ration payée en espèces) */
const form = (o = {}) => ({
  type: "ration", service: "Opération", site: "TONGON", date: "2026-10-05",
  objet: "Ration chauffeurs convoi Tongon", camion: "", lignes: [{ date: "2026-10-05", benef: "Koné Ali", poste: "Chauffeur", engin: "1791LR01", mt: 5000, wave: "0707000000" }],
  // Rations : Wave seulement (10/11/2026) ; les autres natures restent en espèces
  mode: (o.type || "ration") === "ration" ? "Mobile money (Wave)" : "Espèces", benef: "Koné Ali", wave: "", executant: "m1", executantNom: "Caissier",
  demandeurNom: "Nom sup", obs: "", fournisseur: "Maquis du site", chauffeur: "KONE ALI",
  // Proforma (prise en compte seulement pour le service Maintenance)
  proformas: [{ url: "https://firebasestorage.googleapis.com/pf", fournisseur: "RIMCO", montant: 100000, retenue: true }], ...o,
});
const avecTotaux = (v) => ({ ...v, ...calculerTotaux(v.lignes, v.mode, config.fraisPct) });
const PHOTO = { id: "p0", label: "Justificatif", at: 1 };
const nouvelle = (o = {}, photos = [PHOTO]) => creerDemande(form(o), SUP, config, { now: NOW, num: "LS-2610-001", photos });

describe("Montants", () => {
  it("additionne les lignes et applique 1 % de frais en mobile money", () => {
    expect(calculerTotaux([{ mt: 100000 }, { mt: 50000 }], "Mobile money (Wave)", 1)).toEqual({ montant: 150000, frais: 1500, total: 151500 });
  });
  it("pas de frais en espèces ou par virement", () => {
    expect(calculerTotaux([{ mt: 100000 }], "Espèces", 1).frais).toBe(0);
    expect(calculerTotaux([{ mt: 100000 }], "Virement bancaire", 1).frais).toBe(0);
  });
  it("reconnaît Wave, Orange, MTN, Moov comme mobile money", () => {
    ["Wave", "Orange Money", "MTN MoMo", "Moov Money", "mobile"].forEach((m) => expect(estMobileMoney(m)).toBe(true));
    expect(estMobileMoney("Espèces")).toBe(false);
  });
  it("arrondit les frais à l'entier", () => {
    expect(calculerTotaux([{ mt: 12345 }], "Wave", 1).frais).toBe(123);
  });
  it("ligne pièce : montant = arrondi(quantité × prix unitaire)", () => {
    const l = lignePiece({ fam: "Filtration", nom: "Filtre à huile", qte: 3, pu: 12500.4, qual: "Adaptable", ref: "jx0818" });
    expect(l.mt).toBe(37501);
    expect(l.piece.ref).toBe("JX0818");
    expect(l.lib).toContain("3 × Filtre à huile");
  });
  it("affiche les montants « 150 000 F »", () => {
    expect(formatF(150000)).toBe("150 000 F");
  });
});

describe("Circuit de validation", () => {
  it("palier selon le total (≤ 50 000, ≤ 300 000, au-delà)", () => {
    expect(palierPour(50000, config.seuils).nom).toBe("Palier 1");
    expect(palierPour(50001, config.seuils).nom).toBe("Palier 2");
    expect(palierPour(300000, config.seuils).nom).toBe("Palier 2");
    expect(palierPour(300001, config.seuils).nom).toBe("Palier 3");
  });
  it("mode « un » : une seule étape « Validation financière » RAF ou DG", () => {
    expect(etapesDuPalier(config.seuils[0])).toEqual([{ label: "Validation financière", roles: ["RAF", "DG"] }]);
  });
  it("mode « tous » : une étape par rôle, dans l'ordre", () => {
    expect(etapesDuPalier(config.seuils[1]).map((e) => e.label)).toEqual(["Validation RAF", "Validation DG"]);
  });
  it("accord préalable du responsable technique pour la Maintenance", () => {
    const c = circuitPour("Maintenance", 20000, config);
    expect(c.etapes.map((e) => e.label)).toEqual(["Accord Resp. technique (maintenance)", "Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
    expect(c.etapes[0].roles).toEqual(["TECH"]);
  });
  it("pas d'accord préalable pour l'Opération", () => {
    expect(circuitPour("Opération", 20000, config).etapes).toHaveLength(2);
  });
  it("palier sans rôle valide : repli sur la DG", () => {
    expect(etapesDuPalier({ mode: "tous", roles: ["XXX"] })).toEqual([{ label: "Validation", roles: ["DG"] }]);
  });
  it("le circuit est figé dans la demande à la création", () => {
    const d = nouvelle();
    expect(d.circuit.every((e) => e.fait === null)).toBe(true);
    expect(d.palier).toBe("Palier 1");
    expect(d.etape).toBe(0);
    expect(d.statut).toBe("attente");
  });
});

describe("Permissions", () => {
  const d = () => nouvelle();
  it("valider : un des rôles de l'étape, ou la DG partout", () => {
    expect(peutValider(d(), RAF, config)).toBe(true);
    expect(peutValider(d(), DG, config)).toBe(true);
    expect(peutValider(d(), SUP, config)).toBe(false);
    const m = creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 5000 }] }), SUP, config, { now: NOW, num: "x" });
    expect(peutValider(m, TECH, config)).toBe(true);
    expect(peutValider(m, RAF, config)).toBe(false);
    expect(peutValider(m, DG, { ...config, dgPartout: false })).toBe(false);
  });
  it("refuser : en attente, et peut valider ou DG ou RAF", () => {
    const m = creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 5000 }] }), SUP, config, { now: NOW, num: "x" });
    expect(peutRefuser(m, RAF, config)).toBe(true);
    expect(peutRefuser(m, TECH, config)).toBe(true);
    expect(peutRefuser(m, SUP, config)).toBe(false);
  });
  it("payer : validée non payée, seulement la caisse habilitée (point 9)", () => {
    const v = { ...d(), statut: "valide" };
    expect(peutPayer(v, CAISSE)).toBe(true);
    expect(peutPayer(v, { ...CAISSE, payeur: false })).toBe(false);
    expect(peutPayer(v, RAF)).toBe(false);
    expect(peutPayer(v, DG)).toBe(false);
    expect(peutPayer(v, SUP)).toBe(false);
    expect(peutPayer({ ...v, paiement: { at: 1 } }, CAISSE)).toBe(false);
    expect(peutPayer(d(), CAISSE)).toBe(false);
  });
  it("reçu de paiement : validée et payée sans reçu, la caisse et la RAF (23/10/2026)", () => {
    const p = { ...d(), statut: "valide", paiement: { at: 1 } };
    expect(peutJoindreRecuPaiement(p, CAISSE)).toBe(true);
    expect(peutJoindreRecuPaiement(p, RAF)).toBe(true);
    expect(peutJoindreRecuPaiement(p, SUP)).toBe(false);
    // SAF, 23/10/2026 : plusieurs reçus possibles (un par acompte), même si un reçu est déjà joint
    expect(peutJoindreRecuPaiement({ ...p, paiement: { at: 1, photo: PHOTO } }, CAISSE)).toBe(true);
    expect(peutJoindreRecuPaiement({ ...p, paiement: null }, CAISSE)).toBe(false);
  });
  it("pièce justificative : validée et payée, par le demandeur seulement, une seule fois", () => {
    const p = { ...d(), statut: "valide", paiement: { at: 1 } };
    expect(peutJoindreJustificatif(p, SUP)).toBe(true);
    expect(peutJoindreJustificatif(p, DG)).toBe(false);
    expect(peutJoindreJustificatif(p, CAISSE)).toBe(false);
    expect(peutJoindreJustificatif(p, AUTRE)).toBe(false);
    expect(peutJoindreJustificatif({ ...p, justificatif: { at: 1 } }, SUP)).toBe(false);
    expect(peutJoindreJustificatif({ ...d(), statut: "valide" }, SUP)).toBe(false);
  });
  it("modifier : avant la première validation ou après un rejet, par le demandeur seulement", () => {
    expect(peutModifier(d(), SUP)).toBe(true);
    expect(peutModifier(d(), DG)).toBe(false);
    expect(peutModifier(d(), AUTRE)).toBe(false);
    expect(peutModifier({ ...d(), etape: 1 }, SUP)).toBe(false);
    expect(peutModifier({ ...d(), statut: "refuse", etape: 1 }, SUP)).toBe(true);
    expect(peutModifier({ ...d(), statut: "valide" }, DG)).toBe(false);
  });
  it("annuler : le demandeur avant la 1re validation ; RAF et Direction, avec motif, jusqu'au paiement", () => {
    expect(peutAnnuler(d(), SUP)).toBe(true);
    expect(peutAnnuler({ ...d(), etape: 1 }, SUP)).toBe(false);
    expect(peutAnnuler(d(), RAF)).toBe(true);
    expect(peutAnnuler(d(), AUTRE)).toBe(false);
    expect(peutAnnuler(d(), CAISSE)).toBe(false);
    const v = { ...d(), statut: "valide" };
    expect(peutAnnuler(v, DG)).toBe(true);
    expect(peutAnnuler(v, RAF)).toBe(true);
    expect(() => annuler(v, RAF, config, { now: NOW, motif: "" })).toThrow(/motif/);
    expect(annuler(v, RAF, config, { now: NOW, motif: "Doublon de LS-2610-003" }).annulation.motif).toBe("Doublon de LS-2610-003");
    expect(peutAnnuler({ ...v, paiement: { at: 1 } }, DG)).toBe(false);
    expect(peutAnnuler({ ...d(), statut: "annule" }, DG)).toBe(false);
  });
});

describe("Contrôles à la saisie", () => {
  const ctl = (o, ctx = {}) => controlerDemande(avecTotaux(form(o)), { config, photos: [PHOTO], autres: [], aujourdhui: "2026-10-05", ...ctx });
  const ko = (r) => r.checks.filter((c) => c.s === "ko").map((c) => c.m);
  const warn = (r) => r.checks.filter((c) => c.s === "warn").map((c) => c.m);

  it("formulaire valide : rien de bloquant", () => {
    expect(ctl({}).bloquant).toBe(false);
  });
  it("bloquants de base : site, objet, ligne, libellé, bénéficiaire, exécutant, demandeur, date", () => {
    expect(ko(ctl({ site: "" }))).toContain("Choisir le site concerné");
    expect(ctl({ objet: "court" }).bloquant).toBe(true);
    expect(ctl({ lignes: [] }).bloquant).toBe(true);
    expect(ko(ctl({ type: "carburant", lignes: [{ lib: "", mt: 500 }] }))).toContain("Chaque montant doit avoir un libellé");
    expect(ctl({ benef: "Al" }).bloquant).toBe(true);
    expect(ko(ctl({ executant: "" }))).toContain("Désigner l’exécutant du paiement");
    expect(ctl({ demandeurNom: "" }).bloquant).toBe(true);
    expect(ko(ctl({ date: "" }))).toContain("Date manquante");
  });
  it("mobile money : numéro à 10 chiffres, ou 13 chiffres commençant par 225", () => {
    // Rations : numéro sur chaque ligne (comptabilité, 10/11/2026) ; autres demandes : numéro de la demande
    const ration = (wave) => ({ mode: "Mobile money (Wave)", lignes: [{ ...form().lignes[0], wave }] });
    expect(ctl(ration("07 00 00 00 0")).bloquant).toBe(true);
    expect(ctl(ration("07 00 00 00 00")).bloquant).toBe(false);
    expect(ctl(ration("+225 07 00 00 00 00")).bloquant).toBe(false);
    const carburant = (wave) => ({ type: "carburant", lignes: [{ lib: "Gasoil", mt: 5000 }], mode: "Mobile money (Wave)", wave });
    expect(ctl(carburant("07 00 00 00 0")).bloquant).toBe(true);
    expect(ctl(carburant("07 00 00 00 00")).bloquant).toBe(false);
  });
  it("carburant : facture à joindre après le paiement (plus bloquant, formation du 19/10/2026) ; palier 3 : photo obligatoire", () => {
    expect(ctl({ type: "carburant", lignes: [{ lib: "Gasoil", mt: 5000 }] }, { photos: [] }).bloquant).toBe(false);
    expect(warn(ctl({ type: "carburant", lignes: [{ lib: "Gasoil", mt: 5000 }] }, { photos: [] }))).toContain("Facture ou reçu à joindre après le paiement (pièce justificative)");
    expect(ctl({ type: "carburant", lignes: [{ lib: "Gasoil", mt: 5000 }] }, { photos: [{ label: "Justificatif" }] }).bloquant).toBe(false);
    expect(ctl({ type: "carburant", lignes: [{ lib: "Gros achat", mt: 400000 }] }, { photos: [] }).bloquant).toBe(true);
    expect(ctl({ type: "carburant", lignes: [{ lib: "Gros achat", mt: 400000 }] }, { photos: [{ label: "Justificatif" }] }).bloquant).toBe(false);
  });
  it("avertissements : date future, pas de photo, immatriculation, ration > 10 000 F", () => {
    expect(warn(ctl({ date: "2026-12-01" }))).toContain("Date dans le futur : vérifiez");
    expect(warn(ctl({ type: "route" }, { photos: [] }))).toContain("Aucune photo jointe — recommandé pour la caisse");
    expect(warn(ctl({ type: "carburant" }))).toContain("Immatriculation du camion recommandée pour ce type de dépense");
    expect(warn(ctl({ lignes: [{ date: "2026-10-05", benef: "Koné Ali", poste: "Chauffeur", engin: "1791LR01", mt: 15000, wave: "0707000000" }] })).some((m) => m.startsWith("Ration supérieure"))).toBe(true);
  });
  it("doublon possible : même bénéficiaire et total à ±3 jours (hors annulées / refusées)", () => {
    const autre = { num: "LS-2610-009", benef: "KONÉ ali", total: 5050, date: "2026-10-03", statut: "valide" };
    expect(warn(ctl({}, { autres: [autre] })).some((m) => m.startsWith("Doublon possible : LS-2610-009"))).toBe(true);
    expect(warn(ctl({}, { autres: [{ ...autre, statut: "annule" }] })).some((m) => m.startsWith("Doublon"))).toBe(false);
    expect(warn(ctl({}, { autres: [{ ...autre, date: "2026-09-20" }] })).some((m) => m.startsWith("Doublon"))).toBe(false);
  });

  describe("pièces", () => {
    const piece = (p) => lignePiece({ fam: "Filtration", nom: "Filtre à huile", qte: 2, pu: 8000, qual: "Adaptable", pos: "Sans objet", ref: "JX0818", engin: "1791LR01", ...p });
    const pf = (o = {}, ctx = {}) => ctl({
      type: "pieces", service: "Maintenance", camion: "1791LR01", modele: "HOWO 371",
      fournisseur: "RIMCO", cause: "Usure normale", devis: "2", lignes: [piece()], ...o,
    }, { photos: [{ label: "Justificatif" }], ...ctx });
    it("une demande de pièces complète passe", () => {
      expect(pf().bloquant).toBe(false);
    });
    it("camion, modèle, fournisseur et cause obligatoires", () => {
      expect(pf({ lignes: [piece({ engin: "" })] }).bloquant).toBe(true);
      expect(pf({ modele: "" }).bloquant).toBe(true);
      expect(pf({ fournisseur: "" }).bloquant).toBe(true);
      expect(pf({ cause: "" }).bloquant).toBe(true);
    });
    it("famille, pièce exacte, quantité et prix unitaire obligatoires", () => {
      expect(pf({ lignes: [piece({ nom: "" })] }).bloquant).toBe(true);
      expect(pf({ lignes: [piece({ pu: 0 })] }).bloquant).toBe(true);
    });
    it("exigences par famille : précision, position, référence ou photo de l'ancienne pièce", () => {
      expect(exigencesFamille("Lubrifiants et fluides").req).toBe(true);
      expect(pf({ lignes: [piece({ fam: "Lubrifiants et fluides", nom: "Huile moteur", ref: "" })] }).bloquant).toBe(true);
      expect(pf({ lignes: [piece({ fam: "Freinage", nom: "Tambour", pos: "Sans objet" })] }).bloquant).toBe(true);
      expect(pf({ lignes: [piece({ ref: "" })] }).bloquant).toBe(true);
      const avecPhoto = pf({ lignes: [piece({ ref: "" })] }, { photos: [{ label: PHOTO_ANCIENNE_PIECE }] });
      expect(avecPhoto.bloquant).toBe(false);
      expect(warn(avecPhoto).some((m) => m.includes("identification par la photo seulement"))).toBe(true);
    });
    it("avertit : occasion, même pièce déjà demandée, prix +25 %, devis unique hors palier 1", () => {
      expect(warn(pf({ lignes: [piece({ qual: "Occasion" })] })).some((m) => m.includes("pièce d’occasion"))).toBe(true);
      const prec = { num: "LS-2609-004", date: "2026-09-10", camion: "1791LR01", statut: "valide", createdAt: 1,
        lignes: [piece({ pu: 6000 })] };
      const w = warn(pf({}, { autres: [prec] }));
      expect(w.some((m) => m.includes("déjà demandée pour 1791LR01 — LS-2609-004"))).toBe(true);
      expect(w.some((m) => m.includes("prix unitaire +33 %"))).toBe(true);
      expect(warn(pf({ devis: "1", lignes: [piece({ qte: 10, pu: 8000 })] })).some((m) => m.startsWith("Un seul devis"))).toBe(true);
    });
  });
});

describe("Transitions", () => {
  const maint = () => creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 100000 }] }),
    SUP, config, { now: NOW, num: "LS-2610-002" });

  it("création : recalcule les totaux côté serveur et refuse un formulaire incomplet", () => {
    const d = creerDemande({ ...form({ mode: "Wave", lignes: [{ ...form().lignes[0], wave: "0700000000" }] }), montant: 1, total: 1 }, SUP, config, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.total).toBe(5050);
    expect(d.histo[0].action).toBe("Demande créée");
    expect(() => creerDemande(form({ site: "" }), SUP, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow(ErreurMetier);
  });
  it("validation étape par étape, puis statut « validée » à la dernière", () => {
    let d = maint(); // accord TECH, puis RAF, puis DG
    expect(d.circuit).toHaveLength(3);
    expect(() => valider(d, RAF, config, { now: NOW })).toThrow(/valider/);
    d = valider(d, TECH, config, { now: NOW, note: "ok" });
    expect(d.etape).toBe(1);
    expect(d.circuit[0].fait.by.uid).toBe("tech");
    d = valider(d, RAF, config, { now: NOW });
    d = valider(d, DG, config, { now: NOW });
    expect(d.statut).toBe("valide");
    expect(d.histo.at(-1).action).toBe("Demande validée — à payer");
  });
  it("refus : motif de 4 caractères minimum", () => {
    expect(() => refuser(maint(), RAF, config, { now: NOW, motif: "non" })).toThrow(/motif/);
    const r = refuser(maint(), RAF, config, { now: NOW, motif: "Devis manquant" });
    expect(r.statut).toBe("refuse");
    expect(r.refus.motif).toBe("Devis manquant");
  });
  it("paiement, puis reçu de paiement (caisse) et pièce justificative (demandeur), photos obligatoires", () => {
    let d = { ...nouvelle(), statut: "valide" };
    expect(() => joindreRecuPaiement(d, CAISSE, config, { now: NOW, photo: { id: "p" } })).toThrow();
    d = payer(d, CAISSE, config, { now: NOW, mode: "Mobile money (Wave)", ref: "C-12" });
    expect(d.paiement.ref).toBe("C-12");
    expect(() => joindreRecuPaiement(d, CAISSE, config, { now: NOW, photo: null })).toThrow(/photo/);
    expect(() => joindreJustificatif(d, CAISSE, config, { now: NOW, nature: "facture", photo: { id: "f" } })).toThrow(/justificative/);
    d = joindreRecuPaiement(d, CAISSE, config, { now: NOW, photo: { id: "r" } });
    expect(d.recuPaiement.photo.id).toBe("r");
    d = joindreJustificatif(d, SUP, config, { now: NOW, nature: "facture", photo: { id: "f" }, note: "Facture 0245" });
    expect(d.justificatif.photo.id).toBe("f");
    expect(d.histo.at(-1).action).toBe("Pièce justificative jointe : Facture");
  });
  it("modification : retour en attente à l'étape 0, circuit recalculé, paiement et reçu effacés, photos ajoutées", () => {
    const r = refuser(maint(), RAF, config, { now: NOW, motif: "Montant trop élevé" });
    const m = modifier({ ...r, photos: [{ id: "a" }] }, form({ lignes: [{ date: "2026-10-05", benef: "Koné Ali", poste: "Chauffeur", engin: "1791LR01", mt: 3000, wave: "0707000000" }] }), SUP, config,
      { now: NOW + 1, nouvellesPhotos: [{ id: "b" }] });
    expect(m.statut).toBe("attente");
    expect(m.etape).toBe(0);
    expect(m.circuit).toHaveLength(2);
    expect(m.photos.map((p) => p.id)).toEqual(["a", "b"]);
    expect(m.paiement).toBeNull();
    expect(m.histo.at(-1).action).toBe("Modifiée et renvoyée en validation");
    expect(m.num).toBe(r.num);
  });
  it("annulation : motif facultatif, refusée si non autorisé", () => {
    expect(annuler(nouvelle(), SUP, config, { now: NOW }).statut).toBe("annule");
    expect(() => annuler(nouvelle(), AUTRE, config, { now: NOW })).toThrow();
  });
  it("l'historique ne fait que s'allonger", () => {
    const d = maint();
    const v = valider(d, TECH, config, { now: NOW });
    expect(v.histo.slice(0, d.histo.length)).toEqual(d.histo);
    expect(v.histo.length).toBe(d.histo.length + 1);
  });
});

describe("Numérotation", () => {
  it("LS-AAMM-NNN sur 3 chiffres, mois de la dépense", () => {
    expect(formaterNumero("LS", "2026-10", 14)).toBe("LS-2610-014");
    expect(formaterNumero("PN", "2026-03", 3)).toBe("PN-2603-003");
    expect(cleCompteur("LS", "2026-10")).toBe("LS-2610");
  });
  it("décalage de mois", () => {
    expect(decalerMois("2026-01", -1)).toBe("2025-12");
    expect(decalerMois("2026-12", 1)).toBe("2027-01");
  });
});

describe("configuration", () => {
  it("complète une configuration partielle avec les valeurs par défaut", () => {
    const c = fusionnerConfig({ fraisPct: 2, sites: [] });
    expect(c.fraisPct).toBe(2);
    expect(c.sites).toEqual(CONFIG_DEFAUT.sites);
    expect(c.depot).toBe(CONFIG_DEFAUT.depot);
  });
  it("accepte la configuration par défaut", () => {
    expect(validerConfig(CONFIG_DEFAUT).erreurs).toEqual([]);
  });
  it("refuse un dernier palier plafonné et des plafonds non croissants", () => {
    const seuils = [
      { nom: "P1", max: 50000, mode: "un", roles: ["RAF"] },
      { nom: "P2", max: 40000, mode: "tous", roles: ["DG"] },
      { nom: "P3", max: 900000, mode: "tous", roles: ["DG"] },
    ];
    const { erreurs } = validerConfig({ ...CONFIG_DEFAUT, seuils });
    expect(erreurs.some((e) => e.includes("sans plafond"))).toBe(true);
    expect(erreurs.some((e) => e.includes("dépasser"))).toBe(true);
  });
  it("refuse des frais hors limites et un palier sans validateur", () => {
    const seuils = [{ nom: "P1", max: null, mode: "un", roles: ["XX"] }];
    const { erreurs } = validerConfig({ ...CONFIG_DEFAUT, fraisPct: 50, seuils });
    expect(erreurs).toContain("Frais de transfert : entre 0 et 10 %.");
    expect(erreurs.some((e) => e.includes("au moins un rôle"))).toBe(true);
  });
});

describe("bénéficiaires des rations", () => {
  it("nettoie la liste : espaces, doublons, vides", () => {
    expect(nettoyerBeneficiaires([" Koné  Ali ", "KONÉ ALI", "", "Traoré"], "ration")).toEqual(["Koné Ali", "Traoré"]);
  });
  it("ne garde rien pour un autre type que la ration", () => {
    expect(nettoyerBeneficiaires(["Koné"], "carburant")).toEqual([]);
    expect(nettoyerBeneficiaires("Koné", "ration")).toEqual([]);
  });
  it("avertit (sans bloquer) quand aucun bénéficiaire n'est choisi pour une ration", () => {
    const base = { type: "ration", service: "Opération", site: "TONGON", date: "2026-10-05", objet: "Ration convoi Tongon",
      lignes: [{ date: "2026-10-05", benef: "Koné Ali", poste: "Chauffeur", engin: "1791LR01", mt: 5000, wave: "0707000000" }], montant: 5000, frais: 0, total: 5000, mode: "Mobile money (Wave)", benef: "Koné Ali", fournisseur: "Maquis",
      executant: "c1", executantNom: "Caisse", demandeurNom: "Sup" };
    const sans = controlerDemande(base, { config, photos: [{ label: "x" }], aujourdhui: "2026-10-06" });
    expect(sans.checks).toContainEqual({ s: "warn", m: "Préciser qui bénéficie des rations" });
    const avec = controlerDemande({ ...base, beneficiaires: ["A", "B"] }, { config, photos: [{ label: "x" }], aujourdhui: "2026-10-06" });
    expect(avec.checks).toContainEqual({ s: "ok", m: "2 bénéficiaire(s) des rations" });
  });
  it("enregistre les bénéficiaires à la création d'une demande de ration", () => {
    const v = { type: "ration", service: "Opération", site: "TONGON", date: "2026-10-05", objet: "Ration convoi Tongon",
      lignes: [{ date: "2026-10-05", benef: "Koné Ali", poste: "Chauffeur", engin: "1791LR01", mt: 5000, wave: "0707000000" }, { date: "2026-10-05", benef: "Traoré Moussa", poste: "Chauffeur", engin: "1745KE01", mt: 5000, wave: "0707000000" }],
      mode: "Mobile money (Wave)", benef: "Koné Ali", fournisseur: "Maquis", executant: "c1", executantNom: "Caisse", demandeurNom: "Sup" };
    const d = creerDemande(v, SUP, config, { now: NOW, num: "LS-2610-001", photos: [PHOTO] });
    expect(d.beneficiaires).toEqual(["Koné Ali", "Traoré Moussa"]); // chauffeurs des lignes
    expect(d.camions).toEqual(["1791LR01", "1745KE01"]);
  });
});

describe("liste du personnel", () => {
  it("met les noms en majuscules, retire vides et espaces", () => {
    const { personnel, erreurs } = validerPersonnel([{ nom: " koné  ali ", poste: "Chauffeur", categorie: "conduite" }, { nom: "" }]);
    expect(erreurs).toEqual([]);
    expect(personnel).toEqual([{ nom: "KONÉ ALI", poste: "Chauffeur", categorie: "CONDUITE", site: "" }]);
  });
  it("signale les doublons et une liste vide", () => {
    expect(validerPersonnel([{ nom: "KONE ALI" }, { nom: "kone ali" }]).erreurs).toEqual(["Nom en double : KONE ALI."]);
    expect(validerPersonnel([]).erreurs).toContain("La liste du personnel est vide.");
  });
  it("la liste de départ est valide", async () => {
    const { default: initiale } = await import("../personnel-initial.json", { with: { type: "json" } });
    const { personnel, erreurs } = validerPersonnel(initiale.personnel);
    expect(erreurs).toEqual([]);
    expect(personnel.length).toBe(170);
  });
});

describe("sites (liste commune)", () => {
  it("ramène les anciennes écritures vers le site actuel", () => {
    expect(siteActuel("Kasseré")).toBe("Tengréla");
    expect(siteActuel("Mine Tengrela")).toBe("Tengréla");
    expect(siteActuel("CML (Mine Lauzoua)")).toBe("CML (Mine Lauzoua)"); // site CML retiré (21/10/2026) : gardé tel quel
    expect(siteActuel("Bouaké")).toBe("Hors site");
    expect(siteActuel("TONGON")).toBe("Tongon");
    expect(siteActuel("PFO SOUBRÉ")).toBe("PFO Soubré");
    expect(siteActuel("FONONDARA / BOUNDIALI")).toBe("Fonondara/Boundiali");
  });
  it("laisse inchangé un site inconnu (historique)", () => {
    expect(siteActuel("Site inconnu")).toBe("Site inconnu");
  });
  it("PFO Odienné, ORYX Gaz et Bouaké vont vers Hors site", () => {
    expect(siteActuel("PFO Odienné")).toBe("Hors site");
    expect(siteActuel("ORYX Gaz")).toBe("Hors site");
    expect(siteActuel("PFO ODIENNÉ")).toBe("Hors site");
    expect(siteActuel(null)).toBe(null);
  });
  it("la Caisse utilise toujours la liste commune", () => {
    expect(SITES.length).toBe(21); // CML retiré le 21/10/2026
    expect(fusionnerConfig({ sites: ["ANCIEN SITE"] }).sites).toEqual(SITES);
    expect(validerConfig({ ...CONFIG_DEFAUT, sites: [] }).config.sites).toEqual(SITES);
  });
});

describe("fournisseur obligatoire", () => {
  it("bloque l'envoi de toute demande sans fournisseur", () => {
    const sans = controlerDemande(avecTotaux(form({ fournisseur: "" })), { config, photos: [{ label: "x" }], aujourdhui: "2026-10-06" });
    expect(sans.bloquant).toBe(true);
    expect(sans.checks).toContainEqual({ s: "ko", m: "Indiquer le fournisseur / prestataire (obligatoire)" });
    expect(() => nouvelle({ fournisseur: " " })).toThrow(ErreurMetier);
  });
  it("accepte une demande avec fournisseur, quel que soit le type", () => {
    const ctl = controlerDemande(avecTotaux(form()), { config, photos: [{ label: "x" }], aujourdhui: "2026-10-06" });
    expect(ctl.checks).toContainEqual({ s: "ok", m: "Fournisseur : Maquis du site" });
  });
  it("refuse la validation d'une demande envoyée sans fournisseur (avant la règle)", () => {
    const ancienne = { ...nouvelle(), fournisseur: "" };
    expect(fournisseurManquant(ancienne)).toBe(true);
    expect(() => valider(ancienne, DG, config, { now: NOW })).toThrow("Fournisseur manquant");
  });
});

describe("solde de la caisse", () => {
  it("visible par la RAF, la Direction, la caisse (y compris en consultation) et le support", () => {
    expect(peutVoirSolde(RAF)).toBe(true);
    expect(peutVoirSolde(DG)).toBe(true);
    expect(peutVoirSolde({ ...SUP, support: true })).toBe(true);
    expect(peutVoirSolde({ ...CAISSE, payeur: false })).toBe(true);
    expect(peutVoirSolde(user("n1", ["N1"]))).toBe(false);
    expect(peutVoirSolde(TECH)).toBe(false);
    expect(peutVoirSolde(SUP)).toBe(false);
  });
  it("alerte sous le seuil (1 500 000 F par défaut)", () => {
    expect(SEUIL_SOLDE_DEFAUT).toBe(1500000);
    expect(soldeBas(1499999)).toBe(true);
    expect(soldeBas(1500000)).toBe(false);
    expect(soldeBas(900000, 500000)).toBe(false);
    expect(soldeBas(undefined)).toBe(false);
  });
  it("montant d'un mouvement : entier positif", () => {
    expect(montantMouvement("1 500 000")).toBe(1500000);
    expect(montantMouvement(0)).toBe(null);
    expect(montantMouvement(-5)).toBe(null);
    expect(montantMouvement("abc")).toBe(null);
  });
  it("seuil d'alerte dans la configuration", () => {
    expect(fusionnerConfig({}).seuilSolde).toBe(1500000);
    expect(validerConfig({ ...CONFIG_DEFAUT, seuilSolde: 2000000 }).config.seuilSolde).toBe(2000000);
    expect(validerConfig({ ...CONFIG_DEFAUT, seuilSolde: -1 }).erreurs.length).toBe(1);
  });
});

describe("rations sans camion", () => {
  it("« Pas de camion » et « Malade » acceptés pour une ration", () => {
    for (const camion of ["PAS DE CAMION", "MALADE"]) {
      expect(controlerDemande(avecTotaux(form({ lignes: [{ date: "2026-10-05", benef: "Koné Ali", poste: "Chauffeur", engin: camion, mt: 5000, wave: "0707000000" }] })),
        { config, photos: [{ label: "x" }], aujourdhui: "2026-10-06" }).bloquant).toBe(false);
    }
  });
  it("refusés pour une demande de pièces (immatriculation obligatoire)", () => {
    const v = avecTotaux(form({ type: "pieces", service: "Maintenance", camion: "MALADE", modele: "HOWO", cause: "Usure normale",
      lignes: [{ lib: "x", mt: 10000, piece: { fam: "Moteur", nom: "Joint", qte: 1, pu: 10000, ref: "R1" } }] }));
    const ctl = controlerDemande(v, { config, photos: [{ label: "x" }], aujourdhui: "2026-10-06" });
    expect(ctl.checks).toContainEqual({ s: "ko", m: "Immatriculation du camion ou de l’engin obligatoire pour une pièce (ou « Pour le stock du site »)" });
  });
});

describe("chèque, achat pour le stock, sites ajoutés", () => {
  it("le mode Chèque est toujours proposé", () => {
    expect(fusionnerConfig({ modes: ["Espèces"] }).modes).toEqual(["Espèces", "Chèque"]);
    expect(fusionnerConfig({ modes: ["Chèque", "Espèces"] }).modes).toEqual(["Chèque", "Espèces"]);
  });
  it("pièces pour le stock du site : camion et modèle facultatifs", () => {
    const v = avecTotaux(form({ type: "pieces", service: "Maintenance", camion: POUR_STOCK, modele: "", cause: "Entretien préventif",
      lignes: [{ lib: "x", mt: 10000, piece: { fam: "Lubrifiants et fluides", nom: "Huile moteur", spec: "15W-40 20 L", qte: 1, pu: 10000, engin: POUR_STOCK } }] }));
    const ctl = controlerDemande(v, { config, photos: [{ label: "x" }], aujourdhui: "2026-10-06" });
    expect(ctl.checks).toContainEqual({ s: "ok", m: "Achat pour le stock du site : TONGON" });
    expect(ctl.checks.some((c) => c.m.startsWith("Indiquer la marque et le modèle"))).toBe(false);
    expect(ctl.checks.some((c) => c.m.startsWith("Immatriculation"))).toBe(false);
  });
  it("sites ajoutés : sans doublon avec la liste de base", () => {
    expect(tousLesSites(["Bouna", "tongon", "Bouna"])).toEqual([...SITES, "Bouna"]);
    expect(verifierNouveauSite("  Bouna ", []).nom).toBe("Bouna");
    expect(verifierNouveauSite("TONGON", []).erreur).toMatch(/existe déjà/);
    expect(verifierNouveauSite("Kasseré", []).erreur).toMatch(/existe déjà/);
    expect(verifierNouveauSite("Bouna", ["Bouna"]).erreur).toMatch(/existe déjà/);
    expect(verifierNouveauSite("x").erreur).toMatch(/2 à 40/);
  });
});

describe("photos obligatoires (rations, articles achetés)", () => {
  it("une ration sans justificatif est bloquée, même si la configuration enregistrée dit le contraire", () => {
    const cfg = fusionnerConfig({ types: CONFIG_DEFAUT.types.map((t) => ({ ...t, photo: false })) });
    const sans = controlerDemande(avecTotaux(form()), { config: cfg, photos: [], aujourdhui: "2026-10-06" });
    expect(sans.bloquant).toBe(true);
    expect(validerConfig({ ...CONFIG_DEFAUT, types: cfg.types.map((t) => ({ ...t, photo: false })) }).config.types.find((t) => t.k === "ration").photo).toBe(true);
  });
  it("pièces : la pièce justificative exige aussi la photo des articles achetés", () => {
    let d = { ...nouvelle(), type: "pieces", statut: "valide", paiement: { at: NOW } };
    expect(exigePhotoArticles(d)).toBe(true);
    expect(() => joindreJustificatif(d, SUP, config, { now: NOW, nature: "facture", photo: PHOTO })).toThrow("photo des articles");
    d = joindreJustificatif(d, SUP, config, { now: NOW, nature: "facture", photo: PHOTO, photoArticles: { ...PHOTO, label: "Articles achetés" } });
    expect(d.justificatif.photoArticles.label).toBe("Articles achetés");
  });
  it("ration : la pièce justificative seule suffit", () => {
    const d = { ...nouvelle(), statut: "valide", paiement: { at: NOW } };
    expect(exigePhotoArticles(d)).toBe(false);
    expect(joindreJustificatif(d, SUP, config, { now: NOW, nature: "facture", photo: PHOTO }).justificatif.photo).toEqual(PHOTO);
  });
});

describe("salaire : circuit RAF → DG (Mme Koné ne valide plus)", () => {
  const TILO = { uid: "tilo", nom: "KONE TILOKENI", roles: ["CAISSE"] };
  const salaire = () => nouvelle({ type: "salaire", service: "Administration", lignes: [{ lib: "Salaire octobre", mt: 250000 }] });
  it("deux étapes dans l'ordre, quel que soit le montant ; la DG ne peut pas sauter l'ordre", () => {
    const d = salaire();
    expect(d.circuit.map((e) => e.label)).toEqual(["Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
    expect(peutValider(d, DG, config)).toBe(false);
    expect(peutValider(d, TILO, config)).toBe(false);
    let x = valider(d, RAF, config, { now: NOW });
    x = valider(x, DG, config, { now: NOW });
    expect(x.statut).toBe("valide");
  });
  it("une ancienne demande en attente de Mme Koné est validée par la RAF qui la supplée", () => {
    const e = { label: "Validation Caisse (KONE TILOKENI)", roles: ["CAISSE"], nom: "KONE TILOKENI", strict: true, fait: null };
    const d = { ...salaire(), circuit: [e, ...salaire().circuit], etape: 0 };
    expect(peutValider(d, TILO, config)).toBe(false);
    expect(peutValider(d, RAF, config)).toBe(true);
    expect(groupePriorite(d, RAF)).toBe(1);
  });
  it("le circuit du salaire est imposé même si la configuration enregistrée l'a perdu", () => {
    const cfg = fusionnerConfig({ types: CONFIG_DEFAUT.types.filter((t) => !["salaire", "sante"].includes(t.k)) });
    expect(cfg.types.find((t) => t.k === "salaire").circuit).toHaveLength(2);
    expect(cfg.types.some((t) => t.k === "sante")).toBe(true);
    expect(cfg.types[cfg.types.length - 1].k).toBe("autre");
  });
});

describe("la RAF habilitée valide et paie (elle supplée la caisse)", () => {
  const AXELLE = { ...RAF, payeur: true };
  it("payer et joindre le reçu de paiement, avec l'habilitation seulement", () => {
    const v = { ...nouvelle(), statut: "valide" };
    expect(peutPayer(v, AXELLE)).toBe(true);
    expect(peutPayer(v, RAF)).toBe(false);
    const p = payer(v, AXELLE, config, { now: NOW, mode: "Wave" });
    expect(peutJoindreRecuPaiement(p, AXELLE)).toBe(true);
    expect(groupePriorite(v, AXELLE)).toBe(1);
  });
  it("exécutant du paiement proposé ; un compte Caisse non habilité ne l'est pas", () => {
    const l = [{ uid: "ax", roleCaisse: "RAF", payeur: true }, { uid: "k", roleCaisse: "CAISSE", payeur: false }];
    expect(executantsPossibles(l).map((x) => x.uid)).toEqual(["ax"]);
  });
});

describe("paiement groupé (plusieurs personnes et numéros)", () => {
  const groupe = [{ nom: "KOUAME YAO", wave: "0700000001", montant: 5000 }, { nom: "TRAORE MOUSSA", wave: "0700000002", montant: 3000 }];
  it("génère une ligne par personne et le bénéficiaire", () => {
    const d = nouvelle({ type: "heures_sup", service: "Administration", groupe, lignes: [{ lib: "ignorée", mt: 1 }], benef: "" });
    expect(d.lignes).toEqual([{ lib: "Heures supplémentaires — KOUAME YAO", mt: 5000 }, { lib: "Heures supplémentaires — TRAORE MOUSSA", mt: 3000 }]);
    expect(d.total).toBe(8000);
    expect(d.benef).toBe("Paiement groupé — 2 personne(s)");
    expect(d.groupe).toHaveLength(2);
  });
  it("mobile money : chaque personne doit avoir un numéro valide", () => {
    const v = { ...form({ type: "heures_sup", service: "Administration", mode: "Mobile money (Wave)" }), groupe: [{ ...groupe[0], wave: "07" }] };
    expect(() => creerDemande(v, SUP, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow("numéro Wave");
  });
  it("ignoré pour un type qui ne se paie pas en groupe", () => {
    expect(nouvelle({ groupe }).groupe).toEqual([]);
  });
  it("saisie rapide : copier-coller de plusieurs numéros", () => {
    expect(lireSaisieRapide("KONE ALI;0700000001;5000\n0700000002\nBAMBA ISSA\t0700000003\t2500")).toEqual([
      { nom: "KONE ALI", wave: "0700000001", montant: "5000" },
      { nom: "", wave: "0700000002", montant: "" },
      { nom: "BAMBA ISSA", wave: "0700000003", montant: "2500" },
    ]);
    expect(nettoyerGroupe([{ nom: " a  b ", wave: "07 00", montant: "1 500" }, {}])).toEqual([{ nom: "a b", wave: "0700", montant: 1500 }]);
  });
});

describe("transport du personnel : une ligne par trajet (SAF, 13/10/2026)", () => {
  const T = (o = {}) => ({ lib: "Transport Tongon → Abidjan pour repos", nom: "KOUASSI JEAN", wave: "07 07 12 34 56", montant: 15000, ...o });
  const v = (groupe, mode = "Espèces") => ({ ...form({ type: "transport", mode }), groupe });
  it("libellé, chauffeur, numéro Wave et montant sur chaque ligne", () => {
    const d = creerDemande(v([T(), T({ lib: "Transport Abidjan → Tongon retour de repos", nom: "YAO PAUL", wave: "0505987654" })]), SUP, config, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.lignes.map((l) => l.lib)).toEqual(["Transport Tongon → Abidjan pour repos — KOUASSI JEAN", "Transport Abidjan → Tongon retour de repos — YAO PAUL"]);
    expect(d.groupe[0]).toEqual({ lib: "Transport Tongon → Abidjan pour repos", nom: "KOUASSI JEAN", wave: "0707123456", montant: 15000 });
    expect(d.total).toBe(30000);
  });
  it("chaque champ manquant bloque, numéro Wave exigé même hors mobile money", () => {
    expect(() => creerDemande(v([T({ lib: "" })]), SUP, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow("libellé du trajet");
    expect(() => creerDemande(v([T({ nom: "" })]), SUP, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow("chauffeur manquant");
    expect(() => creerDemande(v([T({ wave: "07 07 12" })]), SUP, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow("numéro Wave");
    expect(() => creerDemande(v([T({ montant: 0 })]), SUP, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow(/montant/);
    expect(() => creerDemande(v([]), SUP, config, { now: NOW, num: "n", photos: [PHOTO] })).toThrow();
  });
});

describe("plusieurs camions par demande", () => {
  it("liste nettoyée : majuscules, sans doublon ; un cas particulier reste seul", () => {
    expect(nettoyerCamions([" 443wwci01 ", "443WWCI01", "1745KE01"])).toEqual(["443WWCI01", "1745KE01"]);
    expect(nettoyerCamions(["443WWCI01", "MALADE"])).toEqual(["MALADE"]);
    expect(listeCamions({ camion: "A, B" })).toEqual(["A", "B"]);
  });
  it("enregistre la liste et le texte « A, B »", () => {
    const d = nouvelle({ lignes: [{ date: "2026-10-05", benef: "Koné Ali", poste: "Chauffeur", engin: "443WWCI01", mt: 5000, wave: "0707000000" }, { date: "2026-10-05", benef: "Yao Paul", poste: "Chauffeur", engin: "1745ke01", mt: 5000, wave: "0707000000" }] });
    expect(d.camions).toEqual(["443WWCI01", "1745KE01"]);
    expect(d.camion).toBe("443WWCI01, 1745KE01");
  });
  it("pièce déjà demandée pour l'un des camions : avertissement", () => {
    const piece = { fam: "Moteur", nom: "Joint", qte: 1, pu: 10000, ref: "R1" };
    const autre = { num: "LS-2610-002", date: "2026-10-01", statut: "valide", camions: ["1745KE01"], lignes: [{ lib: "x", mt: 10000, piece }] };
    const v = avecTotaux(form({ type: "pieces", service: "Maintenance", modele: "HOWO", cause: "Usure normale",
      lignes: [{ lib: "x", mt: 10000, piece: { ...piece, engin: "443WWCI01" } }, { lib: "x", mt: 10000, piece: { ...piece, engin: "1745KE01" } }] }));
    const ctl = controlerDemande(v, { config, photos: [PHOTO], autres: [autre], aujourdhui: "2026-10-06" });
    expect(ctl.checks.some((c) => c.s === "warn" && c.m.includes("déjà demandée pour 1745KE01"))).toBe(true);
    expect(ctl.checks).toContainEqual({ s: "ok", m: "Camion(s) / engin(s) : 443WWCI01, 1745KE01" });
  });
});

describe("plusieurs sites par demande", () => {
  it("enregistre la liste et le texte « A, B »", () => {
    const d = nouvelle({ sites: ["Tongon", "Tengréla", "tongon"] });
    expect(d.sites).toEqual(["Tongon", "Tengréla"]);
    expect(d.site).toBe("Tongon, Tengréla");
  });
  it("anciennes demandes : un seul site en texte", () => {
    expect(listeSites({ site: "TONGON" })).toEqual(["TONGON"]);
  });
  it("aucun site : envoi bloqué", () => {
    expect(controlerDemande(avecTotaux(form({ site: "", sites: [] })), { config, photos: [PHOTO], aujourdhui: "2026-10-06" }).bloquant).toBe(true);
  });
});

describe("statuts, couleurs et justificatifs (cahier SAF, points 1, 2, 13)", () => {
  const maint = () => creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 100000 }] }),
    SUP, config, { now: NOW, num: "LS-2610-002" });
  it("en attente : jaune, avec le niveau attendu", () => {
    let d = maint();
    expect(d.etat).toBe("attente");
    expect(libelleEtat(d)).toBe("En attente de validation – Resp. technique");
    d = valider(d, TECH, config, { now: NOW });
    expect(niveauAttendu(d)).toBe("RAF");
    d = valider(d, RAF, config, { now: NOW });
    expect(libelleEtat(d)).toBe("En attente de validation – SOULAMA");
    expect(niveauAttendu(nouvelle())).toBe("RAF");
  });
  it("validée → à payer → payée, justificatif en attente → justifiée", () => {
    let d = { ...nouvelle(), statut: "valide" };
    expect(etatDe(d)).toBe("a_payer");
    expect(libelleEtat(d)).toBe("Validée – à payer");
    d = payer(d, CAISSE, config, { now: NOW, mode: "Mobile money (Wave)" });
    expect(etatDe(d)).toBe("paye_attente");
    expect(justificatifsManquants(d)).toEqual(["reçu de paiement", "pièce justificative"]);
    d = joindreRecuPaiement(d, CAISSE, config, { now: NOW, photo: PHOTO });
    expect(justificatifsManquants(d)).toEqual(["pièce justificative"]);
    d = joindreJustificatif(d, SUP, config, { now: NOW, nature: "facture", photo: PHOTO });
    expect(etatDe(d)).toBe("justifiee");
    expect(libelleEtat(d)).toBe("Payée – justifiée");
    expect(avecEtat(d).etat).toBe("justifiee");
  });
  it("la preuve jointe au paiement compte comme reçu ; l'ancien reçu unique compte pour les deux", () => {
    const p = payer({ ...nouvelle(), statut: "valide" }, CAISSE, config, { now: NOW, mode: "Wave", photo: PHOTO });
    expect(justificatifsManquants(p)).toEqual(["pièce justificative"]);
    expect(etatDe({ ...nouvelle(), statut: "valide", paiement: { at: 1 }, recu: { photo: PHOTO } })).toBe("justifiee");
  });
  it("rejetée et annulée : grises", () => {
    expect(libelleEtat(refuser(maint(), RAF, config, { now: NOW, motif: "Devis manquant" }))).toBe("Rejetée");
    expect(etatDe(annuler(nouvelle(), SUP, config, { now: NOW }))).toBe("annule");
    const couleurs = Object.entries(ETATS).filter(([k]) => k !== "annule").map(([, e]) => e.couleur);
    expect(couleurs).not.toContain(ETATS.annule.couleur);
  });
  it("une modification efface paiement et justificatifs", () => {
    const r = refuser(maint(), RAF, config, { now: NOW, motif: "Montant trop élevé" });
    const m = modifier({ ...r, photos: [PHOTO], justificatif: { at: 1 } }, form(), SUP, config, { now: NOW });
    expect(m.justificatif).toBeNull();
    expect(m.recuPaiement).toBeNull();
  });
});

describe("classement par priorité de validation (point 15)", () => {
  const maint = (o = {}) => ({ ...creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 100000 }] }),
    SUP, config, { now: NOW, num: "x" }), ...o });
  it("RAF : à valider par elle, puis en attente d'un niveau précédent, puis le reste", () => {
    expect(groupePriorite(maint(), RAF)).toBe(2); // attend d'abord le resp. technique
    expect(groupePriorite(maint({ etape: 1 }), RAF)).toBe(1);
    expect(groupePriorite(maint({ etape: 2 }), RAF)).toBe(3);
    expect(groupePriorite({ ...maint(), statut: "valide" }, RAF)).toBe(3);
  });
  it("Direction : la validation « partout » ne la met pas en groupe 1", () => {
    expect(groupePriorite(maint(), DG)).toBe(2);
    expect(groupePriorite(maint({ etape: 2 }), DG)).toBe(1);
  });
  it("étape nominative : seule la personne désignée", () => {
    const s = { ...maint(), circuit: [{ label: "x", roles: ["OPS"], nom: "TRAORE IBRAHIMA", strict: true, fait: null }], etape: 0 };
    expect(groupePriorite(s, { uid: "t", nom: "Traoré Ibrahima", roles: ["OPS"] })).toBe(1);
    expect(groupePriorite(s, user("k", ["OPS"]))).toBe(3);
  });
  it("Caisse : à payer, puis payées sans justificatif", () => {
    const v = { ...nouvelle(), statut: "valide" };
    expect(groupePriorite(v, CAISSE)).toBe(1);
    expect(groupePriorite({ ...v, paiement: { at: 1 } }, CAISSE)).toBe(2);
    expect(groupePriorite({ ...v, paiement: { at: 1 }, recu: { at: 1 } }, CAISSE)).toBe(3);
  });
  it("dans un groupe, la plus récente d'abord (SAF, 23/10/2026)", () => {
    const l = classerParPriorite([maint({ id: "b", etape: 1, createdAt: 3 }), maint({ id: "c", createdAt: 1 }), maint({ id: "a", etape: 1, createdAt: 2 })], RAF);
    expect(l.map((x) => x.d.id)).toEqual(["b", "a", "c"]);
    expect(l.map((x) => x.g)).toEqual([1, 1, 3]);
  });
});

describe("localisation des pièces (point 16)", () => {
  const ctl = (lignes) => controlerDemande(avecTotaux(form({
    type: "pieces", service: "Maintenance", camion: "1791LR01", modele: "HOWO 371", cause: "Usure normale", devis: "2", lignes,
  })), { config, photos: [{ label: "Justificatif" }], aujourdhui: "2026-10-06" });
  const piece = (p) => lignePiece({ fam: "Filtration", nom: "Filtre à huile", qte: 1, pu: 8000, qual: "Adaptable", ref: "JX0818", engin: "1791LR01", ...p });
  it("liste du cahier des charges", () => {
    expect(CONSTANTES.positionsPiece).toEqual(["Avant gauche", "Avant droit", "Arrière gauche", "Arrière droit", "Autre (à préciser)", "Sans objet"]);
  });
  it("obligatoire ; « Sans objet » accepté pour une pièce sans position", () => {
    expect(ctl([piece({ pos: "" })]).bloquant).toBe(true);
    expect(ctl([piece({ pos: "Sans objet" })]).bloquant).toBe(false);
    expect(ctl([piece({ fam: "Freinage", nom: "Tambour", pos: "Sans objet" })]).bloquant).toBe(true);
    expect(ctl([piece({ fam: "Freinage", nom: "Tambour", pos: "Essieu 2 droit" })]).bloquant).toBe(false);
  });
  it("affichée dans le libellé de la ligne", () => {
    expect(piece({ pos: "Avant gauche" }).lib).toContain("localisation de la pièce : Avant gauche");
  });
});

describe("proformas des demandes de maintenance (point 3)", () => {
  const PF = (o = {}) => ({ url: "https://firebasestorage.googleapis.com/pf", fournisseur: "RIMCO", montant: 80000, retenue: false, ...o });
  const mo = (o = {}) => avecTotaux(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 80000 }], ...o }));
  const ctl = (v) => controlerDemande(v, { config, photos: [PHOTO], aujourdhui: "2026-10-06" });
  const ko = (r) => r.checks.filter((c) => c.s === "ko").map((c) => c.m);
  it("proforma facultative (v108) : sans proforma = avertissement, motif facultatif", () => {
    const warns = (r) => r.checks.filter((c) => c.s === "warn").map((c) => c.m);
    expect(ctl(mo({ proformas: [] })).bloquant).toBe(false);
    expect(warns(ctl(mo({ proformas: [] })))).toContain(MESSAGE_SANS_PROFORMA);
    expect(ctl(mo({ proformas: [], sansProforma: true, motifSansProforma: "" })).bloquant).toBe(false);
    expect(ctl(mo({ proformas: [], sansProforma: true, motifSansProforma: "Urgence sur site" })).bloquant).toBe(false);
  });
  it("fournisseur et montant pour chaque proforma, et une proforma retenue", () => {
    expect(ctl(mo({ proformas: [PF({ retenue: true }), PF({ fournisseur: "" })] })).bloquant).toBe(true);
    expect(ctl(mo({ proformas: [PF({ retenue: true }), PF({ montant: 0 })] })).bloquant).toBe(true);
    expect(ko(ctl(mo({ proformas: [PF(), PF()] })))).toContain("Indiquer la proforma retenue");
    expect(ctl(mo({ proformas: [PF(), PF({ retenue: true, fournisseur: "CFAO", montant: 75000 })] })).bloquant).toBe(false);
  });
  it("hors service Maintenance : rien d'exigé, proformas ignorées", () => {
    expect(ko(nouvelle({ proformas: [] }) && ctl(avecTotaux(form({ proformas: [] }))))).not.toContain(MESSAGE_SANS_PROFORMA);
    expect(nouvelle().proformas).toEqual([]);
  });
  it("une seule retenue gardée ; « sans proforma » effacé s'il y a des proformas", () => {
    expect(nettoyerProformas([PF({ retenue: true }), PF({ retenue: true })]).filter((p) => p.retenue)).toHaveLength(1);
    const d = creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 80000 }], proformas: [PF({ retenue: true })], sansProforma: true, motifSansProforma: "x" }),
      SUP, config, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.sansProforma).toBe(false);
    expect(proformaRetenue(d).fournisseur).toBe("RIMCO");
  });
  it("bandeau rouge strictement au-delà de 50 000 FCFA", () => {
    expect(alerteAchatMaintenance({ service: "Maintenance", total: 50000 })).toBe(false);
    expect(alerteAchatMaintenance({ service: "Maintenance", total: 50001 })).toBe(true);
    expect(alerteAchatMaintenance({ service: "Opération", total: 900000 })).toBe(false);
  });
});

describe("circuit N1 → RH → RAF → SOULAMA : rations et transport des chauffeurs (rectification de la Direction, 30/11/2026)", () => {
  const cfg = fusionnerConfig(null);
  const SORO = { uid: "soro", nom: "YTE FATIMAH KPILE", roles: ["SUP"] };
  const N1 = { uid: "n1", nom: "TRAORE IBRAHIMA", roles: ["N1"] };
  const KAMARA = { uid: "k", nom: "KAMARA JAMES IBRAHIM", roles: ["OPS"] };
  const GROUPE = [{ lib: "Tongon → Abidjan", nom: "KOUAME YAO", wave: "0700000001", montant: 900000 }];
  const ration = (o = {}) => creerDemande(form(o), SUP, cfg, { now: NOW, num: "LS-2611-009", photos: [PHOTO] });
  const transport = (o = {}) => creerDemande(form({ type: "transport", groupe: GROUPE, ...o }), SUP, cfg, { now: NOW, num: "LS-2611-010", photos: [PHOTO] });
  const LABELS = ["Validation N1", "Validation RH (YTE FATIMAH KPILE)", "Validation RAF", "Validation finale M. ou Mme SOULAMA"];
  it("rations et transport : N1 puis Mme SORO puis RAF puis SOULAMA, quel que soit le montant", () => {
    expect(ration().circuit.map((e) => e.label)).toEqual(LABELS);
    expect(transport().circuit.map((e) => e.label)).toEqual(LABELS);
    expect(libelleEtat(ration())).toBe("En attente de validation – N1");
    for (const k of ["ration", "transport"]) expect(validerConfig({ ...CONFIG_DEFAUT }).config.types.find((t) => t.k === k).circuit).toEqual(CIRCUIT_RATION);
  });
  it("aucun niveau sauté : Mme SORO après le N1, la RAF après Mme SORO", () => {
    for (const d of [ration(), transport()]) {
      for (const u of [SORO, RAF, DG, KAMARA]) expect(peutValider(d, u, cfg)).toBe(false);
      let x = valider(d, N1, cfg, { now: NOW });
      expect(libelleEtat(x)).toBe("En attente de validation – RH");
      for (const u of [N1, RAF, DG, SUP, { ...SORO, support: true }]) expect(peutValider(x, u, cfg)).toBe(false);
      expect(peutValider(x, { ...SORO, roles: ["HSE"] }, cfg)).toBe(true);
      x = valider(x, SORO, cfg, { now: NOW });
      expect(libelleEtat(x)).toBe("En attente de validation – RAF");
      x = valider(valider(x, RAF, cfg, { now: NOW }), DG, cfg, { now: NOW });
      expect(libelleEtat(x)).toBe("Validée – à payer");
    }
  });
  it("carburant du service Opération : N1 puis RAF puis SOULAMA ; ailleurs, circuit par palier", () => {
    const carb = (service) => creerDemande(form({ type: "carburant", service, lignes: [{ lib: "Gasoil", mt: 5000 }] }), SUP, cfg, { now: NOW, num: "x", photos: [PHOTO] });
    expect(carb("Opération").circuit.map((e) => e.label)).toEqual(["Validation N1", "Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
    expect(peutValider(carb("Opération"), N1, cfg)).toBe(true);
    expect(peutVoirDemande(carb("Opération"), N1)).toBe(true);
    expect(notificationValidation(undefined, carb("Opération"))).toMatchObject({ roles: ["N1"] });
    expect(carb("Administration").circuit.some((e) => e.niveau && !e.finale)).toBe(false);
    expect(notificationValidation(undefined, carb("Administration"))).toBeNull();
  });
  it("frais de route et prestations : N1 → RAF → SOULAMA, sans Mme SORO", () => {
    expect(validerConfig({ ...CONFIG_DEFAUT }).config.types.find((t) => t.k === "route").circuit).toEqual(CIRCUIT_TRANSPORT_RATION);
    expect(validerConfig({ ...CONFIG_DEFAUT }).config.types.find((t) => t.k === "prestation").circuit).toEqual(CIRCUIT_TRANSPORT_RATION);
  });
  it("rejet : corrigée, la demande repart chez le N1", () => {
    const x = valider(valider(ration(), N1, cfg, { now: NOW }), SORO, cfg, { now: NOW });
    const r = refuser(x, RAF, cfg, { now: NOW, motif: "Absent du planning" });
    const m = modifier(r, form(), SUP, cfg, { now: NOW });
    expect(m.etape).toBe(0);
    expect(niveauAttendu(m)).toBe("N1");
  });
  it("Mme SORO voit les rations et le transport, pas les autres demandes", () => {
    expect(peutVoirDemande(ration(), SORO)).toBe(true);
    expect(peutVoirDemande(transport(), SORO)).toBe(true);
    expect(peutVoirDemande({ ...ration(), type: "carburant" }, SORO)).toBe(false);
  });
  it("notifications : N1 à la création, Mme SORO après le N1, puis la RAF", () => {
    const c = ration();
    expect(notificationValidation(undefined, c)).toMatchObject({ roles: ["N1"] });
    const v1 = valider(c, N1, cfg, { now: NOW });
    expect(notificationValidation(c, v1)).toMatchObject({ roles: ["SUP"], nom: "YTE FATIMAH KPILE" });
    expect(notificationValidation(v1, valider(v1, SORO, cfg, { now: NOW })).roles).toEqual(["RAF"]);
  });
  describe("demandes déjà envoyées (ajusterCircuitN1Rh)", () => {
    const n1 = { label: "Validation N1", roles: ["N1"], niveau: "N1", strict: true, fait: null };
    const rh = { label: "Validation RH (YTE FATIMAH KPILE)", roles: ["SUP"], nom: "YTE FATIMAH KPILE", niveau: "RH", strict: true, fait: null };
    const raf = { label: "Validation RAF", roles: ["RAF"], strict: true, fait: null };
    const fin = ration().circuit.at(-1);
    const base = (circuit, etape = 0, o = {}) => ({ ...ration(), circuit, etape, ...o });
    it("ration passée à Mme SORO (v367) : le N1 revient en premier, Mme SORO ensuite", () => {
      const x = ajusterCircuitN1Rh(base([rh, raf, fin]), NOW);
      expect(x.circuit.map((e) => e.label)).toEqual(LABELS);
      expect(x.etape).toBe(0);
      expect(peutValider(x, N1, cfg)).toBe(true);
      expect(peutValider(x, SORO, cfg)).toBe(false);
      expect(notificationValidation(base([rh, raf, fin]), x)).toMatchObject({ roles: ["N1"] });
      expect(ajusterCircuitN1Rh(x, NOW)).toBeNull();
    });
    it("ration déjà validée par Mme SORO : le N1 valide avant la RAF", () => {
      const x = ajusterCircuitN1Rh(base([{ ...rh, fait: { at: NOW } }, raf, fin], 1), NOW);
      expect(x.circuit.map((e) => e.niveau || e.label)).toEqual(["RH", "N1", "Validation RAF", fin.niveau || fin.label]);
      expect(x.etape).toBe(1);
      expect(peutValider(x, N1, cfg)).toBe(true);
    });
    it("transport en attente du N1 : Mme SORO ajoutée après lui", () => {
      const x = ajusterCircuitN1Rh(base([n1, raf, fin], 0, { type: "transport" }), NOW);
      expect(x.circuit.map((e) => e.label)).toEqual(LABELS);
      expect(x.etape).toBe(0);
    });
    it("transport déjà validé par le N1 : Mme SORO valide avant la RAF", () => {
      const x = ajusterCircuitN1Rh(base([{ ...n1, fait: { at: NOW } }, raf, fin], 1, { type: "transport" }), NOW);
      expect(x.circuit.map((e) => e.label)).toEqual(LABELS);
      expect(x.etape).toBe(1);
      expect(peutValider(x, SORO, cfg)).toBe(true);
      expect(notificationValidation(base([{ ...n1, fait: { at: NOW } }, raf, fin], 1, { type: "transport" }), x)).toMatchObject({ nom: "YTE FATIMAH KPILE" });
    });
    it("rien à la validation finale, ni hors attente, ni pour les autres types", () => {
      expect(ajusterCircuitN1Rh(base([{ ...rh, fait: {} }, { ...raf, fait: {} }, fin], 2), NOW)).toBeNull();
      expect(ajusterCircuitN1Rh(base([rh, raf, fin], 0, { statut: "valide" }), NOW)).toBeNull();
      expect(ajusterCircuitN1Rh(base([raf, fin], 0, { type: "mo" }), NOW)).toBeNull();
    });
    it("carburant Opération pas encore validé : N1 en premier ; déjà validé : rien", () => {
      const x = ajusterCircuitN1Rh(base([raf, fin], 0, { type: "carburant", service: "Opération" }), NOW);
      expect(x.circuit.map((e) => e.label)).toEqual(["Validation N1", "Validation RAF", fin.label]);
      expect(ajusterCircuitN1Rh(base([{ ...raf, fait: {} }, fin], 1, { type: "carburant", service: "Opération" }), NOW)).toBeNull();
      expect(ajusterCircuitN1Rh(base([raf, fin], 0, { type: "carburant", service: "Administration" }), NOW)).toBeNull();
    });
  });
});

describe("confidentialité et droits par profil (point 9)", () => {
  const N1 = { uid: "n1", nom: "TRAORE IBRAHIMA", roles: ["N1"] };
  const COURSIER = user("coursier", ["COURSIER"]);
  const ration = () => nouvelle();
  const mo = () => creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "MO", engin: "1791LR01", mt: 5000 }] }), SUP, config, { now: NOW, num: "x" });
  it("Direction, RAF, Caisse (comptabilité) et profils Maintenance voient tout", () => {
    for (const u of [DG, RAF, CAISSE, TECH]) expect(voitToutesLesDemandes(u)).toBe(true);
    expect(voitToutesLesDemandes(SUP)).toBe(false);
    expect(voitToutesLesDemandes(N1)).toBe(false);
  });
  it("demandeur et coursier : leurs propres demandes seulement", () => {
    expect(peutVoirDemande(ration(), SUP)).toBe(true);
    expect(peutVoirDemande(ration(), AUTRE)).toBe(false);
    expect(peutVoirDemande(ration(), COURSIER)).toBe(false);
  });
  it("valideur N1 : transport et ration seulement", () => {
    expect(peutVoirDemande(ration(), N1)).toBe(true);
    expect(peutVoirDemande({ ...ration(), type: "transport" }, N1)).toBe(true);
    expect(peutVoirDemande(mo(), N1)).toBe(false);
  });
  it("une étape N1 d'avant le rôle N1 (OPS + nom) reste validable par TRAORE IBRAHIMA en N1", () => {
    const e = { label: "Validation N1 (TRAORE IBRAHIMA)", roles: ["OPS"], nom: "TRAORE IBRAHIMA", niveau: "N1", strict: true, fait: null };
    expect(rolesEtape(e)).toEqual(["OPS", "N1"]);
    const d = { ...ration(), circuit: [e, { label: "RAF", roles: ["RAF"], strict: true, fait: null }], etape: 0 };
    expect(peutValider(d, N1, config)).toBe(true);
    expect(peutValider(d, { ...N1, nom: "AUTRE N1" }, config)).toBe(false);
  });
  it("exécutants du paiement : comptes Caisse habilités seulement", () => {
    const liste = [{ uid: "a", roleCaisse: "CAISSE", payeur: true }, { uid: "k", roleCaisse: "CAISSE", payeur: false },
      { uid: "r", roleCaisse: "RAF" }, { uid: "z", roleCaisse: "CAISSE", payeur: true, actif: false }];
    expect(executantsPossibles(liste).map((x) => x.uid)).toEqual(["a"]);
  });
  it("code de caisse : 4 à 6 chiffres ; recomptage réservé à la RAF et à la Direction", () => {
    expect(codeCaisseValide("1234")).toBe(true);
    expect(codeCaisseValide("123456")).toBe(true);
    expect(codeCaisseValide("123")).toBe(false);
    expect(codeCaisseValide("12a4")).toBe(false);
    expect(peutRecompterSolde(CAISSE)).toBe(false);
    expect(peutRecompterSolde(RAF)).toBe(true);
  });
});

describe("trésorerie : comptes, opérations journalières, libellés (points 6, 8, 14)", () => {
  it("chaque mode de paiement sort de son compte ; les anciens mouvements sont sur Wave", () => {
    expect(compteDuMode("Mobile money (Wave)")).toBe("wave");
    expect(compteDuMode("Espèces")).toBe("especes");
    expect(compteDuMode("Chèque")).toBe("banque");
    expect(compteDuMode("Virement bancaire")).toBe("banque");
    expect(compteDe({ type: "paiement" })).toBe("wave");
  });
  it("solde Wave insuffisant seulement s'il est connu et inférieur au total", () => {
    expect(soldeWaveInsuffisant(100000, 150000)).toBe(true);
    expect(soldeWaveInsuffisant(150000, 150000)).toBe(false);
    expect(soldeWaveInsuffisant(undefined, 150000)).toBe(false);
  });
  it("libellé Site – Nature – Montant", () => {
    expect(libelleMouvement({ type: "paiement", montant: -150000, demande: { site: "Tongon", typeNom: "Ration" } }))
      .toBe(`Tongon – Ration – ${formatF(150000)}`);
    expect(libelleMouvement({ type: "appro", compte: "especes", montant: 500000 }))
      .toBe(`Siège – Approvisionnement Caisse (espèces) – ${formatF(500000)}`);
  });
  it("raccourcis de période et bornes de la journée", () => {
    expect(periodeRaccourci("jour", "2026-10-15")).toEqual({ debut: "2026-10-15", fin: "2026-10-15" });
    expect(periodeRaccourci("semaine", "2026-10-15")).toEqual({ debut: "2026-10-12", fin: "2026-10-15" }); // jeudi → lundi
    expect(periodeRaccourci("mois", "2026-10-15")).toEqual({ debut: "2026-10-01", fin: "2026-10-15" });
    const b = bornesPeriode({ debut: "2026-10-15", fin: "2026-10-15" });
    expect(b.a - b.de).toBe(86400000 - 1);
  });
  it("filtres cumulables et totaux entrées / sorties / solde", () => {
    const d1 = { ...nouvelle(), site: "TONGON", service: "Opération", type: "ration", statut: "valide", paiement: { at: 1 } };
    const d2 = { ...nouvelle(), site: "EPC", service: "Maintenance", type: "mo", benef: "Garage Koffi", statut: "valide", paiement: { at: 1 }, justificatif: { at: 1 }, recuPaiement: { at: 1 } };
    const ops = [
      { type: "paiement", compte: "wave", montant: -5000, d: d1, demande: { type: "ration", site: "TONGON" } },
      { type: "paiement", compte: "especes", montant: -20000, d: d2, demande: { type: "mo", site: "EPC" } },
      { type: "appro", compte: "wave", montant: 100000, par: { nom: "TANO AXELLE" } },
    ];
    expect(filtrerOperations(ops, { site: "TONGON" })).toHaveLength(1);
    expect(filtrerOperations(ops, { compte: "wave" })).toHaveLength(2);
    expect(filtrerOperations(ops, { nature: "appro" })).toHaveLength(1);
    expect(filtrerOperations(ops, { statut: "justifiee" })).toHaveLength(1);
    expect(filtrerOperations(ops, { service: "Maintenance", compte: "wave" })).toHaveLength(0);
    expect(filtrerOperations(ops, { q: "koffi" })).toHaveLength(1);
    expect(totauxOperations(ops)).toEqual({ entrees: 100000, sorties: 25000, solde: 75000 });
  });
  it("accès : RAF, Direction, caisse, N1 ; pas les demandeurs", () => {
    expect(peutVoirOperations(RAF)).toBe(true);
    expect(peutVoirOperations({ ...CAISSE, payeur: false })).toBe(true);
    expect(peutVoirOperations(user("n1", ["N1"]))).toBe(true);
    expect(peutVoirOperations(SUP)).toBe(false);
    expect(peutVoirOperations(user("c", ["COURSIER"]))).toBe(false);
  });
});

describe("filtres de la liste par date et montant (demande du SAF)", () => {
  const le = (iso, h = 10) => { const [a, m, j] = iso.split("-").map(Number); return new Date(a, m - 1, j, h).getTime(); };
  const l = [
    { id: "a", total: 30000, createdAt: le("2026-10-12"), paiement: { at: le("2026-10-14") } },
    { id: "b", total: 150000, createdAt: le("2026-10-12", 23), paiement: null },
    { id: "c", total: 250000, createdAt: le("2026-09-30"), paiement: { at: le("2026-10-01") } },
  ];
  const ids = (f) => filtrerParDateEtMontant(l, { ...FILTRE_DATE_VIDE, ...f }).map((d) => d.id);
  it("par jour, par période, par mois (date de création)", () => {
    expect(ids({ mode: "jour", jour: "2026-10-12" })).toEqual(["a", "b"]);
    expect(ids({ mode: "periode", debut: "2026-09-30", fin: "2026-10-01" })).toEqual(["c"]);
    expect(ids({ mode: "mois", mois: "2026-10" })).toEqual(["a", "b"]);
  });
  it("par date de paiement (onglet Payées)", () => {
    expect(ids({ mode: "mois", mois: "2026-10", champ: "paiement" })).toEqual(["a", "c"]);
  });
  it("par montant : entre deux bornes, ou seulement un minimum ; cumulable avec la date", () => {
    expect(ids({ min: "50000", max: "200000" })).toEqual(["b"]);
    expect(ids({ min: "100000" })).toEqual(["b", "c"]);
    expect(ids({ mode: "mois", mois: "2026-10", min: "100000" })).toEqual(["b"]);
  });
  it("filtre incomplet ignoré ; résumé lisible", () => {
    expect(plageDuFiltre({ ...FILTRE_DATE_VIDE, mode: "periode", debut: "2026-10-15", fin: "2026-10-01" })).toBeNull();
    expect(filtreActif(FILTRE_DATE_VIDE)).toBe(false);
    expect(resumeFiltre({ ...FILTRE_DATE_VIDE, mode: "mois", mois: "2026-10", champ: "paiement", min: "100000" }))
      .toBe(`payées en 10/2026 · montant d'au moins ${formatF(100000).replace(/ F$/, "")} F`);
  });
});

describe("lignes : rations, transport administratif, immatriculation en maintenance (SAF, 13/10/2026)", () => {
  const cfg = fusionnerConfig(null);
  const R = (o = {}) => ({ date: "2026-10-13", benef: "KOUASSI JEAN", poste: "Chauffeur", engin: "AB1234CI", mt: 3000, wave: "0707000000", ...o });
  const ctlR = (lignes, autres = []) => controlerDemande(avecTotaux(form({ lignes })), { config: cfg, photos: [PHOTO], autres, aujourdhui: "2026-10-13" });
  it("ration : date, chauffeur, immatriculation et montant obligatoires sur chaque ligne", () => {
    expect(ctlR([R()]).bloquant).toBe(false);
    for (const k of ["date", "benef", "poste", "engin"]) expect(ctlR([R({ [k]: "" })]).bloquant).toBe(true);
  });
  it("ration : alerte (non bloquante) si un chauffeur a déjà une ration le même jour ou si un camion a un autre chauffeur", () => {
    const meme = ctlR([R(), R({ engin: "CD5678CI" })]);
    expect(meme.bloquant).toBe(false);
    expect(meme.checks.some((c) => c.s === "warn" && c.m.includes("KOUASSI JEAN a déjà une ration le 13/10/2026"))).toBe(true);
    const autre = { num: "LS-2610-020", type: "ration", statut: "attente", lignes: [R({ benef: "YAO PAUL" })] };
    expect(doublonsRations({ type: "ration", lignes: [R()] }, [autre])).toEqual(["AB1234CI est déjà rattaché à YAO PAUL le 13/10/2026 (LS-2610-020)"]);
    expect(doublonsRations({ type: "ration", lignes: [R({ engin: "MALADE" })] }, [{ ...autre, lignes: [R({ benef: "YAO PAUL", engin: "MALADE" })] }])).toEqual([]);
  });
  it("ration : libellé, camions et chauffeurs déduits des lignes", () => {
    const d = creerDemande(form({ lignes: [R(), R({ benef: "YAO PAUL", engin: "CD5678CI" })] }), SUP, cfg, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.lignes[0].lib).toBe("13/10/2026 · KOUASSI JEAN · Chauffeur");
    expect(d.camion).toBe("AB1234CI, CD5678CI");
    expect(d.beneficiaires).toEqual(["KOUASSI JEAN", "YAO PAUL"]);
  });
  it("transport / ration du personnel administratif : lignes complètes, circuit RAF puis Direction, sans le N1", () => {
    const A = (o = {}) => ({ date: "2026-10-13", benef: "NOMEL AKPESS ANDRE", nature: "Transport", mt: 2000, ...o });
    const v = (lignes) => form({ type: "transport_admin", service: "Administration", lignes });
    expect(controlerDemande(avecTotaux(v([A()])), { config: cfg, photos: [PHOTO], aujourdhui: "2026-10-13" }).bloquant).toBe(false);
    expect(controlerDemande(avecTotaux(v([A({ nature: "" })])), { config: cfg, photos: [PHOTO], aujourdhui: "2026-10-13" }).bloquant).toBe(true);
    const d = creerDemande(v([A(), A({ nature: "Ration", mt: 3000 })]), SUP, cfg, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.circuit.map((e) => e.label)).toEqual(["Validation RAF", "Validation finale M. ou Mme SOULAMA"]);
    expect(d.lignes[1].lib).toBe("13/10/2026 · Ration · NOMEL AKPESS ANDRE");
    expect(cfg.types.some((t) => t.k === "transport_admin")).toBe(true);
    expect(peutVoirDemande(d, { uid: "n1", roles: ["N1"] })).toBe(false);
  });
  it("maintenance : immatriculation obligatoire sur chaque ligne, plusieurs camions possibles", () => {
    const m = (lignes) => avecTotaux(form({ type: "mo", service: "Maintenance", lignes }));
    const c = controlerDemande(m([{ lib: "Vidange", engin: "AB1234CI", mt: 40000 }, { lib: "Pneu", engin: "", mt: 85000 }]), { config: cfg, photos: [PHOTO], aujourdhui: "2026-10-13" });
    expect(c.checks).toContainEqual({ s: "ko", m: "Immatriculation obligatoire sur chaque ligne (ligne 2)" });
    const d = creerDemande(form({ type: "mo", service: "Maintenance", lignes: [{ lib: "Vidange", engin: "ab1234ci", mt: 40000 }, { lib: "Pneu", engin: "CD5678CI", mt: 85000 }] }),
      SUP, cfg, { now: NOW, num: "n", photos: [PHOTO] });
    expect(d.lignes.map((l) => l.engin)).toEqual(["AB1234CI", "CD5678CI"]);
    expect(d.camions).toEqual(["AB1234CI", "CD5678CI"]);
  });
});
