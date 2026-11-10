import { describe, it, expect } from "vitest";
import { sorteLignes, nettoyerLigne, enginsParLigne, controlerLignes, chauffeursDemande, estChauffeurRoute, nonChauffeursRoute, texteNonChauffeursRoute } from "./lignes.js";
import { modePermis, TYPES_WAVE_SEUL } from "./montants.js";
import { refusPresence, presentsLe, indexPresences, datesAPointer, texteRefusPresence, explicationPresence } from "../rations/presence.js";

// Frais de route (David, 10/11/2026) : « gérés de la même manière que les rations » ; « chaque trajet a ses péages et
// ses corridors, donc les frais de route varient d'un trajet à l'autre ».
const ligne = { date: "2026-11-09", benef: "Coulibaly Tehinan", engin: "1112lc01", trajet: "Tongon → Abidjan", wave: "07 07 12 34 56", mt: "18500" };
const controle = (v) => { const r = { ok: [], ko: [], warn: [] }; controlerLignes(v, [], { ok: (m) => r.ok.push(m), ko: (m) => r.ko.push(m), warn: (m) => r.warn.push(m) }); return r; };

describe("frais de route : une ligne par trajet", () => {
  it("forme et libellé", () => {
    expect(sorteLignes({ type: "route" })).toBe("route");
    expect(enginsParLigne({ type: "route" })).toBe(true);
    const l = nettoyerLigne(ligne, "route");
    expect(l).toMatchObject({ date: "2026-11-09", benef: "Coulibaly Tehinan", engin: "1112LC01", trajet: "Tongon → Abidjan", wave: "0707123456", mt: 18500 });
    expect(l.lib).toBe("09/11/2026 · Tongon → Abidjan · Coulibaly Tehinan");
  });
  it("tous les champs obligatoires, Wave sur chaque ligne ; montant libre selon le trajet", () => {
    const v = (lignes) => ({ type: "route", lignes: lignes.map((x) => nettoyerLigne(x, "route")) });
    expect(controle(v([ligne, { ...ligne, trajet: "Tongon → Korhogo", mt: 9000 }])).ko).toEqual([]);
    expect(controle(v([{ ...ligne, trajet: "" }])).ko[0]).toMatch(/Ligne 1 : date, chauffeur, immatriculation, trajet et montant obligatoires/);
    expect(controle(v([{ ...ligne, engin: "" }])).ko).toHaveLength(1);
    expect(controle(v([{ ...ligne, wave: "0707" }])).ko[0]).toMatch(/Numéro Wave à 10 chiffres/);
  });
  it("paiement par Wave seulement", () => {
    expect(TYPES_WAVE_SEUL).toContain("route");
    expect(modePermis("route", "Espèces")).toBe(false);
    expect(modePermis("route", "Mobile money (Wave)")).toBe(true);
  });
  it("le chauffeur du trajet compte parmi les chauffeurs de la demande", () => {
    expect(chauffeursDemande({ type: "route", lignes: [ligne] })).toEqual(["Coulibaly Tehinan"]);
  });
});

describe("frais de route : pointage confirmé le jour du trajet", () => {
  const j = (x) => ({ nom: "COULIBALY TEHINAN", date: "2026-11-09", site: "Tongon", situation: "en_fonction", etat: "validee", ...x });
  const d = { type: "route", sites: ["Abidjan"], lignes: [nettoyerLigne(ligne, "route")] };
  it("dates à vérifier", () => expect(datesAPointer(d)).toEqual(["2026-11-09"]));
  it("confirmé : accepté quel que soit le site de la demande, même déjà dans un lot de rations", () => {
    const idx = indexPresences([j()]);
    expect(refusPresence(d, idx, new Set(["2026-11-09|COULIBALY TEHINAN"]))).toEqual([]);
    expect(presentsLe([{ nom: "COULIBALY TEHINAN" }], idx, "2026-11-09", ["Abidjan"], new Set(), true)).toHaveLength(1);
    expect(explicationPresence(j(), "2026-11-09", ["Abidjan"], true, true).ok).toBe(true);
  });
  it("refusé : pas pointé, non confirmé, congé, malade", () => {
    expect(refusPresence(d, new Map())[0].libelle).toBe("pas pointé(e) ce jour");
    expect(refusPresence(d, indexPresences([j({ etat: "a_confirmer" })]))[0].libelle).toMatch(/pas encore confirmé/);
    expect(refusPresence(d, indexPresences([j({ situation: "conge" })]))).toHaveLength(1);
    expect(refusPresence(d, indexPresences([j({ situation: "malade" })]))[0].libelle).toBe("malade au pointage");
    expect(refusPresence({ ...d, lignes: [{ ...d.lignes[0], date: "" }] }, new Map())[0].libelle).toBe("date à indiquer");
    expect(texteRefusPresence(refusPresence(d, new Map()), "route")).toMatch(/^Frais de route impossibles sans pointage confirmé : COULIBALY TEHINAN le 09\/11\/2026/);
  });
});

describe("frais de route : chauffeurs seulement (David, 10/11/2026)", () => {
  const personnel = [
    { nom: "COULIBALY TEHINAN", categorie: "CONDUITE POIDS LOURDS", poste: "CHAUFFEUR POIDS LOURD" },
    { nom: "SORO DOKATCHENA", categorie: "CONDUITE POIDS LOURDS", poste: "APPRENTI CHAUFFEUR PORTE-CHAR" },
    { nom: "KONE ADAMA", categorie: "CONDUITE D'ENGINS", poste: "OPERATEUR DE PELLE" },
    { nom: "YAO PAUL", categorie: "ADMINISTRATION", poste: "COMPTABLE" },
  ];
  it("qui est chauffeur", () => {
    expect(personnel.map(estChauffeurRoute)).toEqual([true, true, false, false]);
    expect(estChauffeurRoute({ categorie: "DIRECTION DE SITE", poste: "CHEF CHAUFFEUR" })).toBe(true);
  });
  it("lignes refusées pour un non-chauffeur ou un nom hors liste", () => {
    const v = (noms) => ({ type: "route", lignes: noms.map((benef) => ({ ...ligne, benef })) });
    expect(nonChauffeursRoute(v(["Tehinan Coulibaly", "SORO DOKATCHENA"]), personnel)).toEqual([]);
    expect(nonChauffeursRoute(v(["KONE ADAMA", "YAO PAUL", "INCONNU X", "KONE ADAMA"]), personnel)).toEqual(["KONE ADAMA", "YAO PAUL", "INCONNU X"]);
    expect(nonChauffeursRoute({ type: "ration", lignes: [{ benef: "YAO PAUL" }] }, personnel)).toEqual([]);
    expect(texteNonChauffeursRoute(["YAO PAUL"])).toMatch(/^Frais de route réservés aux chauffeurs .* YAO PAUL n'est pas chauffeur/);
  });
});

describe("prestation de service : immatriculation facultative (David, 10/11/2026)", () => {
  it("pas d'immatriculation exigée pour une prestation, toujours exigée pour les autres demandes de la Maintenance", () => {
    const l = [nettoyerLigne({ lib: "Main-d'oeuvre soudure", mt: 15000 }, "maintenance")];
    expect(controle({ type: "prestation", service: "Maintenance", lignes: l }).ko).toEqual([]);
    expect(controle({ type: "carburant", service: "Maintenance", lignes: l }).ko[0]).toMatch(/Immatriculation obligatoire/);
  });
});
