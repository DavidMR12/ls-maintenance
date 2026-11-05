// =============================================================
// Module HSE — stocks et dotations du personnel (demande du SAF du 05/11/2026).
// Deux rubriques : Gestion des EPI, Dotations en équipements de vie. Stock séparé par site ; valeur au prix moyen
// pondéré (PMP) du site. Une sortie n'est pas une dépense : elle ne crée rien dans la Caisse.
//
// Collections (écrites par les fonctions, functions/hse-stocks.js) :
//   hse_stocks/{site__article}  { site, cle, rubrique, designation, taille, initial, entrees, sorties, retours,
//                                 transfertsEntrants, transfertsSortants, rebuts, quantite, valeur, seuil, majLe }
//   hse_mouvements/{id}         { sorte initial | entree | sortie | retour | transfert | annulation, rubrique, cle,
//                                 designation, taille, site, siteDestination, date, quantite, prixUnitaire, montant,
//                                 fournisseur, facture, numDemande, beneficiaire { cle, nom, matricule, poste, uid },
//                                 motif, etat, observations, receptionConfirmee, sortieId, retourne, decision,
//                                 annule { at, par, motif }, refId, par { uid, nom }, at, histo [] }
// Aucun mouvement ne s'efface : une correction est un mouvement « annulation » qui inverse l'effet, avec son motif.
// =============================================================

export const RUBRIQUES = {
  epi: { libelle: "Gestion des EPI", court: "EPI", exemples: "Casques, chaussures de sécurité, gilets réfléchissants, lunettes, gants…" },
  vie: { libelle: "Dotations en équipements de vie", court: "Équipements de vie", exemples: "Matelas, draps, couvertures, oreillers, moustiquaires…" },
};
export const ARTICLES_PROPOSES = {
  epi: ["Casque de chantier", "Chaussures de sécurité", "Gilet réfléchissant", "Lunettes de protection", "Gants", "Bouchons d'oreilles", "Masque", "Combinaison"],
  vie: ["Matelas", "Drap", "Couverture", "Oreiller", "Moustiquaire", "Taie d'oreiller", "Seau", "Natte"],
};
export const MOTIFS_SORTIE = { premiere: "Première dotation", renouvellement: "Renouvellement", remplacement: "Remplacement", autre: "Autre" };
export const ETATS_SORTIE = { neuf: "Neuf", utilise: "Déjà utilisé" };
export const ETATS_RETOUR = { bon: "Bon", use: "Usé", endommage: "Endommagé" };
export const SORTES = {
  initial: "Stock initial", entree: "Entrée", sortie: "Sortie / dotation", retour: "Retour", transfert: "Transfert entre sites", annulation: "Correction",
};
export const SEUIL_DEFAUT = 2;

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cleTexte = (s) => texte(s, 120).toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
const entier = (n) => (Number.isFinite(Number(n)) ? Math.round(Number(n)) : NaN);

/** Article = rubrique + désignation + taille/pointure */
export const cleArticle = (rubrique, designation, taille) => `${rubrique}_${cleTexte(designation) || "X"}${cleTexte(taille) ? `_${cleTexte(taille)}` : ""}`;
export const cleStock = (site, cle) => `${cleTexte(site) || "SITE"}__${cle}`;
export const libelleArticle = (m) => `${m.designation}${m.taille ? ` (${m.taille})` : ""}`;

/** Stock vide d'un article sur un site */
export const stockVide = (site, a) => ({
  site, cle: a.cle, rubrique: a.rubrique, designation: a.designation, taille: a.taille || "",
  initial: 0, entrees: 0, sorties: 0, retours: 0, transfertsEntrants: 0, transfertsSortants: 0, rebuts: 0, quantite: 0, valeur: 0, seuil: SEUIL_DEFAUT,
});
/** Prix moyen pondéré du stock (F, arrondi) */
export const pmp = (s) => (s?.quantite > 0 ? Math.round((s.valeur || 0) / s.quantite) : 0);
/** Valeur de q unités prises dans le stock (tout le stock restant : sa valeur exacte, sans reste d'arrondi) */
export const valeurPrelevee = (s, q) => (q >= (s?.quantite || 0) ? Math.round(s?.valeur || 0) : Math.round(((s?.valeur || 0) * q) / (s?.quantite || 1)));
export const stockFaible = (s) => (s?.quantite || 0) <= (Number.isFinite(s?.seuil) ? s.seuil : SEUIL_DEFAUT);

