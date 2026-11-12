// Lignes du détail des montants selon la demande (demandes du SAF du 13/10/2026) :
//  - rations : date, chauffeur, immatriculation, montant ; alerte si un chauffeur a déjà une ration ce jour-là
//    ou si un camion est déjà rattaché à un autre chauffeur ce jour-là ;
//  - transport / ration du personnel administratif : date, bénéficiaire, nature (transport ou ration), montant ;
//  - demandes du service Maintenance : immatriculation sur chaque ligne (pièces comprises), entre le libellé
//    et le montant.
// Les camions de la demande (`camions`) et les bénéficiaires des rations se déduisent des lignes.
// Demande du SAF du 14/10/2026 (v2) : ration = nom, poste (Superviseur, Maintenancier, Chauffeur, Autre à préciser ;
// liste complétée par l'administrateur : `config.postesRation`), immatriculation, montant — tous obligatoires.
import { formatDate, norm } from "./outils.js";
import { waveValide } from "./groupe.js";

// Demande de la comptabilité du 10/11/2026 : chaque ligne de ration porte le numéro Wave de la personne qui
// reçoit le transfert ; obligatoire (10 chiffres) sur chaque ligne, quel que soit le mode de paiement (David, 10/11/2026).
const chiffresWave = (w) => String(w || "").replace(/\D/g, "").slice(0, 13);

/** Dernier numéro Wave connu par personne (clé = nom normalisé), tiré des lignes de ration et des paiements groupés */
export function derniersWaves(demandes) {
  const vus = new Map();
  const ajouter = (nom, wave, at) => {
    const k = norm(nom).toUpperCase().trim();
    if (!k || !waveValide(wave)) return;
    const deja = vus.get(k);
    if (!deja || at >= deja.at) vus.set(k, { wave: chiffresWave(wave), at });
  };
  (demandes || []).forEach((d) => {
    const at = Number(d?.createdAt) || 0;
    (d?.lignes || []).forEach((l) => l?.wave && ajouter(l.benef, l.wave, at));
    (d?.groupe || []).forEach((p) => p?.wave && ajouter(p.nom, p.wave, at));
  });
  return new Map([...vus].map(([k, v]) => [k, v.wave]));
}
export const cleWave = (nom) => norm(nom).toUpperCase().trim();

/** Cas sans camion des rations (mêmes valeurs que CAS_SANS_CAMION de controles.js) */
const SANS_CAMION = ["PAS DE CAMION", "MALADE"];

export const TYPE_TRANSPORT_ADMIN = "transport_admin";
export const POSTES_RATION_DEFAUT = ["Superviseur", "Maintenancier", "Chauffeur"];
/** Postes proposés pour les rations (liste de l'administrateur, sinon la liste de départ) */
export const postesRation = (config) => (Array.isArray(config?.postesRation) && config.postesRation.length ? config.postesRation : POSTES_RATION_DEFAUT);
export const NATURES_ADMIN = ["Transport", "Ration"];
const PIECES = ["pieces", "pneu"];

/** Forme des lignes : ration | route | admin | pieces | maintenance (libellé + immatriculation) | simple */
export function sorteLignes(v) {
  if (v?.type === "ration") return "ration";
  // Frais de route (David, 10/11/2026) : gérés comme les rations, une ligne par trajet (péages et corridors propres à chaque trajet)
  if (v?.type === "route") return "route";
  if (v?.type === TYPE_TRANSPORT_ADMIN) return "admin";
  if (PIECES.includes(v?.type)) return "pieces";
  if (v?.service === "Maintenance") return "maintenance";
  return "simple";
}

/** Les camions de la demande se déduisent-ils des lignes ? */
export const enginsParLigne = (v) => ["ration", "route", "pieces", "maintenance"].includes(sorteLignes(v));

/** Immatriculation d'une ligne (pièce ou ligne simple) */
export const enginDeLigne = (l) => String(l?.engin || l?.piece?.engin || "").trim();

const texte = (s, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const dateIso = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : "");

/** Ligne nettoyée (et libellé recalculé) selon la forme ; les lignes de pièces passent par lignePiece */
export function nettoyerLigne(l, sorte) {
  const mt = Math.round(Number(l?.mt) || 0);
  if (sorte === "ration") {
    const date = dateIso(l.date);
    const benef = texte(l.benef, 80);
    const engin = texte(l.engin, 40).toUpperCase();
    const poste = texte(l.poste, 60);
    const wave = chiffresWave(l.wave);
    return { lib: [date && formatDate(date), benef, poste].filter(Boolean).join(" · ") || "Ration", mt, date, benef, poste, engin, ...(wave ? { wave } : {}) };
  }
  if (sorte === "route") {
    const date = dateIso(l.date);
    const benef = texte(l.benef, 80);
    const engin = texte(l.engin, 40).toUpperCase();
    const trajet = texte(l.trajet, 120);
    const wave = chiffresWave(l.wave);
    return { lib: [date && formatDate(date), trajet, benef].filter(Boolean).join(" · ") || "Frais de route", mt, date, benef, engin, trajet, ...(wave ? { wave } : {}) };
  }
  if (sorte === "admin") {
    const date = dateIso(l.date);
    const benef = texte(l.benef, 80);
    const nature = NATURES_ADMIN.includes(l.nature) ? l.nature : "";
    return { lib: [date && formatDate(date), nature, benef].filter(Boolean).join(" · ") || "Transport / ration", mt, date, benef, nature };
  }
  // Carburant (demande de la comptabilité, 03/11/2026) : chauffeur qui reçoit le carburant, s'il est indiqué
  const chauffeur = texte(l?.chauffeur, 80);
  const base = { lib: texte(l?.lib, 200), mt, ...(l?.piece ? { piece: l.piece } : {}), ...(chauffeur ? { chauffeur } : {}) };
  return sorte === "maintenance" ? { ...base, engin: texte(l.engin, 40).toUpperCase() } : base;
}

