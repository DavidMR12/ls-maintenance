// =============================================================
// Export journalier pour l'onglet « SAISIE CAISSE » du tableau de bord « Tableau de bord caisse – suivi
// dépense/ration » (demande du SAF du 29/10/2026, modèle LS_TABLEAU_DE_BORD_CAISSE_SEPTEMBRE_2026.xlsx).
// Une ligne par sortie d'argent (paiement complet ou acompte), 22 colonnes = colonnes B à W de l'onglet, sans
// titre ni total ; valeurs identiques, lettre pour lettre, à l'onglet « LISTES » (listes-tableau-de-bord.json).
// Logique pure : la liste des sorties vient des mouvements de caisse du jour (type « paiement »).
// =============================================================
import { aJustificatif, aRecuPaiement } from "./permissions.js";
import { acomptesDe } from "./acomptes.js";
import REF from "./listes-tableau-de-bord.json"; // utilisé seulement par l'application et les tests

export const COLONNES_SAISIE = ["Date", "Nature", "Service", "Site / Siège", "Poste (tableau de bord)", "Catégorie détaillée",
  "Type (détail)", "Rattaché à", "Libellé / Motif", "Camion", "Personnel / Bénéficiaire", "Montant (FCFA)", "Frais transfert (FCFA)",
  "Total (auto)", "Mode paiement", "N° chèque / Réf.", "Justificatif", "Payeur", "Validé par", "Fournisseur", "Observations", "Pièce reçu"];

const sansAccent = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
/** Valeur de la liste du tableau qui correspond (sans casse ni accent), sinon la valeur telle quelle */
const dansListe = (v, liste) => liste.find((x) => sansAccent(x) === sansAccent(v)) ?? v;

// Sites de l'application → onglet LISTES (les autres restent tels quels)
const SITES_TDB = { "PFO Grand-Béréby": "PFO GRAND BEREBY", "Kasséré-Tongon": "Kasséré-Tongon", "Gabiadji": "Gabiadji", "Siège LS": "Siège LS" };
export const siteTdb = (site) => SITES_TDB[site] || dansListe(site, REF.sites);

const SERVICES_TDB = ["Opération", "Maintenance", "HSE", "Administration", "Comptabilité"];
export const serviceTdb = (s) => dansListe(s, SERVICES_TDB);
export const rattacheTdb = (service) => dansListe(sansAccent(serviceTdb(service)), REF.rattaches);

export const modeTdb = (mode) => (/mobile|wave/i.test(String(mode)) ? "Mobile money" : dansListe(mode, REF.modes));

// Payeurs et valideurs : premier mot du nom (ex. « KONE TILOKENI » → « KONE »), avec les cas particuliers du tableau
export function payeurTdb(nom) {
  const n = sansAccent(nom);
  if (/SOULAMA/.test(n)) return "MME SOULAMA";
  return REF.payeurs.find((p) => n.split(/\s+/).includes(p)) || String(nom || "");
}
export function valideurTdb(nom) {
  const n = sansAccent(nom);
  if (/SOULAMA/.test(n)) return "MME SOULAMA";
  if (/TANO/.test(n)) return "MISS TANO";
  if (/ANOMAN|BORIS/.test(n)) return "BORIS ANOMAN";
  if (/TRAORE IBRAHIMA/.test(n)) return "TRAORE IBRAHIMA";
  if (/TILOKENI/.test(n)) return "KONE TILOKENI";
  if (/BOUANDZI|LOIC/.test(n)) return "LOIC";
  if (/ANKRA/.test(n)) return "ANKRA HSE";
  if (/ZIGRE/.test(n)) return "ZIGRE MARC";
  if (/OUATTARA/.test(n)) return "OUATTARA";
  if (/KOFFI/.test(n)) return "KOFFI";
  return String(nom || "");
}

