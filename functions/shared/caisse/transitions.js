// Transitions d'une demande. Fonctions pures : elles reçoivent la demande et
// renvoient la nouvelle version, ou lèvent une erreur (message en français)
// si l'action n'est pas permise. Les Cloud Functions les appliquent côté serveur.
//
// utilisateur = { uid, nom, roles: [...] } ; horodatage `now` en millisecondes.
import { circuitPour, sansAutoValidationHse } from "./circuit.js";
import { calculerTotaux, modePermis, MESSAGE_RATION_WAVE } from "./montants.js";
import { controlerDemande, typeDe, listeCamions, nettoyerCamions, listeSites, nettoyerSites, achatsRepetes, JOURS_REPETITION, chauffeurPropose, estServiceHse, nettoyerChauffeurs } from "./controles.js";
import { moisDe } from "./outils.js";
import { peutEtreGroupe, nettoyerGroupe, lignesDuGroupe, libelleGroupe } from "./groupe.js";
import {
  peutValider, peutRefuser, peutPayer, peutRefuserPaiement, peutJoindreRecuPaiement, peutJoindreJustificatif, peutModifier, peutAnnuler,
  fournisseurManquant, exigePhotoArticles, annulationParDemandeur, infosEnAttente, peutDemanderInfos, peutRepondreInfos,
} from "./permissions.js";
import { etatDe } from "./etat.js";
import { estDemandeMaintenance, nettoyerProformas } from "./proformas.js";
import { sorteLignes, nettoyerLigne, enginsParLigne, camionsDesLignes, chauffeursDesLignes } from "./lignes.js";
import { acomptesDe, resteAPayer, controlerAcompte } from "./acomptes.js";
import { controlerEntrainement, estDemandeEntrainement, MESSAGE_PAIEMENT_ENTRAINEMENT } from "./entrainement.js";

export class ErreurMetier extends Error {}
const refus = (m) => { throw new ErreurMetier(m); };

const signature = (u) => ({ uid: u.uid || null, nom: u.nom || "" });
const histo = (u, now, action, note = "") => ({ at: now, by: signature(u), action, note });
const copie = (d) => JSON.parse(JSON.stringify(d));

/** Personnes qui bénéficient des rations : noms nettoyés, sans doublon (rations uniquement) */
export function nettoyerBeneficiaires(liste, type) {
  if (type !== "ration" || !Array.isArray(liste)) return [];
  const vus = new Set();
  return liste
    .map((n) => String(n || "").replace(/\s+/g, " ").trim().slice(0, 80))
    .filter((n) => n && !vus.has(n.toUpperCase()) && vus.add(n.toUpperCase()))
    .slice(0, 200);
}

