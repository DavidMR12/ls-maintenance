// Rapports d'activité : commandes serveur, avec une base Firestore simulée.
import { describe, it, expect, vi, beforeEach } from "vitest";

const base = new Map();
let n = 0;
const docRef = (chemin) => ({
  path: chemin, id: chemin.split("/").pop(),
  get: async () => ({ exists: base.has(chemin), data: () => base.get(chemin) }),
  set: async (d) => { base.set(chemin, d); },
  update: async (d) => { const a = base.get(chemin); base.set(chemin, { ...a, ...d, histo: d.histo?.__union ? [...a.histo, ...d.histo.__union] : a.histo }); },
});
const db = {
  doc: docRef,
  collection: (nom) => ({
    doc: () => docRef(`${nom}/a${++n}`),
    where: (champ, op, val) => {
      const trouve = () => [...base.entries()].filter(([k, d]) => k.startsWith(`${nom}/`) && ((x) => (op === "==" ? x === val : op === "in" ? val.includes(x) : x >= val))(champ.split(".").reduce((o, c) => o?.[c], d))).map(([k, d]) => ({ id: k.split("/").pop(), data: () => d }));
      return { get: async () => ({ docs: trouve() }), limit: () => ({ get: async () => ({ docs: trouve() }) }) };
    },
  }),
  runTransaction: async (fn) => fn({ get: (r) => r.get(), update: (r, d) => r.update(d) }),
};
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => db, FieldValue: { arrayUnion: (...x) => ({ __union: x }) } }));
const envoyer = vi.fn(async () => 1);
vi.mock("./pointage.js", () => ({ envoyer }));
const { COMMANDES_ACTIVITES: C, tournerRappelsTaches } = await import("./activites.js");

const req = (uid, c, data) => ({ auth: { uid, nom: uid.toUpperCase(), token: { actif: true, c } }, data });
const ligne = { code: "COU01", champs: { reference: "P1" }, statut: "terminee", resultat: "Remis à l'accueil" };

beforeEach(() => { base.clear(); });