/** Camions et engins cités dans les lignes, sans doublon */
export function camionsDesLignes(lignes) {
  const vus = new Set();
  return (lignes || []).map(enginDeLigne).filter((e) => e && !vus.has(e.toUpperCase()) && vus.add(e.toUpperCase()));
}

/** Chauffeurs indiqués sur les lignes de carburant, sans doublon */
export function chauffeursCarburant(lignes) {
  const vus = new Set();
  return (lignes || []).map((l) => texte(l.chauffeur, 80)).filter((n) => n && !vus.has(n.toUpperCase()) && vus.add(n.toUpperCase()));
}

/** Chauffeurs des lignes de ration, sans doublon */
export function chauffeursDesLignes(lignes) {
  const vus = new Set();
  return (lignes || []).map((l) => texte(l.benef, 80)).filter((n) => n && !vus.has(n.toUpperCase()) && vus.add(n.toUpperCase()));
}

/** Contrôles des lignes (ajoutés à controlerDemande) ; `autres` = demandes existantes (doublons de rations) */
export function controlerLignes(v, autres, { ok, ko, warn }) {
  const sorte = sorteLignes(v);
  const lignes = v.lignes || [];
  if (v.groupe?.length) return;
  if (sorte === "ration") {
    let bon = true;
    lignes.forEach((l, i) => {
      if (!dateIso(l.date) || !texte(l.benef) || !texte(l.poste) || !enginDeLigne(l) || !(l.mt > 0)) {
        ko(`Ligne ${i + 1} : date, nom, poste, immatriculation et montant obligatoires`); bon = false;
      }
    });
    if (bon && lignes.length) ok(`${lignes.length} ration(s) : nom, poste et camion sur chaque ligne`);
    controlerWaves(lignes, { ok, ko });
    doublonsRations(v, autres).forEach(warn);
    return;
  }
  if (sorte === "route") {
    let bon = true;
    lignes.forEach((l, i) => {
      if (!dateIso(l.date) || !texte(l.benef) || !enginDeLigne(l) || texte(l.trajet).length < 3 || !(l.mt > 0)) {
        ko(`Ligne ${i + 1} : date, chauffeur, immatriculation, trajet et montant obligatoires`); bon = false;
      }
    });
    if (bon && lignes.length) ok(`${lignes.length} trajet(s) : chauffeur, camion et trajet sur chaque ligne`);
    controlerWaves(lignes, { ok, ko });
    return;
  }
  if (sorte === "admin") {
    lignes.forEach((l, i) => {
      if (!dateIso(l.date) || !texte(l.benef) || !NATURES_ADMIN.includes(l.nature) || !(l.mt > 0)) {
        ko(`Ligne ${i + 1} : date, bénéficiaire, nature (transport ou ration) et montant obligatoires`);
      }
    });
    return;
  }
  // Prestation de service : immatriculation facultative (David, 10/11/2026)
  if ((sorte === "pieces" || sorte === "maintenance") && v.type !== "prestation") {
    const sans = lignes.map((l, i) => (enginDeLigne(l) ? null : i + 1)).filter(Boolean);
    if (sans.length) ko(`Immatriculation obligatoire sur chaque ligne (ligne${sans.length > 1 ? "s" : ""} ${sans.join(", ")})`);
  }
}

// Frais de route : chauffeurs seulement (David, 10/11/2026 : « appliqués lorsqu'un camion se déplace d'un site à un autre
// ou vient à Abidjan pour entretien général »). Chauffeur = poste « chauffeur » ou catégorie « conduite poids lourds »
// de la liste du personnel ; les opérateurs d'engins (conduite d'engins) n'en ont pas.
export const estChauffeurRoute = (p) => /CHAUFF/i.test(String(p?.poste || "")) || /POIDS LOURDS/i.test(String(p?.categorie || ""));
const cleNomRoute = (n) => norm(n).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" ");
/** Noms des lignes de frais de route qui ne sont pas des chauffeurs de la liste du personnel */
export function nonChauffeursRoute(v, personnel = []) {
  if (sorteLignes(v) !== "route") return [];
  const chauffeurs = new Set((personnel || []).filter(estChauffeurRoute).map((p) => cleNomRoute(p.nom)));
  const vus = new Set();
  return (v.lignes || []).map((l) => texte(l?.benef, 80)).filter((n) => n && !chauffeurs.has(cleNomRoute(n)) && !vus.has(cleNomRoute(n)) && vus.add(cleNomRoute(n)));
}
export const texteNonChauffeursRoute = (noms) =>
  `Frais de route réservés aux chauffeurs (déplacement d'un camion d'un site à un autre ou vers Abidjan pour entretien) : ${noms.join(", ")} ${noms.length > 1 ? "ne sont pas chauffeurs" : "n'est pas chauffeur"} dans la liste du personnel.`;