/** Champs saisis, recalculés côté serveur (on ne fait pas confiance aux totaux envoyés) */
function champsSaisis(v, config) {
  const t = typeDe(v.type, config);
  // Paiement groupé : une ligne par personne, recalculée ici (on ne fait pas confiance aux lignes envoyées)
  const groupe = peutEtreGroupe(v.type) ? nettoyerGroupe(v.groupe) : [];
  const sorte = sorteLignes(v);
  const lignes = groupe.length ? lignesDuGroupe(groupe, t.nom) : (v.lignes || []).map((l) => nettoyerLigne(l || {}, sorte));
  const benef = groupe.length ? libelleGroupe(groupe) : String(v.benef || "").trim();
  // Plusieurs camions possibles ; `camion` garde le texte « A, B » (affichage, recherche, export)
  // Rations, pièces, maintenance : camions (et chauffeurs des rations) déduits des lignes
  const parLigne = enginsParLigne(v) && !groupe.length;
  const camions = parLigne ? camionsDesLignes(lignes) : nettoyerCamions(listeCamions(v));
  const beneficiaires = v.type === "ration" && parLigne ? chauffeursDesLignes(lignes) : nettoyerBeneficiaires(v.beneficiaires, v.type);
  // Plusieurs sites possibles ; `site` garde le texte « A, B »
  const sites = nettoyerSites(listeSites(v));
  const { montant, frais, total } = calculerTotaux(lignes, v.mode, config.fraisPct);
  const circ = circuitPour(v.service, total, config, v.type);
  // Proformas : demandes du service Maintenance seulement, facultatives (v108) : « sans proforma » dès qu'il n'y en a aucune
  const proformas = estDemandeMaintenance(v) ? nettoyerProformas(v.proformas) : [];
  const sansProforma = estDemandeMaintenance(v) && !proformas.length;
  const motifSansProforma = sansProforma ? String(v.motifSansProforma || "").trim().slice(0, 300) : "";
  const chauffeurs = chauffeurPropose(v) ? nettoyerChauffeurs(v) : [];
  const chauffeur = chauffeurs.join(", ");
  const posteHse = estServiceHse(v) ? String(v.posteHse || "").replace(/\s+/g, " ").trim().slice(0, 100) : "";
  return {
    champs: {
      type: v.type, typeNom: t.nom, poste: t.poste, service: v.service, sites, site: sites.join(", "), date: v.date,
      mois: moisDe(v.date), objet: String(v.objet || "").trim(), camions, camion: camions.join(", "),
      lignes, montant, frais, total, mode: v.mode, benef, groupe,
      beneficiaires,
      wave: groupe.length ? "" : String(v.wave || "").replace(/[^\d+]/g, ""), executant: v.executant || "",
      executantNom: v.executantNom || "", obs: v.obs || "", modele: v.modele || "",
      fournisseur: String(v.fournisseur || "").trim(), cause: v.cause || "", devis: v.devis || "",
      palier: circ.palier.nom, circuit: circ.etapes, etape: 0, statut: "attente", refus: null,
      proformas, sansProforma, motifSansProforma, chauffeur, chauffeurs, posteHse,
    },
    valeurs: { ...v, chauffeur, chauffeurs, posteHse, beneficiaires, proformas, sansProforma, motifSansProforma, lignes, montant, frais, total, benef, groupe: groupe.length ? groupe : null, camions, camion: camions.join(", "), sites, site: sites.join(", ") },
  };
}

/**
 * Nouvelle demande. `num` est attribué par le serveur (compteur du mois).
 * @param v       valeurs du formulaire
 * @param photos  [{id, label, at}] déjà envoyées dans Storage
 */
/** Achats répétés (90 jours) gardés dans la demande avec leur motif, ou null */
function repetitionDe(valeurs, autres) {
  const achats = achatsRepetes(valeurs, autres);
  return achats.length ? { jours: JOURS_REPETITION, motif: String(valeurs.motifRepetition || "").trim().slice(0, 300), achats } : null;
}

export function creerDemande(v, u, config, { now, num, photos = [], autres = [] }) {
  const ent = controlerEntrainement(v, now);
  if (ent) refus(ent);
  const { champs, valeurs } = champsSaisis(v, config);
  const ctl = controlerDemande(valeurs, { config, photos, autres });
  if (ctl.bloquant) refus(ctl.checks.find((c) => c.s === "ko").m);
  champs.circuit = sansAutoValidationHse(champs.circuit, u.nom);
  return {
    ...champs, num, photos, repetition: repetitionDe(valeurs, autres),
    ...(estDemandeEntrainement(champs) ? { entrainement: true } : {}),
    demandeur: { uid: u.uid || null, nom: String(v.demandeurNom || u.nom || "").trim() },
    paiement: null, recuPaiement: null, justificatif: null, annulation: null, etat: "attente",
    createdAt: now, updatedAt: now,
    histo: [histo(u, now, "Demande créée")],
  };
}

