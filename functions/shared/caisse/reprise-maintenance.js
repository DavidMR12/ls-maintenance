// Reprise automatique des achats du module Maintenance dans la Caisse (réponse du SAF, 14/10/2026) :
// « voir toutes les demandes de Maintenance en Caisse, afin d'éviter les doublons, et que la Caisse
// valide le paiement après validation du responsable Maintenance ».
//
// Chaque achat saisi dans la Maintenance (achat hors stock, pièce reçue avec prix, pièce achetée
// directement) a sa demande dans la Caisse, d'identifiant fixe `mnt-{id de la saisie}` (jamais deux fois).
// Première étape du circuit : l'accord du responsable maintenance, donné seulement dans le module
// Maintenance (Contrôle) ; ensuite les étapes habituelles du palier (RAF, Direction), puis le paiement.
// La demande suit la saisie tant que cet accord n'est pas donné ; ensuite elle vit dans la Caisse.
import { palierPour, etapesDuPalier, avecValidationFinale } from "./circuit.js";
import { calculerTotaux } from "./montants.js";
import { typeDe, POUR_STOCK, nettoyerSites, achatsRepetes, JOURS_REPETITION } from "./controles.js";
import { moisDe } from "./outils.js";
import { etatDe, libelleEtat } from "./etat.js";
import { ORIGINE_MAINTENANCE, estRepriseMaintenance } from "./permissions.js";

/** Saisies reprises : celles du 15/10/2026 et après (les plus anciennes ont suivi l'ancien circuit) */
export const REPRISE_DEPUIS = "2026-10-15";

export const idDemandeMaintenance = (idSaisie) => `mnt-${idSaisie}`;

const LIBELLES_SAISIE = {
  achat: "Achat hors stock",
  piece_recue: "Pièce reçue (entrée en stock)",
  piece_changee: "Pièce achetée directement",
};

/** Date en millisecondes : texte ISO, nombre, Timestamp ou { seconds } */
export function msDe(t) {
  if (t == null || t === "") return 0;
  if (typeof t === "number") return t;
  if (typeof t === "string") return Date.parse(t) || 0;
  if (typeof t.toMillis === "function") return t.toMillis();
  if (typeof t.seconds === "number") return t.seconds * 1000;
  if (typeof t._seconds === "number") return t._seconds * 1000;
  return 0;
}
/** Jour AAAA-MM-JJ (Abidjan = UTC) */
const jourDe = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : "");
const court = (nom) => String(nom || "").split(" (")[0].trim();
const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Saisie de la Maintenance qui demande un paiement : achat avec un montant */
export function estAchatMaintenance(e) {
  if (!e || !((Number(e.montant) || 0) > 0)) return false;
  return e.type === "achat" || e.type === "piece_recue" || (e.type === "piece_changee" && e.provenance === "achat_direct");
}

/** Saisie à reprendre : achat saisi depuis la mise en service de la reprise */
export const aReprendre = (e) => estAchatMaintenance(e) && jourDe(msDe(e.ts)) >= REPRISE_DEPUIS;

/** Décision du responsable maintenance sur la saisie : { etat: attente | validee | rejetee, par, le, motif } */
export function validationMaintenance(e) {
  const sortie = e?.type === "piece_changee";
  const v = sortie ? e.validation : e?.validation_achat;
  return {
    etat: v === "validee" ? "validee" : v === "rejetee" ? "rejetee" : "attente",
    par: court(sortie ? e.validatedBy : e?.achat_valide_par),
    le: msDe(sortie ? e.validatedAt : e?.achat_valide_le),
    motif: texte(sortie ? e.motif_refus : e?.achat_motif_refus, 300),
  };
}

/** Mode de paiement de la Caisse correspondant à celui choisi dans la Maintenance */
export function modeCaisse(mode, modes = []) {
  const m = String(mode || "");
  const cherche = (re) => modes.find((x) => re.test(x));
  if (/esp[eè]ces/i.test(m)) return cherche(/esp[eè]ces/i) || modes[0] || "";
  if (/ch[eè]que/i.test(m)) return cherche(/ch[eè]que/i) || modes[0] || "";
  if (/virement/i.test(m)) return cherche(/virement/i) || modes[0] || "";
  // Wave et autres mobile money ; rien de choisi : premier mode de la caisse (Wave)
  return cherche(/mobile|wave/i) || modes[0] || "";
}