/** Poste, catégorie, type (détail) d'une nature de demande, selon le service (poste choisi dans l'onglet du service) */
const TABLE = {
  route: ["Péages + pesées + route", "Péages / pesées / pont-bascule", "Frais de route"],
  transport: ["Personnel roulant (chauffeurs)", "Déplacement chauffeur", "Déplacement chauffeur"],
  carburant: ["Gasoil", "Carburant", "carburant"],
  pieces: ["Pièces détachées / réparations", "Maintenance Corrective", "pièces détachées"],
  pneu: ["Pneumatiques", "Maintenance Pneumatique", "pneu"],
  mo: ["Prestations garage externe", "Prestations garage externe", "M.O Mecanique"],
  prestation: ["Prestations garage externe", "Prestations garage externe", "M.O Mecanique"],
  mission: ["Frais de mission", "Frais de mission", "Frais de mission"],
  loyer: { Administration: ["Loyers & charges locatives", "Loyer", "loyer"], Comptabilité: ["Loyers & charges locatives", "Loyer", "loyer"], "*": ["Logement / hébergement", "Loyer", "loyer"] },
  admin: null,
  fourn: { Maintenance: ["Lubrifiants / filtres / consommables", "Matériel Maintenance", "Fourniture de MAINTENANCE"], "*": ["Fournitures de bureau", "Fournitures de bureau", "Fourniture bureau"] },
  salaire: ["Masse salariale", "Salaire", "salaire"],
  heures_sup: ["Heures supplémentaires / primes", "Heures supplémentaires / primes", "HEURE SUPPLEMENTAIRE"],
  repas: { Administration: ["Reception", "Frais de restauration bureau", "Frais de Restauration"], Maintenance: ["Reception", "Frais de restauration bureau", "Frais de Restauration"], "*": ["Ration personnel administratif", "Ration / restauration", "Personnel"] },
  avance: ["Avance sur salaire", "Avance sur salaire", "AVANCE SUR SALAIRE"],
  sante: { HSE: ["Frais médicaux", "Soins médicaux", "soins médicaux"], "*": null },
};
/** Poste de dépense HSE (module HSE, 04/11/2026) → [poste, catégorie, type] des listes du tableau de bord */
const POSTES_HSE_TDB = {
  "EPI / équipements de protection": ["EPI / équipements de protection", "EPI / équipements de protection", "EPI"],
  "Visites médicales / aptitude": ["Visites médicales / aptitude", "Visites médicales / aptitude", "visite médicale"],
  "Formation & sensibilisation sécurité": ["Formation & sensibilisation sécurité", "Formation & sensibilisation sécurité", "formation"],
  "Matériel sécurité (extincteurs, trousses, signalisation)": ["Matériel sécurité (extincteurs, trousses, signalisation)", "Matériel sécurité (extincteurs, trousses, signalisation)", "équipement"],
  "Audits & certifications HSE": ["Audits & certifications HSE", "Divers HSE", "autre"],
  "Divers HSE": ["Divers HSE", "Divers HSE", "autre"],
  "Logement / hébergement": ["Logement / hébergement", "Hébergement / hôtel", "hôtel"],
  "Heures supplémentaires / primes": ["Heures supplémentaires / primes", "Heures supplémentaires / primes", "HEURE SUPPLEMENTAIRE"],
  "Per diem / déplacement": ["Per diem / déplacement", "Per diem mission", "per diem"],
  "Frais de mission": ["Frais de mission", "Frais de mission", "Frais de mission"],
};
/** Repli par service (nature inconnue, ou poste absent de l'onglet du service) */
const DIVERS = {
  Opération: ["Per diem / déplacement", "divers opération", "autre"], HSE: ["Divers HSE", "Divers HSE", "autre"],
  Maintenance: ["Divers maintenance", "Matériel Maintenance", "autre"], Administration: ["Divers administratifs", "Divers administratifs", "autre"],
  Comptabilité: ["Divers administratifs", "Divers administratifs", "autre"],
};
const TYPES_POSTE_RATION = ["Chauffeur", "Maintenancier", "Superviseur", "Pneumaticien", "Mecanicien", "Graisseur", "Bacheur", "Technicien"];

/** { nature, poste, categorie, type, verifier } : `verifier` = poste repris par défaut (à contrôler) */
export function classementTdb(d) {
  const service = serviceTdb(d.service);
  const postesService = REF.postes[service] || [];
  const k = d.type;
  const lignes = Array.isArray(d.lignes) ? d.lignes : [];
  if (k === "ration" || (k === "transport_admin" && lignes.length && lignes.every((l) => /ration/i.test(l.nature || "")))) {
    if (service === "Opération" && k === "ration") {
      const postes = [...new Set(lignes.map((l) => dansListe(l.poste, TYPES_POSTE_RATION)).filter((p) => TYPES_POSTE_RATION.includes(p)))];
      return { nature: "Ration", poste: "Ration / restauration", categorie: "Ration / restauration", type: postes.length === 1 ? postes[0] : "ration", verifier: false };
    }
    return { nature: "Ration", poste: "Ration personnel administratif", categorie: "Ration / restauration", type: "Personnel", verifier: false };
  }
  if (k === "transport_admin") return { nature: "Dépense", ...trio(["transport ", "transport", "transport"], service, postesService) };
  // Module HSE : le poste de dépense choisi l'emporte (poste ajouté par l'administrateur : « Divers HSE », à vérifier)
  if (service === "HSE" && d.posteHse) {
    const p = POSTES_HSE_TDB[d.posteHse] || (postesService.includes(d.posteHse) ? [d.posteHse, "Divers HSE", "autre"] : null);
    return { nature: "Dépense", ...trio(p, service, postesService) };
  }
  const t = TABLE[k];
  const choix = t && !Array.isArray(t) ? (t[service] !== undefined ? t[service] : t["*"]) : t;
  return { nature: "Dépense", ...trio(choix, service, postesService) };
}
function trio(choix, service, postesService) {
  if (choix && postesService.includes(choix[0])) return { poste: choix[0], categorie: choix[1], type: choix[2], verifier: false };
  const [poste, categorie, type] = DIVERS[service] || DIVERS.Opération;
  return { poste, categorie, type, verifier: true };
}