export function valider(d, u, config, { now, note = "" }) {
  if (infosEnAttente(d)) refus("Des informations ont été demandées au demandeur : validation possible après sa réponse.");
  if (!peutValider(d, u, config)) refus("Vous ne pouvez pas valider cette étape.");
  if (fournisseurManquant(d)) refus("Fournisseur manquant : la demande doit être corrigée avant validation.");
  const c = copie(d);
  const etape = c.circuit[c.etape];
  etape.fait = { at: now, by: signature(u), note };
  c.histo.push(histo(u, now, `Validé : ${etape.label}`, note));
  if (c.etape >= c.circuit.length - 1) {
    c.statut = "valide";
    c.histo.push(histo(u, now, "Demande validée — à payer"));
  } else {
    c.etape += 1;
  }
  c.updatedAt = now;
  return c;
}

export function refuser(d, u, config, { now, motif }) {
  if (!peutRefuser(d, u, config)) refus("Vous ne pouvez pas refuser cette demande.");
  const m = String(motif || "").trim();
  if (m.length < 4) refus("Indiquez le motif du refus.");
  const c = copie(d);
  c.statut = "refuse";
  c.refus = { at: now, by: signature(u), motif: m };
  c.histo.push(histo(u, now, "Refusée", m));
  c.updatedAt = now;
  return c;
}

/** Paiement refusé (point 19) : la demande revient au demandeur, qui la corrige et la renvoie (circuit repris au début) */
export function refuserPaiement(d, u, config, { now, motif }) {
  if (!peutRefuserPaiement(d, u)) refus("Vous ne pouvez pas refuser le paiement de cette demande.");
  const m = String(motif || "").trim();
  if (m.length < 4) refus("Indiquez le motif du refus de paiement.");
  const c = copie(d);
  c.statut = "refuse";
  c.refus = { at: now, by: signature(u), motif: m, paiement: true };
  c.histo.push(histo(u, now, "Paiement refusé — renvoyée au demandeur pour correction", m));
  c.updatedAt = now;
  return c;
}

export function payer(d, u, config, { now, mode, ref = "", photo = null }) {
  if (estDemandeEntrainement(d)) refus(MESSAGE_PAIEMENT_ENTRAINEMENT);
  if (!peutPayer(d, u)) refus("Vous ne pouvez pas enregistrer le paiement de cette demande.");
  if (!modePermis(d.type, mode || d.mode)) refus(MESSAGE_RATION_WAVE);
  const c = copie(d);
  // Demande déjà payée en partie : le paiement solde le reste, enregistré comme dernier acompte
  if (acomptesDe(d).length) {
    const reste = resteAPayer(d);
    c.acomptes = [...acomptesDe(d), { id: `a${acomptesDe(d).length + 1}`, at: now, date: new Date(now).toISOString().slice(0, 10), montant: reste, mode: mode || c.mode, ref: String(ref).trim(), by: signature(u), recus: photo ? [photo] : [], solde: true }];
    if (photo) c.recusPaiement = [...(d.recusPaiement || []), { id: `r${(d.recusPaiement || []).length + 1}`, at: now, by: signature(u), photo, note: "Paiement du reste", acompteId: c.acomptes.at(-1).id }];
  }
  c.paiement = { at: now, by: signature(u), mode: mode || c.mode, ref: String(ref).trim(), photo, ...(acomptesDe(d).length ? { acomptes: true } : {}) };
  c.mode = mode || c.mode;
  c.histo.push(histo(u, now, acomptesDe(d).length ? "Paiement du reste — demande soldée" : "Paiement effectué", c.paiement.ref));
  c.updatedAt = now;
  return c;
}

/**
 * Acompte (paiement partiel, demande du SAF du 23/10/2026) : date, montant (jamais plus que le reste), mode, référence,
 * reçu facultatif. Le dernier acompte qui solde la demande la passe « Payée » (paiement posé).
 */
