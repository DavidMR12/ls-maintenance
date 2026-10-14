import { describe, it, expect } from "vitest";
import {
  agentsRH, cleAgent, estServiceRH, joursDuConge, controlerAbsence, controlerConge, lignesPointage, alerteAgent,
  franchitLeSeuil, totauxAgent, filtrerLignes, fusionnerConfigRH, accesRH, peutSaisirRH, peutAccorderConge, peutVoirCertificat,
} from "./index.js";

const personnel = [
  { nom: "TANO AXELLE MARIE-ANDREE", poste: "RESPONSABLE ADMINISTRATIVE ET FINANCIERE (RAF)", categorie: "ADMINISTRATION" },
  { nom: "ANKRA KOMET YVES EMMANUEL", poste: "RHSE", categorie: "ADMINISTRATION" },
  { nom: "KOUASSI JEAN", poste: "CHAUFFEUR", categorie: "CONDUITE POIDS LOURDS" },
];
const comptes = [{ nom: "KOUMA OUMOU", poste: "COORDINATRICE RH", categorie: "ADMINISTRATION" }, { nom: "Tano Axelle Marie-Andrée", categorie: "ADMINISTRATION" }];
const agents = agentsRH(personnel, comptes);
const AXELLE = cleAgent("TANO AXELLE MARIE-ANDREE");
const OUMOU = cleAgent("KOUMA OUMOU");
const config = fusionnerConfigRH(null);
const abs = (date, o = {}) => ({ id: `${AXELLE}_${date}`, cle: AXELLE, agent: "TANO AXELLE MARIE-ANDREE", date, type: "non_justifiee", duree: "journee", ...o });