/**
 * Nettoie la saisie d'un mouvement (sans les données lues sur le serveur : bénéficiaire, stocks).
 * @returns {object} mouvement nettoyé
 */
export function nettoyerMouvement(v = {}) {
  const sorte = Object.hasOwn(SORTES, v.sorte) && v.sorte !== "annulation" ? v.sorte : "";
  const rubrique = Object.hasOwn(RUBRIQUES, v.rubrique) ? v.rubrique : "";
  const designation = texte(v.designation, 80);
  const taille = texte(v.taille, 30);
  const m = {
    sorte, rubrique, designation, taille, cle: rubrique && designation ? cleArticle(rubrique, designation, taille) : "",
    site: texte(v.site, 60), siteDestination: sorte === "transfert" ? texte(v.siteDestination, 60) : "",
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(v.date || "")) ? v.date : "",
    quantite: entier(v.quantite),
    observations: texte(v.observations, 500),
  };
  if (sorte === "initial" || sorte === "entree") {
    Object.assign(m, { prixUnitaire: entier(v.prixUnitaire), fournisseur: texte(v.fournisseur, 100), facture: texte(v.facture, 60), numDemande: texte(v.numDemande, 30) });
    m.montant = Number.isFinite(m.prixUnitaire) && Number.isFinite(m.quantite) ? m.prixUnitaire * m.quantite : NaN;
  }
  if (sorte === "sortie") {
    Object.assign(m, {
      beneficiaireCle: texte(v.beneficiaireCle, 100),
      motif: Object.hasOwn(MOTIFS_SORTIE, v.motif) ? v.motif : "",
      etat: Object.hasOwn(ETATS_SORTIE, v.etat) ? v.etat : "",
      receptionConfirmee: v.receptionConfirmee === true,
    });
  }
  if (sorte === "retour") Object.assign(m, { sortieId: texte(v.sortieId, 60), etat: Object.hasOwn(ETATS_RETOUR, v.etat) ? v.etat : "" });
  return m;
}

/** Contrôle de la saisie ; renvoie le message d'erreur ou null */
export function controlerMouvement(m, { aujourdhui, sites = [] } = {}) {
  if (!m.sorte) return "Type de mouvement inconnu.";
  if (!m.date) return "Indiquer la date.";
  if (aujourdhui && m.date > aujourdhui) return "La date ne peut pas être dans le futur.";
  if (!m.site || (sites.length && !sites.includes(m.site))) return "Choisir le site.";
  if (m.sorte !== "retour") {
    if (!m.rubrique) return "Choisir la rubrique (EPI ou équipements de vie).";
    if (!m.designation) return "Indiquer la désignation de l'article.";
  }
  if (!Number.isInteger(m.quantite) || m.quantite <= 0) return "La quantité doit être un nombre entier positif.";
  if (m.quantite > 100000) return "Quantité trop élevée.";
  if (m.sorte === "initial" || m.sorte === "entree") {
    if (!Number.isInteger(m.prixUnitaire) || m.prixUnitaire < 0) return "Indiquer le prix d'achat unitaire.";
    if (m.sorte === "entree" && !m.fournisseur) return "Indiquer le fournisseur.";
    if (m.sorte === "entree" && !m.facture) return "Indiquer la référence de la facture ou du bon d'achat.";
  }
  if (m.sorte === "sortie") {
    if (!m.beneficiaireCle) return "Choisir le bénéficiaire dans la liste du personnel.";
    if (m.rubrique === "epi" && !m.motif) return "Choisir le motif (première dotation, renouvellement, remplacement, autre).";
    if (m.motif === "autre" && m.observations.length < 3) return "Préciser le motif dans les observations.";
    if (m.rubrique === "vie" && !m.etat) return "Indiquer l'état du matériel remis (neuf ou déjà utilisé).";
  }
  if (m.sorte === "retour") {
    if (!m.sortieId) return "Choisir la dotation restituée.";
    if (!m.etat) return "Indiquer l'état au retour (bon, usé ou endommagé).";
  }
  if (m.sorte === "transfert") {
    if (!m.siteDestination || (sites.length && !sites.includes(m.siteDestination))) return "Choisir le site de destination.";
    if (m.siteDestination === m.site) return "Le site de destination doit être différent.";
  }
  return null;
}

const ajoute = (s, champs) => {
  const r = { ...s };
  for (const [k, v] of Object.entries(champs)) r[k] = (r[k] || 0) + v;
  return r;
};