export function payerAcompte(d, u, config, { now, montant, mode, date = "", ref = "", photo = null }) {
  if (estDemandeEntrainement(d)) refus(MESSAGE_PAIEMENT_ENTRAINEMENT);
  if (!peutPayer(d, u)) refus("Vous ne pouvez pas enregistrer de paiement sur cette demande.");
  if (!modePermis(d.type, mode || d.mode)) refus(MESSAGE_RATION_WAVE);
  const m = Math.round(Number(montant) || 0);
  const erreur = controlerAcompte(d, m);
  if (erreur) refus(erreur);
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? String(date) : new Date(now).toISOString().slice(0, 10);
  const c = copie(d);
  const id = `a${acomptesDe(d).length + 1}`;
  c.acomptes = [...acomptesDe(d), { id, at: now, date: jour, montant: m, mode: mode || c.mode, ref: String(ref).trim(), by: signature(u), recus: photo ? [photo] : [] }];
  if (photo) c.recusPaiement = [...(d.recusPaiement || []), { id: `r${(d.recusPaiement || []).length + 1}`, at: now, by: signature(u), photo, note: `Acompte du ${jour.split("-").reverse().join("/")}`, acompteId: id }];
  const reste = resteAPayer(c);
  c.histo.push(histo(u, now, `Acompte de ${new Intl.NumberFormat("fr-FR").format(m)} F (${mode || c.mode})`, reste ? `Reste à payer : ${new Intl.NumberFormat("fr-FR").format(reste)} F` : "Demande soldée"));
  if (!reste) {
    c.paiement = { at: now, by: signature(u), mode: mode || c.mode, ref: String(ref).trim(), photo, acomptes: true };
    c.mode = mode || c.mode;
  }
  c.updatedAt = now;
  return c;
}

/** Reçu de paiement ou preuve de transfert (Wave, banque), joint par la caisse après le paiement */
export function joindreRecuPaiement(d, u, config, { now, photo, photos = [], note = "", acompteId = "" }) {
  if (!peutJoindreRecuPaiement(d, u)) refus("Vous ne pouvez pas joindre le reçu de paiement de cette demande.");
  const fichiers = [...(photo ? [photo] : []), ...(photos || [])].filter(Boolean);
  if (!fichiers.length) refus("Joignez au moins un reçu (photo ou PDF).");
  const c = copie(d);
  const acompte = acompteId ? acomptesDe(d).find((x) => x.id === acompteId) : null;
  const base = (d.recusPaiement || []).length;
  const nouveaux = fichiers.map((f, i) => ({ id: `r${base + i + 1}`, at: now, by: signature(u), photo: f, note: String(note).trim(), ...(acompte ? { acompteId: acompte.id } : {}) }));
  c.recusPaiement = [...(d.recusPaiement || []), ...nouveaux];
  if (!c.recuPaiement) c.recuPaiement = { at: now, by: signature(u), photo: fichiers[0], note: String(note).trim() }; // ancien champ, pour les écrans existants
  if (acompte) c.acomptes = acomptesDe(d).map((x) => (x.id === acompte.id ? { ...x, recus: [...(x.recus || []), ...fichiers] } : x));
  c.histo.push(histo(u, now, `Reçu de paiement joint (${fichiers.length})${acompte ? ` — acompte du ${String(acompte.date).split("-").reverse().join("/")}` : ""}`, String(note).trim()));
  c.updatedAt = now;
  return c;
}

/** Pièce justificative de la dépense (facture, ticket, bon), jointe par le demandeur ; photo des articles pour un achat */
/** Pièce justificative acceptée (demande du SAF du 26/10/2026) : la preuve de transfert Wave ne prouve pas l'usage des fonds */
export const NATURES_JUSTIFICATIF = { facture: "Facture", recu_achat: "Reçu d'achat", recu_prestation: "Reçu de prestation de service" };
export const MESSAGE_NATURE_JUSTIFICATIF = "Choisissez le document joint : facture, reçu d'achat ou reçu de prestation de service. La preuve de transfert Wave n'est pas une pièce justificative.";
export const libelleNatureJustificatif = (j) => NATURES_JUSTIFICATIF[j?.nature] || "";

