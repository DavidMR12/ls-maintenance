// Remise des rations sur site (cahier V1.1, CAI-04 et CAI-05) : logique pure, partagée entre l'application et les fonctions.
// Trois états distincts : décaissé par la caisse, reçu sur site, distribué aux salariés. Recevoir l'argent ne prouve pas qu'il est
// distribué : seule la signature de la personne compte. Chaque personne reçoit tout son dû du lot, en une fois ; une personne non
// servie reste « non remise » et son argent revient à la caisse. Le reliquat ne passe jamais dans le lot suivant : à la clôture,
// les journées non remises sont libérées et devront être reprises dans un nouveau lot, avec sa propre validation.
const f = (n) => `${Number(n || 0).toLocaleString("fr-FR")} F`;
const somme = (l, cle = "montant") => l.reduce((s, x) => s + (Number(x[cle]) || 0), 0);
const entier = (m) => { const n = Math.round(Number(String(m ?? "").replace(/[\s  ]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };
const nettoyer = (t, max = 300) => String(t || "").replace(/\s+/g, " ").trim().slice(0, max);

export const remiseDe = (lot) => ({ receptions: [], emarges: [], retours: [], tentatives: [], feuilles: [], cloture: null, ...(lot?.remise || {}) });
/** Photos de la feuille d'émargement papier signée (04/11/2026) : en plus des signatures, jamais à leur place */
export const MAX_FEUILLES = 20;

/** Personnes du lot : toutes leurs journées réunies, un seul montant à remettre */
export function personnesDuLot(lot) {
  const parCle = new Map();
  for (const l of lot?.lignes || []) {
    const p = parCle.get(l.cle) || { cle: l.cle, nom: l.nom, poste: l.poste, jours: 0, montant: 0, dates: [] };
    p.jours += 1; p.montant += Number(l.montant) || 0; p.dates.push(l.date);
    parCle.set(l.cle, p);
  }
  return [...parCle.values()].sort((a, b) => a.nom.localeCompare(b.nom));
}

/**
 * Rapprochement du lot. `paye` = montant déjà sorti de la caisse pour la demande (frais de transfert compris) ;
 * `attendu` = ce qui doit arriver sur site, jamais plus que le droit validé. Un retour compte dès sa déclaration
 * pour ne pas redistribuer cet argent ; il n'est soldé qu'une fois confirmé par la caisse.
 */
export function bilanRemise(lot, paye = 0) {
  const r = remiseDe(lot);
  const droit = Number(lot?.total) || 0;
  const attendu = Math.min(Number(paye) || 0, droit);
  const recu = somme(r.receptions);
  const distribue = somme(r.emarges);
  const retourDeclare = somme(r.retours);
  const retourConfirme = somme(r.retours.filter((x) => x.confirme));
  return {
    droit, decaisse: Number(paye) || 0, attendu, recu, distribue, retourDeclare, retourConfirme,
    resteADistribuer: recu - distribue - retourDeclare,
    ecart: attendu - recu,
    nonRemis: droit - distribue,
  };
}

/**
 * Ce qui revient à la personne, corrections comprises. Tant qu'une correction attend une décision, sa remise est bloquée ;
 * une baisse validée avant la signature se déduit (`deduite`) : la personne ne reçoit que le bon montant, le surplus part en reliquat.
 */
export function remiseDePersonne(p, ajustements = []) {
  const siennes = ajustements.filter((a) => a.cle === p.cle);
  const aRemettre = p.montant + siennes.filter((a) => a.etat === "deduite").reduce((s, a) => s + a.ecart, 0);
  return { aRemettre, bloquee: siennes.some((a) => ["proposee", "a_rembourser"].includes(a.etat)) };
}

export const ETATS_REMISE = {
  attente: "Pas encore décaissé",
  decaisse: "Décaissé, à recevoir sur site",
  recu: "Reçu sur site, à distribuer",
  distribution: "Distribution en cours",
  a_cloturer: "À clôturer",
  cloture: "Clôturé",
};
export function etatRemise(lot, paye = 0) {
  const r = remiseDe(lot);
  if (r.cloture) return "cloture";
  const b = bilanRemise(lot, paye);
  if (!b.recu) return b.decaisse > 0 ? "decaisse" : "attente";
  if (b.resteADistribuer > 0 || b.ecart > 0) return r.emarges.length ? "distribution" : "recu";
  return "a_cloturer";
}

const ouvert = (lot) => { if (remiseDe(lot).cloture) throw new Error("Ce lot est clôturé."); };

/** Argent reçu sur site ; plusieurs réceptions possibles (paiement par acomptes), jamais plus que ce qui a été décaissé */
export function ajouterReception(lot, { montant, note = "" }, { now, par, paye, id, recuLe = null }) {
  ouvert(lot);
  const m = entier(montant);
  if (!m) throw new Error("Indiquez le montant reçu.");
  const b = bilanRemise(lot, paye);
  if (b.recu + m > b.attendu) throw new Error(`Montant trop élevé : ${f(b.attendu - b.recu)} au plus restent à recevoir.`);
  const r = remiseDe(lot);
  return { ...r, receptions: [...r.receptions, { id, at: now, montant: m, note: nettoyer(note), par, ...(recuLe ? { recuLe } : {}) }] };
}

/** Émargement : tout le dû de la personne, une seule fois, et seulement avec de l'argent reçu et encore disponible */
export function emarger(lot, cle, { now, par, paye, horsLigneId = null, recuLe = null, ajustements = [] }) {
  ouvert(lot);
  const p = personnesDuLot(lot).find((x) => x.cle === cle);
  if (!p) throw new Error("Cette personne n'est pas dans le lot.");
  const r = remiseDe(lot);
  if (r.emarges.some((x) => x.cle === cle)) throw new Error(`${p.nom} a déjà émargé.`);
  const { aRemettre, bloquee } = remiseDePersonne(p, ajustements);
  if (bloquee) throw new Error(`Correction en cours pour ${p.nom} : remise bloquée jusqu'à la décision de la Finance.`);
  if (aRemettre <= 0) throw new Error(`Rien à remettre à ${p.nom} après correction.`);
  const b = bilanRemise(lot, paye);
  if (aRemettre > b.resteADistribuer) throw new Error(`Il reste ${f(b.resteADistribuer)} sur site : pas assez pour remettre ${f(aRemettre)} à ${p.nom}.`);
  return { remise: { ...r, emarges: [...r.emarges, { cle, nom: p.nom, montant: aRemettre, at: now, par, ...(horsLigneId ? { horsLigneId, recuLe } : {}) }] }, personne: { ...p, montant: aRemettre } };
}

/** Reliquat : le responsable déclare ce qu'il rend, la caisse le confirme quand elle a l'argent */
export function declarerRetour(lot, { montant, motif }, { now, par, paye, id }) {
  ouvert(lot);
  const m = entier(montant);
  const mo = nettoyer(motif);
  if (!m) throw new Error("Indiquez le montant retourné.");
  if (mo.length < 4) throw new Error("Indiquez le motif du retour.");
  const b = bilanRemise(lot, paye);
  if (m > b.resteADistribuer) throw new Error(`Montant trop élevé : il reste ${f(b.resteADistribuer)} sur site.`);
  const r = remiseDe(lot);
  return { ...r, retours: [...r.retours, { id, at: now, montant: m, motif: mo, par, confirme: null }] };
}

export function confirmerRetour(lot, id, { now, par, compte }) {
  ouvert(lot);
  const r = remiseDe(lot);
  const x = r.retours.find((y) => y.id === id);
  if (!x) throw new Error("Retour introuvable.");
  if (x.confirme) throw new Error("Ce retour est déjà confirmé.");
  return { remise: { ...r, retours: r.retours.map((y) => (y.id === id ? { ...y, confirme: { at: now, par, compte } } : y)) }, montant: x.montant };
}

/** Ce qui empêche de clôturer ; `direction` : seule la Direction accepte, avec un motif, de l'argent reçu en moins sur site */
export function blocagesCloture(lot, { paye, resteAPayer = 0, direction = false, motif = "", ajustements = [] }) {
  const r = remiseDe(lot);
  const b = bilanRemise(lot, paye);
  const manques = [];
  if (r.cloture) manques.push("Ce lot est déjà clôturé.");
  if (ajustements.some((a) => a.etat === "proposee")) manques.push("Une correction attend la décision de la Finance.");
  if (resteAPayer > 0) manques.push(`Il reste ${f(resteAPayer)} à payer sur la demande.`);
  if (!b.recu) manques.push("Aucune réception sur site enregistrée.");
  const decide = direction && nettoyer(motif).length >= 4;
  if (b.resteADistribuer > 0 && !decide) manques.push(`${f(b.resteADistribuer)} restent sur site : à distribuer ou à retourner.`);
  if (r.tentatives.length && !decide) manques.push(`${r.tentatives.length} opération(s) faite(s) sans réseau non retenue(s) : décision motivée de la Direction.`);
  if (r.retours.some((x) => !x.confirme)) manques.push("Un retour de reliquat attend la confirmation de la caisse.");
  if (b.ecart > 0 && !decide) manques.push(`Écart de ${f(b.ecart)} entre le décaissé et le reçu : décision motivée de la Direction.`);
  return manques;
}

/** Clôture : le rapprochement est figé ; les personnes non servies sont listées et leurs journées libérées */
export function cloturer(lot, { now, par, paye, resteAPayer = 0, direction = false, motif = "", ajustements = [] }) {
  const manques = blocagesCloture(lot, { paye, resteAPayer, direction, motif, ajustements });
  if (manques.length) throw new Error(manques[0]);
  const r = remiseDe(lot);
  const servis = new Set(r.emarges.map((x) => x.cle));
  const nonRemis = personnesDuLot(lot).filter((p) => !servis.has(p.cle) && remiseDePersonne(p, ajustements).aRemettre > 0);
  // Un lot de complément ne porte pas le droit de la journée : le lot d'origine le garde, rien à libérer
  // Journée corrigée : elle revient au montant corrigé, pas à celui du pointage ; ramenée à zéro, elle n'est plus due.
  // Un complément validé est payé à part par son mini-lot : il n'entre pas dans ce montant.
  const corrigees = new Map();
  for (const a of ajustements) {
    if (a.rejete || !["deduite", "complement"].includes(a.etat)) continue;
    const k = `${a.date}_${a.cle}`;
    corrigees.set(k, (corrigees.get(k) || 0) + (a.etat === "deduite" ? a.ecart : 0));
  }
  const liberees = lot.complementDe ? [] : (lot.lignes || []).filter((l) => !servis.has(l.cle))
    .map((l) => { const k = `${l.date}_${l.cle}`; return { k, montant: corrigees.has(k) ? l.montant + corrigees.get(k) : null }; })
    .filter((x) => x.montant === null || x.montant > 0);
  const lignesLiberees = liberees.map((x) => x.k);
  const montantsCorriges = Object.fromEntries(liberees.filter((x) => x.montant !== null).map((x) => [x.k, x.montant]));
  return {
    remise: { ...r, cloture: { at: now, par, motif: nettoyer(motif), bilan: bilanRemise(lot, paye), nonRemis: nonRemis.map(({ cle, nom, montant }) => ({ cle, nom, montant })) } },
    lignesLiberees, montantsCorriges,
  };
}

/**
 * Sans réseau : la fiche gardée sur le téléphone, avec ce qui attend d'être envoyé, selon les mêmes règles que le serveur.
 * Affichage seulement ; le serveur décide à l'envoi. `attentes` = entrées de la file, dans l'ordre de saisie.
 */
export function ficheAvecAttente(fiche, attentes = []) {
  const lot = { total: fiche.bilan.droit, lignes: fiche.lignes, remise: fiche.remise };
  const ajustements = fiche.ajustements || [];
  const paye = fiche.bilan.decaisse;
  const signees = new Map();
  let courant = lot;
  for (const e of attentes.filter((x) => x.data?.id === fiche.id)) {
    const par = e.par || null;
    try {
      if (e.type === "recevoirFondsRations") courant = { ...courant, remise: ajouterReception(courant, e.data, { now: e.at, par, paye, id: e.id }) };
      if (e.type === "emargerRation") {
        courant = { ...courant, remise: emarger(courant, e.data.cle, { now: e.at, par, paye, ajustements }).remise };
        signees.set(e.data.cle, { at: e.at, par, signature: e.data.signature, enAttente: true });
      }
    } catch { /* le serveur tranchera à l'envoi */ }
  }
  return {
    ...fiche, remise: courant.remise, bilan: bilanRemise(courant, paye), etat: etatRemise(courant, paye),
    personnes: fiche.personnes.map((p) => ({ ...p, ...remiseDePersonne(p, ajustements), ...(signees.has(p.cle) ? { emargement: signees.get(p.cle) } : {}) })),
  };
}

/** Signature tracée au doigt : image PNG légère, gardée avec l'émargement */
export const TAILLE_MAX_SIGNATURE = 80000;
export const signatureValide = (s) => typeof s === "string" && s.startsWith("data:image/png;base64,") && s.length > 100 && s.length <= TAILLE_MAX_SIGNATURE;