/** Entrée (ou stock initial) : quantité et valeur ajoutées au stock du site */
export function appliquerEntree(stock, m) {
  return ajoute(stock, { [m.sorte === "initial" ? "initial" : "entrees"]: m.quantite, quantite: m.quantite, valeur: m.montant });
}

/** Sortie : impossible au-delà du stock du site ; valeur au PMP */
export function appliquerSortie(stock, q) {
  if (!stock || (stock.quantite || 0) < q) throw new Error(`Stock insuffisant sur ce site : ${stock?.quantite || 0} disponible(s).`);
  const valeur = valeurPrelevee(stock, q);
  return { stock: ajoute(stock, { sorties: q, quantite: -q, valeur: -valeur }), valeur, prixUnitaire: Math.round(valeur / q) };
}

/** Transfert : sortie du site d'origine, entrée sur le site de destination, à la valeur du site d'origine */
export function appliquerTransfert(origine, destination, q) {
  if (!origine || (origine.quantite || 0) < q) throw new Error(`Stock insuffisant sur le site d'origine : ${origine?.quantite || 0} disponible(s).`);
  const valeur = valeurPrelevee(origine, q);
  return {
    origine: ajoute(origine, { transfertsSortants: q, quantite: -q, valeur: -valeur }),
    destination: ajoute(destination, { transfertsEntrants: q, quantite: q, valeur }),
    valeur, prixUnitaire: Math.round(valeur / q),
  };
}

/** Quantité d'une dotation encore chez le salarié */
export const resteDotation = (sortie) => Math.max(0, (sortie?.quantite || 0) - (sortie?.retourne || 0));

/**
 * Retour : jamais réintégré d'office. État « bon » : en attente de la confirmation qu'il est réutilisable ;
 * « usé » ou « endommagé » : mis au rebut (les EPI usagés ne repartent pas en circulation).
 */
export function controlerRetour(sortie, q) {
  if (!sortie || sortie.sorte !== "sortie" || sortie.annule) return "Dotation introuvable.";
  if (q > resteDotation(sortie)) return `Quantité supérieure à ce que le salarié détient encore (${resteDotation(sortie)}).`;
  return null;
}
export const decisionInitialeRetour = (etat) => (etat === "bon" ? "a_confirmer" : "rebut");

/** Réintégration d'un retour confirmé réutilisable : au prix unitaire de la sortie d'origine */
export function appliquerReintegration(stock, retour) {
  const valeur = (retour.prixUnitaire || 0) * retour.quantite;
  return ajoute(stock, { retours: retour.quantite, quantite: retour.quantite, valeur });
}

/**
 * Correction (annulation) d'un mouvement : effet inverse sur le stock ; refusée si le stock ne le permet plus.
 * @returns {{ [cleStock]: stock }} stocks modifiés
 */
export function inverserMouvement(m, stocks) {
  if (m.annule) throw new Error("Mouvement déjà corrigé.");
  if (m.sorte === "annulation") throw new Error("Une correction ne se corrige pas : enregistrer le bon mouvement.");
  const s = stocks[cleStock(m.site, m.cle)];
  const retire = (st, q, valeur, compteur) => {
    if (!st || (st.quantite || 0) < q) throw new Error(`Correction impossible : le stock du site ${st?.site || m.site} ne contient plus que ${st?.quantite || 0} unité(s).`);
    return ajoute(st, { [compteur]: -q, quantite: -q, valeur: -Math.min(valeur, st.valeur || 0) });
  };
  if (m.sorte === "initial" || m.sorte === "entree") return { [cleStock(m.site, m.cle)]: retire(s, m.quantite, m.montant || 0, m.sorte === "initial" ? "initial" : "entrees") };
  if (m.sorte === "sortie") {
    if (m.retourne > 0) throw new Error("Des retours sont enregistrés sur cette dotation : corriger d'abord les retours.");
    return { [cleStock(m.site, m.cle)]: ajoute(s, { sorties: -m.quantite, quantite: m.quantite, valeur: m.montant || 0 }) };
  }
  if (m.sorte === "transfert") {
    const d = stocks[cleStock(m.siteDestination, m.cle)];
    return {
      [cleStock(m.siteDestination, m.cle)]: retire(d, m.quantite, m.montant || 0, "transfertsEntrants"),
      [cleStock(m.site, m.cle)]: ajoute(s, { transfertsSortants: -m.quantite, quantite: m.quantite, valeur: m.montant || 0 }),
    };
  }
  if (m.sorte === "retour") {
    if (m.decision === "reintegre") return { [cleStock(m.site, m.cle)]: retire(s, m.quantite, (m.prixUnitaire || 0) * m.quantite, "retours") };
    if (m.decision === "rebut") return { [cleStock(m.site, m.cle)]: ajoute(s, { rebuts: -m.quantite }) };
    return {};
  }
  return {};
}

