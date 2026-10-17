import { describe, it, expect } from "vitest";
import {
  groupeDe, salariesACreer, formatMatricule, fusionnerReferentiel, controlerPiece, etatPiece, palierAlerte, cleAlerteRH,
  completude, masquer, accesMonDossier, visibleParSalarie, gereDossiers,
} from "./dossiers.js";

const REF = fusionnerReferentiel(null);
const AUJ = "2026-10-17";

describe("RH1 — référentiel des salariés et matricules", () => {
  it("groupe RH d'après la catégorie de la paie et le poste", () => {
    expect(groupeDe({ categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR POIDS LOURD" })).toBe("chauffeurs");
    expect(groupeDe({ categorie: "CONDUITE D'ENGINS", poste: "OPERATEUR DE PELLE" })).toBe("conducteurs_engins");
    expect(groupeDe({ categorie: "DIRECTION DE SITE", poste: "SUPERVISEUR HSE" })).toBe("hse");
    expect(groupeDe({ categorie: "ADMINISTRATION", poste: "RHSE" })).toBe("hse");
    expect(groupeDe({ categorie: "DIRECTION DE SITE", poste: "SUPERVISEUR SITE" })).toBe("administratifs_terrain");
    expect(groupeDe({ categorie: "SERVICES GENERAUX", poste: "COURSIER" })).toBe("services_generaux");
  });
  it("T01 : matricules uniques à la suite des existants, ordre alphabétique, compte rattaché par le nom, pas de doublon", () => {
    const personnel = [{ nom: "Kone Ali", poste: "CHAUFFEUR POIDS LOURD", categorie: "CONDUITE POIDS LOURDS" }, { nom: "BAMBA SEYDOU", categorie: "MAINTENANCE" }, { nom: "KONE ALI" }];
    const comptes = [{ uid: "u1", nom: "KONE ALI" }, { uid: "u2", nom: "SUPPORT X", actif: false }, { uid: "u3", nom: "TANO AXELLE", categorie: "ADMINISTRATION" }];
    const existants = [{ matricule: formatMatricule(7), nom: "DIALLO MOUSSA" }];
    const s = salariesACreer(personnel, comptes, existants);
    expect(s.map((x) => [x.matricule, x.nom, x.uid])).toEqual([["LS-0008", "BAMBA SEYDOU", null], ["LS-0009", "KONE ALI", "u1"], ["LS-0010", "TANO AXELLE", "u3"]]);
    expect(salariesACreer(personnel, comptes, [...existants, ...s])).toEqual([]);
  });
});

describe("RH1 — pièces, versions et échéances", () => {
  it("T02 / T04 : permis avec catégories et échéance ; diplôme sans expiration refuse une date de fin", () => {
    expect(controlerPiece({ type: "permis", fin: "2028-01-01" }, REF)).toMatch(/catégories/);
    expect(controlerPiece({ type: "permis", categories: ["C"] }, REF)).toMatch(/fin de validité/);
    expect(controlerPiece({ type: "permis", categories: ["C", "E"], fin: "2028-01-01", dateDocument: "2023-01-01" }, REF)).toBeNull();
    expect(controlerPiece({ type: "diplome", fin: "2030-01-01" }, REF)).toMatch(/pas de date d'expiration/);
    expect(palierAlerte({ type: "diplome", statut: "valide" }, AUJ)).toBeNull();
  });
  it("T03 / T17 : paliers J-90, J-30, J-7 et jour J ; une seule clé par pièce et par palier", () => {
    const p = (fin, statut = "valide") => ({ id: "d1", fin, statut });
    expect(palierAlerte(p("2027-02-01"), AUJ)).toBeNull();
    expect(palierAlerte(p("2027-01-10"), AUJ)).toBe(90);
    expect(palierAlerte(p("2026-11-10"), AUJ)).toBe(30);
    expect(palierAlerte(p("2026-10-24"), AUJ)).toBe(7);
    expect(palierAlerte(p("2026-10-17"), AUJ)).toBe(0);
    expect(etatPiece(p("2026-10-16"), AUJ)).toBe("expire");
    expect(palierAlerte(p("2026-10-24", "remplace"), AUJ)).toBeNull();
    expect(cleAlerteRH("d1", 30)).toBe(cleAlerteRH("d1", 30));
  });
  it("complétude : manquante, à vérifier, expirée selon le groupe", () => {
    const sal = { matricule: "LS-0001", groupe: "chauffeurs" };
    const pieces = [
      { matricule: "LS-0001", type: "identite", statut: "valide", fin: "2030-01-01" },
      { matricule: "LS-0001", type: "permis", statut: "valide", fin: "2026-09-01" },
      { matricule: "LS-0001", type: "contrat", statut: "a_verifier" },
    ];
    const c = completude(sal, pieces, REF, AUJ);
    expect(c.obligatoires).toBe(3);
    expect([c.ok, c.expirees.map((t) => t.id), c.aVerifier.map((t) => t.id), c.complet]).toEqual([1, ["permis"], ["contrat"], false]);
    expect(completude({ ...sal, matricule: "LS-0002" }, pieces, REF, AUJ).manquantes.map((t) => t.id)).toEqual(["identite", "permis", "contrat"]);
  });
  it("numéro masqué, référentiel modifiable sans perdre les types par défaut", () => {
    expect(masquer("CI 0012345678")).toBe("•••••••••678");
    const r = fusionnerReferentiel({ types: [{ id: "permis", obligatoirePour: ["chauffeurs"] }, { id: "attestation_fdfp", libelle: "Attestation FDFP", rubrique: "qualifications", echeance: "aucune" }], paliers: [60, 15] });
    expect(r.types.find((t) => t.id === "permis").obligatoirePour).toEqual(["chauffeurs"]);
    expect(r.types.find((t) => t.id === "identite")).toBeTruthy();
    expect(r.types.at(-1).id).toBe("attestation_fdfp");
    expect(r.paliers).toEqual([60, 15]);
  });
});

describe("RH1 — droits", () => {
  it("le salarié ne voit son dossier qu'avec un mot de passe personnel, et jamais les pièces confidentielles", () => {
    expect(accesMonDossier({ uid: "u1" }, { motDePassePersonnel: false })).toBe(false);
    expect(accesMonDossier({ uid: "u1" }, { motDePassePersonnel: true })).toBe(true);
    expect(visibleParSalarie({ uid: "u1", confidentiel: false }, "u1")).toBe(true);
    expect(visibleParSalarie({ uid: "u1", confidentiel: true }, "u1")).toBe(false);
    expect(visibleParSalarie({ uid: "u2" }, "u1")).toBe(false);
    expect(gereDossiers({ uid: "o", roleCaisse: "SUP" }, { habiliteUids: ["o"] })).toBe(true);
    expect(gereDossiers({ uid: "x", roleCaisse: "OPS" }, { habiliteUids: [] })).toBe(false);
  });
});