describe("rapports d'activité : commandes", () => {
  it("coursier : la ligne est soumise à sa date ; un métier non ouvert est refusé", async () => {
    const { id } = await C.enregistrerActivite(req("c1", "COURSIER", ligne));
    expect(base.get(`activites/${id}`)).toMatchObject({ uid: "c1", metier: "coursier", etat: "soumise", libelle: "Dépôt de courrier" });
    await expect(C.enregistrerActivite(req("s1", "SUP", ligne))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("décision : RAF ou Direction, jamais sa propre ligne ; retour motivé, correction puis validation ; validée = figée", async () => {
    const { id } = await C.enregistrerActivite(req("c1", "COURSIER", ligne));
    await expect(C.decisionActivite(req("c1", "COURSIER", { id, decision: "valider" }))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.decisionActivite(req("raf", "RAF", { id, decision: "retourner" }))).rejects.toThrow(/motif/);
    await C.decisionActivite(req("raf", "RAF", { id, decision: "retourner", motif: "Référence fausse" }));
    expect(base.get(`activites/${id}`)).toMatchObject({ etat: "retournee" });
    await expect(C.enregistrerActivite(req("c2", "COURSIER", { ...ligne, id }))).rejects.toMatchObject({ code: "not-found" });
    await C.enregistrerActivite(req("c1", "COURSIER", { ...ligne, id, resultat: "Remis, accusé signé" }));
    await C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }));
    expect(base.get(`activites/${id}`)).toMatchObject({ etat: "validee", resultat: "Remis, accusé signé" });
    expect(base.get(`activites/${id}`).histo).toHaveLength(4);
    await expect(C.enregistrerActivite(req("c1", "COURSIER", { ...ligne, id }))).rejects.toThrow(/validée/);
  });
  it("le métier vient du poste du compte ; le responsable du métier décide, pas la RAF pour le terrain ; repos : pas d'activité", async () => {
    base.set("utilisateurs/ch1", { poste: "CHAUFFEUR POIDS LOURD" });
    base.set("utilisateurs/sup", { poste: "ASSISTANT SUPERVISEUR" });
    const mission = { code: "CHA02", champs: { camion: "AA-1", production: "30", unite: "tonnes" }, statut: "terminee", resultat: "Deux rotations livrées" };
    const { id } = await C.enregistrerActivite(req("ch1", "SUP", mission));
    expect(base.get(`activites/${id}`)).toMatchObject({ metier: "chauffeur", libelle: "Mission" });
    await expect(C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }))).rejects.toThrow(/responsable/);
    expect((await C.listerActivites(req("sup", "SUP"))).aValider.map((l) => l.id)).toEqual([id]);
    await C.decisionActivite(req("sup", "SUP", { id, decision: "valider" }));
    expect(base.get(`activites/${id}`).etat).toBe("validee");
    base.set("pointage_equipes/tous", { membres: [{ uid: "ch1", nom: "CH1", cle: "ch1" }] });
    const { horloge } = await import("./shared/pointage/index.js");
    base.set(`pointage_jours/${horloge(Date.now()).date}_ch1`, { situation: "repos" });
    await expect(C.enregistrerActivite(req("ch1", "SUP", mission))).rejects.toThrow(/repos/);
  });
  it("saisie assistée : pour un chauffeur sans compte, par son superviseur, qui ne la valide pas ; un coursier est refusé", async () => {
    base.set("utilisateurs/sup", { poste: "SUPERVISEUR SITE" });
    base.set("utilisateurs/sup2", { poste: "ASSISTANT SUPERVISEUR" });
    base.set("caisse_config/personnel", { personnel: [{ nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD" }, { nom: "BA", poste: "COURSIER" }] });
    const v = { code: "CHA01", pour: "KONE ALI", statut: "terminee", resultat: "Contrôle sans anomalie" };
    await expect(C.enregistrerActivite(req("c1", "COURSIER", v))).rejects.toMatchObject({ code: "permission-denied" });
    await expect(C.enregistrerActivite(req("sup", "SUP", { ...v, pour: "BA" }))).rejects.toThrow(/elle-même/);
    const { id } = await C.enregistrerActivite(req("sup", "SUP", v));
    expect(base.get(`activites/${id}`)).toMatchObject({ nom: "KONE ALI", metier: "chauffeur", saisiePar: { uid: "sup" } });
    await expect(C.decisionActivite(req("sup", "SUP", { id, decision: "valider" }))).rejects.toThrow(/saisie/);
    await C.decisionActivite(req("sup2", "SUP", { id, decision: "retourner", motif: "Camion oublié" }));
    await C.enregistrerActivite(req("sup", "SUP", { ...v, id, champs: { camion: "AA-1" } }));
    expect(base.get(`activites/${id}`)).toMatchObject({ etat: "soumise", nom: "KONE ALI" });
    expect((await C.listerActivites(req("sup", "SUP"))).saisies).toHaveLength(1);
  });
  it("ACT-03 : tâche affectée, prise en charge, blocage, rapport, retour puis validation", async () => {
    envoyer.mockClear();
    base.set("utilisateurs/sup", { poste: "SUPERVISEUR SITE" });
    base.set("utilisateurs/ch1", { nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD" });
    base.set("caisse_config/personnel", { personnel: [{ nom: "KONE ALI", poste: "CHAUFFEUR POIDS LOURD" }, { nom: "SANS TEL", poste: "CHAUFFEUR" }] });
    const nouvelle = { pour: "KONE ALI", titre: "Livrer le gravier", echeance: "2099-01-01" };
    await expect(C.affecterTache(req("raf", "RAF", nouvelle))).rejects.toThrow(/responsable/);
    const { id } = await C.affecterTache(req("sup", "SUP", nouvelle));
    expect(envoyer.mock.calls[0][0]).toEqual(["ch1"]);
    await expect(C.agirTache(req("autre", "SUP", { id, action: "prendre" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.agirTache(req("ch1", "SUP", { id, action: "prendre" }));
    await C.agirTache(req("ch1", "SUP", { id, action: "bloquer", motif: "Pas de carburant" }));
    expect(envoyer.mock.calls[1][0]).toEqual(["sup"]);
    await C.agirTache(req("ch1", "SUP", { id, action: "prendre" }));
    const fait = { code: "CHA99", champs: { objet: "Livrer le gravier" }, statut: "terminee", resultat: "Gravier livré à la mine", tache: id };
    await expect(C.enregistrerActivite(req("x", "COURSIER", { ...fait, code: "COU08" }))).rejects.toThrow(/Tâche/);
    const { id: ligne } = await C.enregistrerActivite(req("ch1", "SUP", fait));
    expect(base.get(`activites_taches/${id}`)).toMatchObject({ etat: "realisee", ligne });
    expect(base.get(`activites/${ligne}`)).toMatchObject({ tache: id, tacheTitre: "Livrer le gravier" });
    await C.decisionActivite(req("dg", "DG", { id: ligne, decision: "retourner", motif: "Bon manquant" }));
    expect(base.get(`activites_taches/${id}`)).toMatchObject({ etat: "prise", ligne: null });
    await C.enregistrerActivite(req("ch1", "SUP", { ...fait, id: ligne }));
    await C.decisionActivite(req("sup", "SUP", { id: ligne, decision: "valider" }));
    expect(base.get(`activites_taches/${id}`).etat).toBe("validee");
    expect((await C.listerTaches(req("ch1", "SUP"))).miennes).toHaveLength(1);
    expect((await C.listerTaches(req("sup", "SUP"))).affectees).toHaveLength(1);
  });
  it("ACT-03 : personne sans compte : le responsable agit et rédige pour elle", async () => {
    base.set("utilisateurs/sup", { poste: "SUPERVISEUR SITE" });
    base.set("caisse_config/personnel", { personnel: [{ nom: "SANS TEL", poste: "CHAUFFEUR" }] });
    const { id } = await C.affecterTache(req("sup", "SUP", { pour: "SANS TEL", titre: "Laver le camion", echeance: "2099-01-01" }));
    await C.agirTache(req("sup", "SUP", { id, action: "prendre" }));
    const { id: ligne } = await C.enregistrerActivite(req("sup", "SUP", { code: "CHA99", champs: { objet: "Lavage" }, statut: "terminee", resultat: "Camion lavé", pour: "SANS TEL", tache: id }));
    expect(base.get(`activites_taches/${id}`)).toMatchObject({ etat: "realisee", ligne });
  });
  it("ACT-07 : la ligne reprise garde le fait d'origine, une seule fois, et reste à valider", async () => {
    const now = Date.now();
    base.set("demandes/d1", { num: "LS-9", type: "carburant", updatedAt: now, histo: [{ at: now, by: { uid: "c1" }, action: "Paiement effectué" }] });
    base.set("demandes/d2", { num: "LS-8", type: "carburant", updatedAt: now, histo: [{ at: now, by: { uid: "c1" }, action: "Validé : RAF" }] });
    const { suggestions } = await C.aidesActivites(req("c1", "CAISSE"));
    expect(suggestions.map((s) => s.code).sort()).toEqual(["CAI03", "TRE01"]);
    const paye = suggestions.find((s) => s.code === "CAI03");
    const prepa = suggestions.find((s) => s.code === "TRE01");
    const { id } = await C.enregistrerActivite(req("c1", "CAISSE", { code: "FIN01", champs: { reference: "FAUX" }, statut: "bloquee", motif: "Essai", resultat: "Paiement vérifié par moi", source: paye.source }));
    expect(base.get(`activites/${id}`)).toMatchObject({ code: "CAI03", statut: "terminee", etat: "soumise", application: paye.application, champs: { reference: "LS-9" } });
    await expect(C.enregistrerActivite(req("c1", "CAISSE", { code: "CAI03", statut: "terminee", resultat: "Encore une fois", source: paye.source }))).rejects.toThrow(/déjà/);
    await expect(C.enregistrerActivite(req("c1", "CAISSE", { code: "CAI03", statut: "terminee", resultat: "Inventé de toutes pièces", source: "caisse:x:1" }))).rejects.toThrow(/déjà/);
    const { id: b } = await C.enregistrerActivite(req("c1", "CAISSE", { code: "CAI03", statut: "terminee", resultat: "Préparation du dossier", source: prepa.source }));
    expect(base.get(`activites/${b}`).code).toBe("TRE01");
    await C.enregistrerActivite(req("c1", "CAISSE", { id: b, code: "CAI03", champs: { reference: "AUTRE" }, statut: "terminee", resultat: "Maintenant payé" }));
    expect(base.get(`activites/${b}`)).toMatchObject({ code: "TRE01", champs: { reference: "LS-8" } });
    expect((await C.aidesActivites(req("c1", "CAISSE"))).suggestions).toEqual([]);
  });
  it("ACT-02 : favoris par personne, sans résultat ; la journée précédente revient en brouillon", async () => {
    await C.enregistrerFavori(req("c1", "COURSIER", { code: "COU01", champs: { destination: "Banque", reference: "P9" }, resultat: "Remis" }));
    await expect(C.enregistrerFavori(req("c1", "COURSIER", { code: "COU01", champs: { destination: "Banque" } }))).rejects.toThrow(/existe/);
    const { favoris } = await C.aidesActivites(req("c1", "COURSIER"));
    expect(favoris).toHaveLength(1);
    expect(favoris[0].champs).toEqual({ destination: "Banque" });
    expect((await C.aidesActivites(req("c2", "COURSIER"))).favoris).toEqual([]);
    await C.retirerFavori(req("c1", "COURSIER", { id: favoris[0].id }));
    expect((await C.aidesActivites(req("c1", "COURSIER"))).favoris).toEqual([]);
    base.set("activites/v1", { uid: "c1", date: "2020-01-01", metier: "coursier", code: "COU01", champs: { destination: "Banque" }, resultat: "Remis" });
    expect((await C.aidesActivites(req("c1", "COURSIER"))).veille).toMatchObject({ date: "2020-01-01", brouillons: [{ code: "COU01" }] });
  });
  it("ACT-02 : activité commune : une ligne d'origine, une copie par participant, une seule décision, contestation possible", async () => {
    envoyer.mockClear();
    base.set("utilisateurs/c2", { nom: "KONE", poste: "COURSIER" });
    base.set("utilisateurs/c3", { nom: "BA", poste: "COURSIER" });
    base.set("caisse_config/personnel", { personnel: [{ nom: "KONE", poste: "COURSIER" }, { nom: "BA", poste: "COURSIER" }, { nom: "SANS TEL", poste: "CHAUFFEUR" }] });
    const reunion = { code: "COU08", champs: { objet: "Réunion de site" }, statut: "terminee", resultat: "Compte rendu remis", participants: ["KONE", "BA", "SANS TEL"] };
    const { id } = await C.enregistrerActivite(req("c1", "COURSIER", reunion));
    const o = base.get(`activites/${id}`);
    expect(o.participants.map((p) => p.nom)).toEqual(["KONE", "BA", "SANS TEL"]);
    expect(o.liees).toHaveLength(3);
    const [k, b] = o.liees;
    expect(base.get(`activites/${k}`)).toMatchObject({ uid: "c2", communeDe: id, etat: "soumise", resultat: "Compte rendu remis" });
    expect((await C.listerActivites(req("raf", "RAF"))).aValider.map((l) => l.id)).toEqual([id]);
    await expect(C.decisionActivite(req("raf", "RAF", { id: k, decision: "valider" }))).rejects.toThrow(/responsable/);
    await expect(C.enregistrerActivite(req("c2", "COURSIER", { ...reunion, id: k, resultat: "Je change le résultat" }))).rejects.toThrow(/commune/);
    await C.contesterParticipation(req("c3", "COURSIER", { id: b, motif: "J'étais à la banque" }));
    expect(base.get(`activites/${b}`).etat).toBe("contestee");
    expect(base.get(`activites/${id}`).participants.map((p) => p.nom)).toEqual(["KONE", "SANS TEL"]);
    await C.enregistrerActivite(req("c1", "COURSIER", { ...reunion, id, resultat: "Compte rendu corrigé" }));
    expect(base.get(`activites/${k}`).resultat).toBe("Compte rendu corrigé");
    await C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }));
    expect(base.get(`activites/${k}`).etat).toBe("validee");
    expect(base.get(`activites/${b}`).etat).toBe("contestee");
    await expect(C.contesterParticipation(req("c2", "COURSIER", { id: k, motif: "Trop tard pour moi" }))).rejects.toThrow(/décidée/);
  });
  it("ACT-02 : un participant en repos bloque l'envoi, rien n'est écrit", async () => {
    const { horloge } = await import("./shared/pointage/index.js");
    base.set("caisse_config/personnel", { personnel: [{ nom: "KONE", poste: "COURSIER" }] });
    base.set("pointage_equipes/tous", { membres: [{ nom: "KONE", cle: "k" }] });
    base.set(`pointage_jours/${horloge(Date.now()).date}_k`, { situation: "malade" });
    await expect(C.enregistrerActivite(req("c1", "COURSIER", { ...ligne, participants: ["KONE"] }))).rejects.toThrow(/KONE/);
    expect([...base.keys()].filter((k) => k.startsWith("activites/"))).toEqual([]);
  });
  it("rappels des tâches en retard : personne et responsable, une seule fois par jour ; une tâche réalisée se tait", async () => {
    envoyer.mockClear();
    const t = { titre: "Livrer le gravier", echeance: "2026-11-02", uid: "e", nom: "KONE", par: { uid: "r", nom: "R" }, histo: [] };
    base.set("activites_taches/t1", { ...t, etat: "prise" });
    base.set("activites_taches/t2", { ...t, etat: "realisee" });
    const now = Date.parse("2026-11-03T08:00:00Z");
    expect(await tournerRappelsTaches(now)).toEqual({ taches: 1, veille: 0, direction: 0 });
    expect(envoyer.mock.calls.map((c) => c[0])).toEqual([["e"], ["r"]]);
    expect(envoyer.mock.calls[1][1].corps).toMatch(/KONE/);
    expect(base.get("activites_taches/t1").relanceLe).toBe("2026-11-03");
    expect(await tournerRappelsTaches(now)).toEqual({ taches: 0, veille: 0, direction: 0 });
  });
  it("rappel la veille de l'échéance : à la personne, sans son responsable, une seule fois", async () => {
    envoyer.mockClear();
    base.set("activites_taches/t1", { titre: "Livrer le gravier", echeance: "2026-11-04", etat: "prise", uid: "e", nom: "KONE", par: { uid: "r", nom: "R" }, at: Date.parse("2026-11-01T10:00:00Z"), histo: [] });
    const now = Date.parse("2026-11-03T08:00:00Z");
    expect(await tournerRappelsTaches(now)).toEqual({ taches: 0, veille: 1, direction: 0 });
    expect(envoyer.mock.calls.map((c) => c[0])).toEqual([["e"]]);
    expect(await tournerRappelsTaches(now)).toEqual({ taches: 0, veille: 0, direction: 0 });
  });
  it("modifier l'échéance : l'auteur ou la Direction, personne prévenue ; les rappels suivent la nouvelle date", async () => {
    envoyer.mockClear();
    base.set("activites_taches/t1", { titre: "Livrer le gravier", echeance: "2020-01-01", etat: "prise", uid: "e", nom: "KONE", par: { uid: "r", nom: "R" }, alerteDirection: "2020-02-01", histo: [] });
    const v = { id: "t1", echeance: "2099-01-01", motif: "Pièce attendue" };
    await expect(C.modifierEcheanceTache(req("e", "SUP", v))).rejects.toMatchObject({ code: "permission-denied" });
    await C.modifierEcheanceTache(req("r", "SUP", v));
    expect(base.get("activites_taches/t1")).toMatchObject({ echeance: "2099-01-01", echeanceInitiale: "2020-01-01", alerteDirection: null });
    expect(envoyer.mock.calls[0][0]).toEqual(["e"]);
    expect(await tournerRappelsTaches()).toEqual({ taches: 0, veille: 0, direction: 0 });
    await C.modifierEcheanceTache(req("dg", "DG", { ...v, echeance: "2099-02-01" }));
    expect(envoyer.mock.calls.at(-1)[0]).toEqual(["e", "r"]);
    expect(envoyer.mock.calls.at(-1)[1].corps).toMatch(/par DG/);
    await C.agirTache(req("dg", "DG", { id: "t1", action: "annuler", motif: "Plus utile" }));
    expect(envoyer.mock.calls.at(-1)[0]).toEqual(["e", "r"]);
    base.get("activites_taches/t1").etat = "prise";
    await C.agirTache(req("r", "SUP", { id: "t1", action: "annuler", motif: "Plus utile" }));
    expect(envoyer.mock.calls.at(-1)[0]).toEqual(["e"]);
    expect(base.get("activites_taches/t1")).toMatchObject({ echeance: "2099-02-01", echeanceInitiale: "2020-01-01" });
  });
  it("la Direction liste les tâches à faire des autres responsables ; les autres non", async () => {
    const t = { titre: "Livrer le gravier", echeance: "2099-01-01", uid: "e", nom: "KONE", par: { uid: "r", nom: "R" }, at: Date.now(), histo: [] };
    base.set("activites_taches/t1", { ...t, etat: "prise" });
    base.set("activites_taches/t2", { ...t, etat: "realisee" });
    base.set("activites_taches/t3", { ...t, etat: "bloquee", par: { uid: "dg", nom: "DG" } });
    const l = await C.listerTaches(req("dg", "DG"));
    expect(l.toutes.map((x) => x.id)).toEqual(["t1", "t2"]); // les réalisées aussi, pour les valider (04/11/2026)
    expect(l.affectees.map((x) => x.id)).toEqual(["t3"]);
    expect((await C.listerTaches(req("r", "SUP"))).toutes).toEqual([]);
  });
  it("Valider : le responsable qui a affecté la tâche ou la Direction, même après l'échéance ; pas la personne", async () => {
    const t = { titre: "Livrer le gravier", echeance: "2020-01-01", uid: "e", nom: "KONE", par: { uid: "r", nom: "R" }, at: Date.now(), histo: [], etat: "affectee" };
    base.set("activites_taches/v1", t);
    await expect(C.agirTache(req("e", "SUP", { id: "v1", action: "valider" }))).rejects.toMatchObject({ code: "permission-denied" });
    await C.agirTache(req("r", "SUP", { id: "v1", action: "valider", motif: "Fait sur place" }));
    expect(base.get("activites_taches/v1")).toMatchObject({ etat: "validee", validationDirecte: { avant: "affectee", note: "Fait sur place", par: { uid: "r" } } });
    expect(base.get("activites_taches/v1").validationDirecte.enRetardDe).toBeGreaterThan(0);
    await expect(C.agirTache(req("dg", "DG", { id: "v1", action: "valider" }))).rejects.toThrow(/close/);
  });
  it("alerte à la Direction : comptes DG actifs, une seule fois par tâche", async () => {
    envoyer.mockClear();
    base.set("utilisateurs/dg1", { roleCaisse: "DG" });
    base.set("utilisateurs/dg2", { roleCaisse: "DG", actif: false });
    base.set("utilisateurs/raf", { roleCaisse: "RAF" });
    base.set("activites_taches/t1", { titre: "Livrer le gravier", echeance: "2026-10-16", etat: "prise", uid: "e", nom: "KONE", par: { uid: "r", nom: "R" }, histo: [] });
    const now = Date.parse("2026-11-03T08:00:00Z");
    expect(await tournerRappelsTaches(now)).toEqual({ taches: 0, veille: 0, direction: 1 });
    expect(envoyer.mock.calls.map((c) => c[0])).toEqual([["dg1"]]);
    expect(envoyer.mock.calls[0][1].corps).toMatch(/KONE.*18 j/);
    expect(await tournerRappelsTaches(Date.parse("2026-11-06T08:00:00Z"))).toMatchObject({ direction: 0 });
  });
  it("la RAF ne valide pas sa propre ligne ; la Direction le peut", async () => {
    const { id } = await C.enregistrerActivite(req("raf", "RAF", { code: "TRE01", statut: "en_cours", resultat: "Lot préparé, non payé" }));
    await expect(C.decisionActivite(req("raf", "RAF", { id, decision: "valider" }))).rejects.toThrow(/propre/);
    await C.decisionActivite(req("dg", "DG", { id, decision: "valider" }));
    expect(base.get(`activites/${id}`).etat).toBe("validee");
  });
});