/** Numéro Wave à 10 chiffres sur chaque ligne (rations, frais de route) */
function controlerWaves(lignes, { ok, ko }) {
  const sans = lignes.map((l, i) => (waveValide(l.wave) ? null : `${i + 1}${texte(l.benef) ? ` (${texte(l.benef)})` : ""}`)).filter(Boolean);
  if (sans.length) ko(`Numéro Wave à 10 chiffres obligatoire sur chaque ligne (ligne${sans.length > 1 ? "s" : ""} ${sans.join(", ")})`);
  else if (lignes.length) ok("Numéro Wave sur chaque ligne");
}

/**
 * Doublons de rations : un chauffeur qui a déjà une ration à la même date, ou un camion déjà rattaché à
 * un autre chauffeur à la même date (dans la demande elle-même ou dans les autres demandes de ration).
 * Simple alerte : la demande n'est pas bloquée, le valideur la voit.
 */
export function doublonsRations(v, autres = []) {
  if (sorteLignes(v) !== "ration") return [];
  const sources = [
    { num: "cette demande", lignes: v.lignes || [], meme: true },
    ...(autres || []).filter((d) => d.type === "ration" && d.statut !== "annule" && d.statut !== "refuse" && d.num !== v.num)
      .map((d) => ({ num: d.num, lignes: d.lignes || [] })),
  ];
  const alertes = new Set();
  (v.lignes || []).forEach((l, i) => {
    if (!l.date) return;
    const chauffeur = norm(l.benef);
    const engin = norm(enginDeLigne(l));
    for (const s of sources) {
      s.lignes.forEach((x, j) => {
        if ((s.meme && j === i) || x.date !== l.date) return;
        if (chauffeur && norm(x.benef) === chauffeur) {
          alertes.add(`${l.benef} a déjà une ration le ${formatDate(l.date)} (${s.num})`);
        }
        if (engin && !SANS_CAMION.includes(enginDeLigne(l).toUpperCase()) && norm(enginDeLigne(x)) === engin && norm(x.benef) !== chauffeur) {
          alertes.add(`${enginDeLigne(l)} est déjà rattaché à ${x.benef || "un autre chauffeur"} le ${formatDate(l.date)} (${s.num})`);
        }
      });
    }
  });
  return [...alertes];
}

/**
 * Tous les chauffeurs concernés par une demande, sans doublon (demande de la Caisse du 05/11/2026) :
 * chauffeur de la demande (Maintenance, HSE, demande d'achat), chauffeurs des lignes de carburant,
 * chauffeurs des rations (poste chauffeur / conducteur, ou poste non précisé), chauffeurs des trajets du transport.
 */
/**
 * Libellé des personnes concernées (anomalie signalée le 12/11/2026) : une demande HSE peut concerner un superviseur ou
 * un membre de l'administration ; elle ne dit plus « chauffeur ». Ailleurs : chauffeur(s) présent(s) sur le camion.
 */
export function libelleConcernes(d, n = 1) {
  if (/^hse\b/i.test(String(d?.service || "").trim())) return n > 1 ? "Personnes concernées" : "Personne concernée";
  if (n > 1) return "Chauffeurs concernés";
  return d?.chauffeur ? "Chauffeur présent sur le camion" : "Chauffeur concerné";
}
/** « NOM (Fonction) » d'après la liste du personnel, si la fonction est connue */
export function nomAvecFonction(nom, personnes = []) {
  const k = String(nom || "").trim().toUpperCase();
  const p = (personnes || []).find((x) => String(x?.nom || "").trim().toUpperCase() === k);
  return p?.poste ? `${nom} (${String(p.poste).trim()})` : nom;
}

export function chauffeursDemande(d) {
  const vus = new Set();
  const noms = [];
  const ajouter = (n) => {
    const t = texte(n, 100);
    if (t && !vus.has(t.toUpperCase())) { vus.add(t.toUpperCase()); noms.push(t); }
  };
  if (Array.isArray(d?.chauffeurs) && d.chauffeurs.length) d.chauffeurs.forEach(ajouter); else ajouter(d?.chauffeur);
  (d?.lignes || []).forEach((l) => ajouter(l?.chauffeur));
  if (d?.type === "ration") {
    (d?.lignes || []).filter((l) => !texte(l?.poste) || /CHAUFF|CONDUC/i.test(l.poste)).forEach((l) => ajouter(l?.benef));
  }
  if (d?.type === "route") (d?.lignes || []).forEach((l) => ajouter(l?.benef));
  if ((d?.groupe || []).some((p) => p?.lib)) (d.groupe || []).forEach((p) => ajouter(p?.nom));
  return noms;
}