const jourFr = (ms) => { const d = new Date(ms); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`; };
const entier = (n) => Math.round(Number(n) || 0);
const formatF = (n) => `${entier(n).toLocaleString("fr-FR").replace(/ | /g, " ")} F`;
const propre = (s) => String(s ?? "").replace(/[\t\r\n]+/g, " ").trim();

/** Validé par : la dernière validation avant la validation finale (RAF, N1, M. Boris…), sinon la validation finale */
export function valideurDe(d) {
  const faits = (d.circuit || []).filter((e) => e.fait?.by?.nom);
  const avantFinale = faits.filter((e) => !e.finale);
  const e = (avantFinale.length ? avantFinale : faits).at(-1);
  return e ? valideurTdb(e.fait.by.nom) : "";
}

/**
 * Ligne de l'onglet SAISIE CAISSE pour un mouvement « paiement » `m` (montant négatif) de la demande `d`.
 * Acompte (note « Acompte n° N », ou paiement du reste après acomptes) : montant du jour seulement, libellé « Acompte
 * (paiement partiel) » ou « Solde », observations = total de la demande et acomptes déjà versés.
 */
export function ligneSaisie(m, d) {
  const montantJour = Math.abs(entier(m.montant));
  const acomptes = acomptesDe(d);
  const nAcompte = Number((String(m.note || "").match(/Acompte n° (\d+)/) || [])[1]) || 0;
  const reste = /reste/i.test(String(m.note || ""));
  const acompte = nAcompte ? acomptes[nAcompte - 1] : reste ? acomptes.at(-1) : null;
  const partiel = !!(nAcompte || reste);
  const solde = partiel && (reste || acompte?.solde === true || (d.paiement && nAcompte === acomptes.length));
  const c = classementTdb(d);
  const libelle = propre(d.objet || d.lignes?.[0]?.lib || "");
  const avant = partiel ? acomptes.slice(0, Math.max(0, (nAcompte || acomptes.length) - 1)) : [];
  const obs = [
    partiel && `Total de la demande ${formatF(d.total)} ; acomptes déjà versés : ${avant.length ? avant.map((a) => `${formatF(a.montant)} le ${jourFr(a.at)}`).join(", ") : "aucun"}`,
    propre(d.obs), d.num, c.verifier && "Poste à vérifier",
  ].filter(Boolean).join(" · ");
  const montant = partiel ? montantJour : entier(d.montant ?? montantJour - entier(d.frais));
  const frais = partiel ? 0 : entier(d.frais);
  const payeur = acompte?.by?.nom || d.paiement?.by?.nom || m.par?.nom || "";
  return [
    jourFr(m.at), c.nature, serviceTdb(d.service), siteTdb(String(d.site || "").split(",")[0].trim()), c.poste, c.categorie, c.type,
    rattacheTdb(d.service), partiel ? `${libelle} – ${solde ? "Solde" : "Acompte (paiement partiel)"}` : libelle,
    propre(d.camion), propre(d.benef), montant, frais, montant + frais, modeTdb(acompte?.mode || d.paiement?.mode || d.mode),
    propre(acompte?.ref || d.paiement?.ref || ""), aJustificatif(d) ? "Oui" : "Non", payeurTdb(payeur), valideurDe(d),
    propre(d.fournisseur), obs, aRecuPaiement(d) ? "Oui" : "Non",
  ];
}

/** Lignes du jour : mouvements « paiement » rattachés à une demande, dans l'ordre chronologique */
export function lignesSaisieCaisse(ops) {
  return (ops || []).filter((o) => o.type === "paiement" && o.d && Number(o.montant) < 0)
    .sort((a, b) => (a.at || 0) - (b.at || 0)).map((o) => ligneSaisie(o, o.d));
}
/** Texte à coller dans Excel (tabulations, sans en-tête) */
export const texteSaisie = (lignes) => lignes.map((l) => l.map((v) => (typeof v === "number" ? String(v) : propre(v))).join("\t")).join("\r\n");
