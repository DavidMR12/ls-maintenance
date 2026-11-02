// Rapports d'activité (cahier « Pointage et rapport d'activité » V1.1, §11 à §13, ACT-01, ACT-04 à ACT-06) — logique pure.
// Décision de David du 02/11/2026 : on commence par les coursiers et la Finance ; les autres métiers suivront.
// Le métier vient du rôle du compte. Aucun montant ici : une activité ne vaut ni paiement ni ration.

const DEMANDEUR = { k: "demandeur", label: "Demandeur" };
const REFERENCE = { k: "reference", label: "Référence" };
const DESTINATION = { k: "destination", label: "Destination" };
const DESTINATAIRE = { k: "destinataire", label: "Destinataire" };
const PERIODE = { k: "periode", label: "Période" };
const NOMBRE = { k: "quantite", label: "Nombre de pièces ou dossiers", nombre: true };

export const CATALOGUE = {
  coursier: [
    { code: "COU01", libelle: "Dépôt de courrier", champs: [DEMANDEUR, REFERENCE, DESTINATION, DESTINATAIRE], preuve: "Accusé ou confirmation nominative" },
    { code: "COU02", libelle: "Retrait de document", champs: [{ k: "lieu", label: "Lieu" }, REFERENCE, { ...NOMBRE, label: "Nombre de pièces" }, DESTINATAIRE], preuve: "Confirmation de collecte et de remise" },
    { code: "COU03", libelle: "Dépôt bancaire", champs: [{ k: "banque", label: "Banque" }, { k: "reference", label: "Référence du bordereau" }], preuve: "Bordereau" },
    { code: "COU04", libelle: "Retrait autorisé", champs: [{ k: "reference", label: "Demande de caisse liée" }, { k: "beneficiaire", label: "Bénéficiaire prévu" }], preuve: "Justificatif" },
    { code: "COU05", libelle: "Achat ou enlèvement", champs: [{ k: "reference", label: "Demande d'achat" }, { k: "fournisseur", label: "Fournisseur" }, { k: "article", label: "Article" }, { ...NOMBRE, label: "Quantité" }], preuve: "Bon ou facture" },
    { code: "COU06", libelle: "Livraison de pièces", champs: [{ k: "destination", label: "Véhicule ou site bénéficiaire" }, { k: "article", label: "Article" }, { ...NOMBRE, label: "Quantité" }, DESTINATAIRE], preuve: "Bon de livraison" },
    { code: "COU07", libelle: "Démarche administrative", champs: [{ k: "organisme", label: "Organisme" }, { k: "reference", label: "Dossier" }, { k: "suite", label: "Prochaine étape" }], preuve: "Récépissé" },
    { code: "COU08", libelle: "Autre course", champs: [{ k: "objet", label: "Objet de la course", requis: true }, DEMANDEUR, DESTINATION], preuve: "Preuve adaptée" },
  ],
  finance: [
    ...[["FIN01", "Saisie comptable"], ["FIN02", "Contrôle de facture"], ["FIN03", "Rapprochement bancaire"], ["FIN04", "Clôture"], ["FIN05", "Justification d'écart"], ["FIN06", "Reporting"]],
    ...[["TRE01", "Préparation de paiement"], ["TRE02", "Validation de ration"], ["TRE03", "Contrôle de caisse"], ["TRE04", "Règlement fournisseur"], ["TRE05", "Suivi d'engagement"], ["TRE06", "Recouvrement"]],
  ].map(([code, libelle]) => ({ code, libelle, champs: [REFERENCE, PERIODE, NOMBRE], preuve: "Référence de l'opération" }))
    .concat([{ code: "FIN99", libelle: "Autre", champs: [{ k: "objet", label: "Objet", requis: true }, REFERENCE], preuve: "Référence" }]),
};

export const STATUTS_ACTIVITE = { terminee: "Terminée", en_cours: "En cours", bloquee: "Bloquée", annulee: "Annulée" };
export const ETATS_ACTIVITE = {
  soumise: { libelle: "À valider", classe: "bg-amber-100 text-amber-900" },
  validee: { libelle: "Validée", classe: "bg-emerald-100 text-emerald-800" },
  retournee: { libelle: "Retournée", classe: "bg-red-100 text-red-800" },
};

const ROLES_METIER = { COURSIER: "coursier", RAF: "finance", CAISSE: "finance" };
export const metierDe = (session) => ROLES_METIER[session?.roleCaisse] || null;
/** La RAF et la Direction valident ; jamais sa propre ligne (ORG-08) */
export const peutValiderActivites = (session) => ["DG", "RAF"].includes(session?.roleCaisse) || !!session?.support;
export const activiteDe = (metier, code) => (CATALOGUE[metier] || []).find((a) => a.code === code) || null;

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Ligne propre, limitée aux champs de l'activité choisie */
export function nettoyerActivite(v, metier) {
  const a = activiteDe(metier, v?.code);
  const champs = {};
  for (const c of a?.champs || []) {
    const x = texte(v?.champs?.[c.k]);
    if (x) champs[c.k] = c.nombre ? Number(x) : x;
  }
  return { code: a?.code || "", libelle: a?.libelle || "", champs, statut: v?.statut in STATUTS_ACTIVITE ? v.statut : "", resultat: texte(v?.resultat, 400), motif: texte(v?.motif, 300) };
}

/** ACT-01, ACT-06 : résultat réel obligatoire ; une course échouée est un résultat avec motif, pas une tâche « terminée » */
export function controlerActivite(l, metier) {
  const a = activiteDe(metier, l.code);
  if (!a) return "Choisir l'activité.";
  for (const c of a.champs) {
    if (c.requis && !l.champs?.[c.k]) return `Indiquer : ${c.label}.`;
    if (c.nombre && l.champs?.[c.k] !== undefined && !(Number(l.champs[c.k]) >= 0)) return `${c.label} : nombre attendu.`;
  }
  if (!STATUTS_ACTIVITE[l.statut]) return "Choisir le statut.";
  if (["bloquee", "annulee"].includes(l.statut) && l.motif.length < 4) return "Indiquer le motif du blocage ou de l'annulation.";
  if (l.resultat.length < 4 || /^(fait|ok|rien)\.?$/i.test(l.resultat)) return "Décrire le résultat obtenu (« fait » ne suffit pas).";
  return null;
}