/** Origine de la demande : la saisie de la Maintenance (affichée dans la fiche) */
function origineDe(e, idSaisie) {
  return {
    module: ORIGINE_MAINTENANCE, id: idSaisie, type: e.type, typeNom: LIBELLES_SAISIE[e.type] || e.type,
    maintenancier: court(e.maintenancier), saisieLe: msDe(e.ts), photo: e.photoURL || "",
    payePar: court(e.paye_par), modeMaintenance: texte(e.mode_paiement, 40), description: texte(e.description, 300),
    ot: e.ot_numero || "",
  };
}

const ETAPE_MAINTENANCE = {
  label: "Accord responsable maintenance (module Maintenance)", roles: ["TECH"], niveau: "Resp. maintenance", maintenance: true, fait: null,
};

/** Champs de la demande calculés à partir de la saisie (sans numéro, historique ni décision) */
function champsDepuisSaisie(e, idSaisie, config) {
  const t = typeDe("pieces", config);
  const qte = Number(e.quantite) > 0 ? Number(e.quantite) : 1;
  const montant = Math.round(Number(e.montant) || 0);
  const engin = texte(e.camion, 40).toUpperCase() || POUR_STOCK;
  const nom = texte(e.piece, 120) || LIBELLES_SAISIE[e.type] || "Achat";
  const lignes = [{
    lib: `${qte} × ${nom}${e.description ? ` · ${texte(e.description, 120)}` : ""}`, mt: montant, engin,
    piece: { fam: "", nom, pos: "", spec: "", ref: "", qual: "", qte, pu: Math.round(montant / qte), engin },
  }];
  const mode = modeCaisse(e.mode_paiement, config.modes || []);
  const { frais, total } = calculerTotaux(lignes, mode, config.fraisPct);
  const palier = palierPour(total, config.seuils);
  const sites = nettoyerSites([e.site || e.stock_site]);
  const date = jourDe(msDe(e.ts));
  return {
    type: "pieces", typeNom: t.nom, poste: t.poste, service: "Maintenance",
    sites, site: sites.join(", "), date, mois: moisDe(date),
    objet: `${LIBELLES_SAISIE[e.type] || "Achat"} : ${nom}`,
    camions: [engin], camion: engin, lignes, montant, frais, total, mode,
    // Bénéficiaire des fonds : la personne qui a avancé l'argent, sinon le fournisseur
    benef: court(e.paye_par) || texte(e.fournisseur, 120), groupe: [], beneficiaires: [], wave: "",
    executant: "", executantNom: "", obs: "", modele: "", fournisseur: texte(e.fournisseur, 120), cause: "", devis: "",
    palier: palier.nom,
    proformas: [], sansProforma: true, motifSansProforma: "Achat saisi dans le module Maintenance (pièce jointe à la saisie)",
    origine: origineDe(e, idSaisie),
  };
}

const circuitDe = (total, config) => avecValidationFinale(
  [{ ...ETAPE_MAINTENANCE }, ...etapesDuPalier(palierPour(total, config.seuils)).map((x) => ({ label: x.label, roles: x.roles, fait: null }))]);

const histo = (nom, at, action, note = "") => ({ at, by: { uid: null, nom }, action, note });

/** Décision du responsable maintenance appliquée à une demande encore à la première étape */
function appliquerDecision(d, v, now) {
  if (d.statut !== "attente" || d.etape > 0 || v.etat === "attente") return d;
  const at = v.le || now;
  const par = v.par || "Responsable maintenance";
  if (v.etat === "rejetee") {
    const motif = v.motif || "Refusé dans le module Maintenance";
    return { ...d, statut: "refuse", refus: { at, by: { uid: null, nom: par }, motif, maintenance: true },
      histo: [...d.histo, histo(par, at, "Refusée dans le module Maintenance", motif)], updatedAt: now };
  }
  const circuit = d.circuit.map((x, i) => (i === 0 ? { ...x, fait: { at, by: { uid: null, nom: par }, note: "Validé dans le module Maintenance" } } : x));
  const fin = circuit.length === 1;
  return {
    ...d, circuit, etape: fin ? 0 : 1, statut: fin ? "valide" : "attente", updatedAt: now,
    histo: [...d.histo, histo(par, at, `Validé : ${circuit[0].label}`)],
  };
}