// ---------------------------------------------------------------- Consultation
/** Mouvements valides (corrections et mouvements corrigés exclus) */
export const mouvementsValides = (liste = []) => liste.filter((m) => m && !m.annule && m.sorte !== "annulation");
const dansPeriode = (m, du, au) => (!du || m.date >= du) && (!au || m.date <= au);

/** Filtre de l'historique : période, site, rubrique, sorte, salarié (clé), texte */
export function filtrerMouvements(liste = [], f = {}) {
  const q = cleTexte(f.texte || "");
  return liste.filter((m) => dansPeriode(m, f.du, f.au)
    && (!f.site || m.site === f.site || m.siteDestination === f.site)
    && (!f.rubrique || m.rubrique === f.rubrique)
    && (!f.sorte || m.sorte === f.sorte)
    && (!f.beneficiaire || m.beneficiaire?.cle === f.beneficiaire)
    && (!q || cleTexte([m.designation, m.taille, m.beneficiaire?.nom, m.fournisseur, m.facture, m.par?.nom, m.site].join(" ")).includes(q)))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.at || 0) - (a.at || 0));
}

/** Situation d'une dotation sur la fiche du salarié */
export function situationDotation(sortie, retours = []) {
  const rendus = retours.filter((r) => r.sortieId === sortie.id && !r.annule);
  const reste = resteDotation(sortie);
  if (sortie.rubrique === "epi") return reste === sortie.quantite ? "Remis" : reste === 0 ? "Restitué" : `Remis (${sortie.quantite - reste} restitué)`;
  if (reste === 0) return rendus.length ? "Restitué" : "Restitué";
  return reste === sortie.quantite ? "En dotation" : `En dotation (${sortie.quantite - reste} restitué)`;
}

/** Fiche d'un salarié : dotations reçues (avec retours), valeurs, renouvellements */
export function ficheSalarie(liste = [], cleBeneficiaire) {
  const valides = mouvementsValides(liste);
  const retours = valides.filter((m) => m.sorte === "retour" && m.beneficiaire?.cle === cleBeneficiaire);
  const dotations = valides.filter((m) => m.sorte === "sortie" && m.beneficiaire?.cle === cleBeneficiaire)
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.at || 0) - (a.at || 0))
    .map((s) => ({ ...s, situation: situationDotation(s, retours), reste: resteDotation(s), retoursDe: retours.filter((r) => r.sortieId === s.id) }));
  return {
    dotations, retours,
    valeurTotale: dotations.reduce((t, d) => t + (d.montant || 0), 0),
    valeurDetenue: dotations.reduce((t, d) => t + Math.round(((d.montant || 0) * d.reste) / (d.quantite || 1)), 0),
  };
}

/** Dotations répétées : même salarié, même article, plusieurs sorties sur la période */
export function dotationsRepetees(liste = [], { du, au } = {}) {
  const groupes = new Map();
  for (const m of mouvementsValides(liste)) {
    if (m.sorte !== "sortie" || !dansPeriode(m, du, au) || !m.beneficiaire?.cle) continue;
    const k = `${m.beneficiaire.cle}|${m.cle}`;
    const g = groupes.get(k) || { beneficiaire: m.beneficiaire, designation: libelleArticle(m), rubrique: m.rubrique, nombre: 0, quantite: 0, valeur: 0, dates: [] };
    g.nombre++; g.quantite += m.quantite; g.valeur += m.montant || 0; g.dates.push(m.date);
    groupes.set(k, g);
  }
  return [...groupes.values()].filter((g) => g.nombre > 1).map((g) => ({ ...g, dates: g.dates.sort() })).sort((a, b) => b.nombre - a.nombre || a.beneficiaire.nom.localeCompare(b.beneficiaire.nom));
}