export function joindreJustificatif(d, u, config, { now, photo, photoArticles = null, note = "", sansRecu = "", nature = "" }) {
  if (!peutJoindreJustificatif(d, u)) refus("Vous ne pouvez pas joindre la pièce justificative de cette demande.");
  // Pas de reçu (dépannage sur la route, paiement sur place…) : motif, puis validation manuelle de la Direction
  const motif = String(sansRecu || "").trim();
  if (motif) {
    if (motif.length < 4) refus("Indiquez le motif d'absence de reçu.");
    const c = copie(d);
    c.justificatif = { at: now, by: signature(u), sansRecu: true, motif: motif.slice(0, 300), validation: "attente", ...(photo ? { photo } : {}), note: String(note).trim() };
    c.histo.push(histo(u, now, "Sans reçu : motif indiqué (validation de la Direction attendue)", motif.slice(0, 300)));
    c.updatedAt = now;
    return c;
  }
  if (!NATURES_JUSTIFICATIF[nature]) refus(MESSAGE_NATURE_JUSTIFICATIF);
  if (!photo) refus("La photo de la pièce justificative est obligatoire.");
  if (exigePhotoArticles(d) && !photoArticles) refus("La photo des articles achetés est obligatoire.");
  const c = copie(d);
  c.justificatif = { at: now, by: signature(u), nature, photo, ...(photoArticles ? { photoArticles } : {}), note: String(note).trim() };
  c.histo.push(histo(u, now, `Pièce justificative jointe : ${NATURES_JUSTIFICATIF[nature]}`, c.justificatif.note));
  c.updatedAt = now;
  return c;
}

/** Opération sans reçu : la Direction valide (justifiée) ou refuse (le justificatif est de nouveau attendu) */
export function deciderSansRecu(d, u, config, { now, decision, note = "" }) {
  if (!(Array.isArray(u?.roles) && u.roles.includes("DG"))) refus("Validation réservée à la Direction.");
  if (!(d.justificatif?.sansRecu && d.justificatif.validation === "attente")) refus("Aucune opération sans reçu à valider sur cette demande.");
  const n = String(note).trim();
  if (decision === "refuser" && n.length < 4) refus("Indiquez le motif du refus.");
  const c = copie(d);
  if (decision === "valider") c.justificatif = { ...c.justificatif, validation: "validee", validePar: signature(u), valideLe: now, noteDirection: n };
  else c.justificatif = null;
  c.histo.push(histo(u, now, decision === "valider" ? "Opération sans reçu validée par la Direction" : "Opération sans reçu refusée : justificatif attendu", n));
  c.updatedAt = now;
  return c;
}

/** Demande d'informations complémentaires au demandeur (v108) : la demande reste en attente à la même étape */
export function demanderInfos(d, u, config, { now, question }) {
  if (!peutDemanderInfos(d, u, config)) refus("Vous ne pouvez pas demander d'informations sur cette demande.");
  const q = String(question || "").trim();
  if (q.length < 5) refus("Précisez les informations demandées.");
  const c = copie(d);
  const echanges = (c.infos?.echanges || []).concat([{ sorte: "question", at: now, by: signature(u), texte: q.slice(0, 1000), etape: c.circuit?.[c.etape]?.label || "" }]);
  c.infos = { attente: true, echanges };
  c.histo.push(histo(u, now, "Informations demandées au demandeur", q.slice(0, 300)));
  c.updatedAt = now;
  return c;
}

/** Réponse du demandeur : texte et / ou photos ; la validation reprend à la même étape */
export function repondreInfos(d, u, config, { now, reponse, photos = [] }) {
  if (!peutRepondreInfos(d, u)) refus("Vous ne pouvez pas répondre à cette demande d'informations.");
  const r = String(reponse || "").trim();
  if (r.length < 2 && !photos.length) refus("Indiquez les informations demandées (texte ou photo).");
  const c = copie(d);
  const echanges = (c.infos?.echanges || []).concat([{ sorte: "reponse", at: now, by: signature(u), texte: r.slice(0, 1000), photos }]);
  c.infos = { attente: false, echanges };
  c.histo.push(histo(u, now, "Informations fournies", r.slice(0, 300)));
  c.updatedAt = now;
  return c;
}