describe("Module RH", () => {
  it("agents : personnel administratif seulement, sans doublon (liste du personnel + comptes)", () => {
    expect(agents.map((a) => a.nom)).toEqual(["ANKRA KOMET YVES EMMANUEL", "KOUMA OUMOU", "TANO AXELLE MARIE-ANDREE"]);
  });
  it("service RH : pas le week-end ; RHSE n'est pas le service RH", () => {
    expect(estServiceRH(agents.find((a) => a.cle === OUMOU))).toBe(true);
    expect(estServiceRH(agents.find((a) => a.nom.startsWith("ANKRA")))).toBe(false);
    // Du vendredi 16 au lundi 19/10/2026
    expect(joursDuConge("2026-10-16", "2026-10-19", agents.find((a) => a.cle === OUMOU))).toEqual(["2026-10-16", "2026-10-19"]);
    expect(joursDuConge("2026-10-16", "2026-10-19", agents.find((a) => a.cle === AXELLE))).toHaveLength(4);
  });
  it("absence : champs obligatoires, une par agent et par date, pas à l'avance", () => {
    const ctx = { agents, absences: [abs("2026-10-14")], conges: [], aujourdhui: "2026-10-14" };
    expect(controlerAbsence({ cle: AXELLE, date: "2026-10-13", type: "justifiee", duree: "demi" }, ctx)).toBeNull();
    expect(controlerAbsence({ cle: AXELLE, date: "2026-10-14", type: "justifiee", duree: "demi" }, ctx)).toMatch(/déjà pointé/);
    expect(controlerAbsence({ cle: AXELLE, date: "2026-10-15", type: "justifiee", duree: "demi" }, ctx)).toMatch(/à l'avance/);
    expect(controlerAbsence({ cle: AXELLE, date: "2026-10-13", type: "", duree: "demi" }, ctx)).toMatch(/type/);
    expect(controlerAbsence({ cle: AXELLE, date: "2026-10-13", type: "justifiee", duree: "" }, ctx)).toMatch(/durée/);
    expect(controlerAbsence({ cle: "X", date: "2026-10-13", type: "justifiee", duree: "demi" }, ctx)).toMatch(/agent/);
    expect(controlerAbsence({ cle: OUMOU, date: "2026-10-11", type: "justifiee", duree: "journee" }, ctx)).toMatch(/week-end/);
  });
  it("congés : dates, motif, pas de chevauchement ; refusé ou annulé libère les jours", () => {
    const c = { nature: "exceptionnel", cle: AXELLE, debut: "2026-10-20", fin: "2026-10-22", motif: "Mariage" };
    expect(controlerConge(c, { agents })).toBeNull();
    expect(controlerConge({ ...c, motif: "" }, { agents })).toMatch(/motif/);
    expect(controlerConge({ ...c, motif: "Autre" }, { agents })).toMatch(/Préciser/);
    expect(controlerConge({ ...c, fin: "2026-10-19" }, { agents })).toMatch(/avant/);
    expect(controlerConge(c, { agents, absences: [abs("2026-10-21")] })).toMatch(/déjà pointé/);
    const existant = { id: "c1", nature: "maladie", cle: AXELLE, jours: ["2026-10-22"], statut: "justificatif_attente" };
    expect(controlerConge(c, { agents, conges: [existant] })).toMatch(/congé maladie/);
    expect(controlerConge(c, { agents, conges: [{ ...existant, statut: "annule" }] })).toBeNull();
    expect(controlerAbsence({ cle: AXELLE, date: "2026-10-22", type: "justifiee", duree: "journee" }, { agents, conges: [existant] })).toMatch(/congé maladie/);
  });
  it("pointage : congé exceptionnel seulement une fois accordé ; congé maladie tout de suite", () => {
    const ex = { id: "e", nature: "exceptionnel", cle: AXELLE, agent: "A", jours: ["2026-10-20", "2026-10-21"], motif: "Naissance", statut: "attente" };
    const ma = { id: "m", nature: "maladie", cle: AXELLE, agent: "A", jours: ["2026-10-23"], statut: "justificatif_attente" };
    expect(lignesPointage([], [ex, ma]).map((l) => l.type)).toEqual(["conge_maladie"]);
    const l = lignesPointage([abs("2026-10-14", { duree: "demi" })], [{ ...ex, statut: "accorde" }, ma]);
    expect(l.map((x) => [x.date, x.type, x.jours])).toEqual([
      ["2026-10-23", "conge_maladie", 1], ["2026-10-21", "conge_exceptionnel", 1], ["2026-10-20", "conge_exceptionnel", 1], ["2026-10-14", "non_justifiee", 0.5],
    ]);
  });
  it("alerte : 3 absences non justifiées sur 30 jours (seuil modifiable) ; les autres types ne comptent pas", () => {
    const l = [abs("2026-10-01"), abs("2026-10-10"), abs("2026-10-12", { type: "justifiee" })];
    expect(alerteAgent(AXELLE, l, config, "2026-10-14")).toBeNull();
    const a = abs("2026-10-14");
    expect(franchitLeSeuil(a, l, config)).toBe(true);
    expect(alerteAgent(AXELLE, [...l, a], config, "2026-10-14")).toEqual({ nombre: 3, dates: ["2026-10-01", "2026-10-10", "2026-10-14"] });
    expect(alerteAgent(AXELLE, [...l, a], config, "2026-11-05")).toBeNull(); // le 1er et le 10 sont sortis de la fenêtre
    expect(franchitLeSeuil(abs("2026-10-15"), [...l, a], config)).toBe(false); // déjà en alerte
    expect(alerteAgent(AXELLE, l, fusionnerConfigRH({ seuil: 2 }), "2026-10-14")).not.toBeNull();
  });
  it("totaux par mois et par année : la demi-journée compte 0,5", () => {
    const t = totauxAgent(lignesPointage([abs("2026-10-01", { duree: "demi" }), abs("2026-10-02", { type: "justifiee" }), abs("2026-09-30")], []));
    expect(t.mois["2026-10"]).toEqual({ total: 1.5, non_justifiee: 0.5, justifiee: 1 });
    expect(t.annees["2026"].total).toBe(2.5);
  });
  it("filtres : agent, type, période", () => {
    const l = lignesPointage([abs("2026-10-01"), abs("2026-10-02", { type: "justifiee" })], []);
    expect(filtrerLignes(l, { type: "justifiee" })).toHaveLength(1);
    expect(filtrerLignes(l, { du: "2026-10-02", au: "2026-10-31" })).toHaveLength(1);
    expect(filtrerLignes(l, { cle: OUMOU })).toHaveLength(0);
  });
  it("droits : RAF, Direction, habilités ; accord des congés : Direction ; certificat : RAF et Direction", () => {
    const cfg = fusionnerConfigRH({ habilites: [{ uid: "oumou", nom: "KOUMA OUMOU" }] });
    const OUM = { uid: "oumou", roleCaisse: "SUP" };
    expect(accesRH(OUM, cfg)).toBe(true);
    expect(peutSaisirRH(OUM, cfg)).toBe(true);
    expect(peutVoirCertificat(OUM)).toBe(false);
    expect(peutAccorderConge(OUM)).toBe(false);
    expect(accesRH({ uid: "x", roleCaisse: "CAISSE" }, cfg)).toBe(false);
    expect(peutVoirCertificat({ uid: "r", roleCaisse: "RAF" })).toBe(true);
    expect(peutAccorderConge({ uid: "r", roleCaisse: "RAF" })).toBe(false);
    expect(peutAccorderConge({ uid: "d", roleCaisse: "DG" })).toBe(true);
    expect(peutAccorderConge({ uid: "s", roleCaisse: "DG", support: true })).toBe(false);
  });
});