/** Tableau de bord : stocks et valeurs, mouvements de la période, bénéficiaires, alertes */
export function tableauDeBord(stocks = [], liste = [], f = {}) {
  const st = stocks.filter((s) => (!f.site || s.site === f.site) && (!f.rubrique || s.rubrique === f.rubrique));
  const mv = mouvementsValides(liste).filter((m) => dansPeriode(m, f.du, f.au) && (!f.rubrique || m.rubrique === f.rubrique)
    && (!f.site || m.site === f.site || m.siteDestination === f.site));
  const somme = (l, k) => l.reduce((t, x) => t + (x[k] || 0), 0);
  const entrees = mv.filter((m) => m.sorte === "entree" || m.sorte === "initial");
  const sorties = mv.filter((m) => m.sorte === "sortie" && (!f.site || m.site === f.site));
  const benef = new Map();
  for (const s of sorties) {
    const b = benef.get(s.beneficiaire?.cle) || { ...s.beneficiaire, nombre: 0, quantite: 0, valeur: 0 };
    b.nombre++; b.quantite += s.quantite; b.valeur += s.montant || 0;
    benef.set(s.beneficiaire?.cle, b);
  }
  const parArticle = new Map();
  for (const s of st) {
    const a = parArticle.get(s.cle) || { cle: s.cle, rubrique: s.rubrique, designation: s.designation, taille: s.taille, quantite: 0, valeur: 0, sites: [] };
    a.quantite += s.quantite || 0; a.valeur += s.valeur || 0; a.sites.push({ site: s.site, quantite: s.quantite || 0 });
    parArticle.set(s.cle, a);
  }
  return {
    valeurStock: somme(st, "valeur"), quantiteStock: somme(st, "quantite"),
    parArticle: [...parArticle.values()].sort((a, b) => a.rubrique.localeCompare(b.rubrique) || a.designation.localeCompare(b.designation)),
    entrees: { nombre: entrees.length, quantite: somme(entrees, "quantite"), valeur: somme(entrees, "montant") },
    sorties: { nombre: sorties.length, quantite: somme(sorties, "quantite"), valeur: somme(sorties, "montant") },
    beneficiaires: [...benef.values()].sort((a, b) => b.valeur - a.valeur),
    alertes: st.filter(stockFaible).sort((a, b) => (a.quantite || 0) - (b.quantite || 0)),
    repetees: dotationsRepetees(liste, f).filter((g) => !f.rubrique || g.rubrique === f.rubrique),
  };
}

/** Lignes de l'export Excel (CSV) de l'historique */
export function lignesExport(liste = []) {
  return [
    ["Date", "Mouvement", "Rubrique", "Article", "Taille / pointure", "Site", "Site de destination", "Quantité", "Prix unitaire (F)", "Valeur (F)",
      "Fournisseur", "Facture / bon", "N° demande Caisse", "Bénéficiaire", "Matricule", "Fonction", "Motif", "État", "Réception confirmée", "Décision retour",
      "Observations", "Enregistré par", "Enregistré le", "Corrigé"],
    ...liste.map((m) => [
      m.date, SORTES[m.sorte] || m.sorte, RUBRIQUES[m.rubrique]?.court || "", m.designation, m.taille || "", m.site, m.siteDestination || "", m.quantite,
      m.prixUnitaire ?? "", m.montant ?? "", m.fournisseur || "", m.facture || "", m.numDemande || "", m.beneficiaire?.nom || "", m.beneficiaire?.matricule || "",
      m.beneficiaire?.poste || "", MOTIFS_SORTIE[m.motif] || "", ETATS_SORTIE[m.etat] || ETATS_RETOUR[m.etat] || "",
      m.sorte === "sortie" ? (m.receptionConfirmee ? "Oui" : "Non") : "", { a_confirmer: "À confirmer", reintegre: "Réintégré", rebut: "Rebut" }[m.decision] || "",
      m.observations || "", m.par?.nom || "", m.at ? new Date(m.at).toISOString().replace("T", " ").slice(0, 16) : "",
      m.annule ? `Oui : ${m.annule.motif || ""}` : m.sorte === "annulation" ? "Correction" : "",
    ]),
  ];
}

// ---------------------------------------------------------------- Droits
/** Habilitée RH (module RH) avec un compte Caisse */
export const estRhHse = (u, configRH) => !!u?.uid && (configRH?.habiliteUids || []).includes(u.uid);
/** Gère les mouvements : service HSE, les deux collaboratrices RH (habilitées RH), support */
export const gereStocksHse = (u, configRH) => !!u && (u.support === true || u.roleCaisse === "HSE" || estRhHse(u, configRH));
/** Consulte : en plus, le service financier (RAF, comptabilité) et la Direction */
export const voitStocksHse = (u, configRH) => gereStocksHse(u, configRH) || ["RAF", "CAISSE", "DG"].includes(u?.roleCaisse);