/** Recopie l'état affiché dans la demande (appelé par le serveur après chaque action) */
export const avecEtat = (d) => ({ ...d, etat: etatDe(d) });

/** Modification : la demande repart en attente à l'étape 0, circuit recalculé, paiement et reçu effacés */
export function modifier(d, v, u, config, { now, nouvellesPhotos = [], autres = [] }) {
  if (!peutModifier(d, u)) refus("Vous ne pouvez pas modifier cette demande.");
  const ent = controlerEntrainement(v, now, d);
  if (ent) refus(ent);
  const photos = (d.photos || []).concat(nouvellesPhotos);
  const { champs, valeurs } = champsSaisis(v, config);
  const ctl = controlerDemande({ ...valeurs, id: d.id, num: d.num }, { config, photos, autres });
  if (ctl.bloquant) refus(ctl.checks.find((c) => c.s === "ko").m);
  const nomDemandeur = String(v.demandeurNom || "").trim();
  champs.circuit = sansAutoValidationHse(champs.circuit, d.demandeur?.nom || u.nom);
  // Modification en réponse à une demande d'informations (v109) : les validations déjà données sont gardées et la
  // demande revient directement à l'étape qui a posé la question (même circuit, même étape)
  const enReponse = infosEnAttente(d);
  if (enReponse) Object.assign(champs, { circuit: d.circuit, etape: d.etape, palier: d.palier, statut: "attente", refus: null });
  const c = {
    ...copie(d), ...champs, photos, repetition: repetitionDe({ ...valeurs, id: d.id, num: d.num }, autres),
    demandeur: d.demandeur && d.demandeur.nom === nomDemandeur ? d.demandeur : { uid: u.uid || null, nom: nomDemandeur },
    paiement: null, recu: null, recuPaiement: null, justificatif: null, updatedAt: now,
  };
  if (enReponse) {
    const changes = champsModifies(d, c);
    const texte = `Demande modifiée${changes.length ? ` : ${changes.join(", ")}` : ""}${String(v.reponseInfos || "").trim() ? ` — ${String(v.reponseInfos).trim()}` : ""}`.slice(0, 1000);
    c.infos = { attente: false, echanges: (d.infos?.echanges || []).concat([{ sorte: "reponse", at: now, by: signature(u), texte, photos: nouvellesPhotos, modification: true }]) };
    c.histo = (d.histo || []).concat([histo(u, now, "Modifiée en réponse aux informations demandées", texte.slice(0, 300))]);
    return c;
  }
  c.histo = (d.histo || []).concat([histo(u, now, "Modifiée et renvoyée en validation")]);
  return c;
}

/** Ce qui a changé entre deux versions d'une demande (libellés lisibles, pour l'historique) */
export function champsModifies(avant, apres) {
  const f = (x) => JSON.stringify(x ?? null);
  return [
    ["objet", "objet"], ["total", "montant"], ["lignes", "lignes"], ["fournisseur", "fournisseur"], ["benef", "bénéficiaire"],
    ["mode", "mode de paiement"], ["wave", "numéro Wave"], ["site", "site"], ["camion", "camion(s)"], ["obs", "observations"],
    ["proformas", "proformas"], ["groupe", "personnes"], ["date", "date"],
  ].filter(([k]) => f(avant[k]) !== f(apres[k])).map(([, l]) => l)
    .concat((apres.photos || []).length > (avant.photos || []).length ? ["photos ajoutées"] : []);
}

export function annuler(d, u, config, { now, motif = "" }) {
  if (!peutAnnuler(d, u)) refus("Vous ne pouvez pas annuler cette demande.");
  if (!annulationParDemandeur(d, u) && String(motif || "").trim().length < 4) refus("Indiquez le motif de l'annulation.");
  const c = copie(d);
  c.statut = "annule";
  c.annulation = { at: now, by: signature(u), motif: String(motif).trim() };
  c.histo.push(histo(u, now, "Annulée", c.annulation.motif));
  c.updatedAt = now;
  return c;
}