/** Écriture JSON stable (clés triées) pour comparer deux versions d'une demande */
export function stable(o) {
  if (Array.isArray(o)) return `[${o.map(stable).join(",")}]`;
  if (o && typeof o === "object") return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  return JSON.stringify(o ?? null);
}
const pareil = (a, b) => {
  const sans = (d) => { const { updatedAt, etat, ...r } = d || {}; return r; };
  return stable(sans(a)) === stable(sans(b));
};

/**
 * Demande à écrire pour une saisie de la Maintenance.
 * @param e  la saisie (null si elle a été supprimée) ; @param d  la demande existante (ou null)
 * @returns null (rien à faire) | { creer: true, demande } (numéro à attribuer) | { demande }
 */
/** Achat répété (90 jours) : signalé avec le motif saisi dans la Maintenance (la saisie est déjà faite, pas de blocage) */
function repetitionReprise(champs, e, idSaisie, autres) {
  const achats = achatsRepetes({ ...champs, id: idDemandeMaintenance(idSaisie) }, autres);
  return achats.length ? { jours: JOURS_REPETITION, motif: texte(e.motif_repetition, 300), achats } : null;
}

export function synchroniserDemande(e, d, { idSaisie, config, now, demandeurUid = null, autres = [] }) {
  if (!d) {
    if (!aReprendre(e)) return null;
    const v = validationMaintenance(e);
    if (v.etat === "rejetee") return null; // refusée avant d'arriver dans la Caisse
    const champs = champsDepuisSaisie(e, idSaisie, config);
    champs.repetition = repetitionReprise(champs, e, idSaisie, autres);
    const auteur = champs.origine.maintenancier;
    const base = {
      ...champs, num: "", photos: [], circuit: circuitDe(champs.total, config), etape: 0, statut: "attente", refus: null,
      demandeur: { uid: demandeurUid, nom: auteur },
      paiement: null, recuPaiement: null, justificatif: null, annulation: null,
      createdAt: now, updatedAt: now,
      histo: [histo(auteur, now, "Reprise automatique du module Maintenance", `${champs.origine.typeNom} saisi par ${auteur}`)],
    };
    return { creer: true, demande: appliquerDecision(base, v, now) };
  }
  if (!estRepriseMaintenance(d)) return null;
  const ouverte = !d.paiement && (d.statut === "attente" || d.statut === "valide");
  // Saisie supprimée, ou qui n'est plus un achat : la demande non payée est annulée
  if (!estAchatMaintenance(e)) {
    if (!ouverte) return null;
    const motif = e ? "La saisie de la Maintenance n'est plus un achat" : "Saisie supprimée dans le module Maintenance";
    return { demande: { ...d, statut: "annule", annulation: { at: now, by: { uid: null, nom: "Module Maintenance" }, motif },
      histo: [...(d.histo || []), histo("Module Maintenance", now, "Annulée", motif)], updatedAt: now } };
  }
  let n;
  if (d.statut === "attente" && !d.etape) {
    // Pas encore d'accord du responsable maintenance : la demande suit la saisie
    const champs = champsDepuisSaisie(e, idSaisie, config);
    champs.repetition = repetitionReprise(champs, e, idSaisie, autres);
    n = { ...d, ...champs, circuit: circuitDe(champs.total, config),
      demandeur: d.demandeur?.uid ? d.demandeur : { uid: demandeurUid, nom: champs.origine.maintenancier } };
    if (!pareil(n, d)) n.histo = [...(d.histo || []), histo("Module Maintenance", now, "Mise à jour depuis la saisie de la Maintenance")];
    n = appliquerDecision(n, validationMaintenance(e), now);
  } else {
    // Ensuite la demande vit dans la Caisse : seule la pièce jointe de la saisie est suivie
    n = { ...d, origine: { ...d.origine, photo: e.photoURL || "" } };
  }
  if (pareil(n, d)) return null;
  return { demande: { ...n, updatedAt: now } };
}

/** Résumé recopié dans la saisie de la Maintenance (`caisse`) pour afficher où en est le paiement */
export const resumePourMaintenance = (id, d) => ({ id, num: d.num || "", etat: etatDe(d), libelle: libelleEtat(d) });
