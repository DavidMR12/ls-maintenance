// Rapports d'activité (cahier « Pointage et rapport d'activité » V1.1, §11 à §13, ACT-01, ACT-04 à ACT-06) — logique pure.
// v161 : coursiers et Finance ; v170 : tous les métiers (§14, ACT-08). Le métier vient du poste du compte ou de la liste du personnel, puis du rôle ;
// jamais de métier par défaut : une fonction inconnue n'hérite ni du menu Finance ni du menu chauffeur.
// Aucun montant ici : une activité ne vaut ni paiement ni ration.

const DEMANDEUR = { k: "demandeur", label: "Demandeur" };
const REFERENCE = { k: "reference", label: "Référence" };
const DESTINATION = { k: "destination", label: "Destination" };
const DESTINATAIRE = { k: "destinataire", label: "Destinataire" };
const PERIODE = { k: "periode", label: "Période" };
const NOMBRE = { k: "quantite", label: "Nombre de pièces ou dossiers", nombre: true };
const ECHEANCE = { k: "echeance", label: "Échéance" };
const DOSSIER = { k: "dossier", label: "Dossier" };
const SITE = { k: "site", label: "Site ou chantier" };
const LIEU = { k: "lieu", label: "Lieu" };
const OBJET = { k: "objet", label: "Objet", requis: true };
const DUREE = { k: "duree", label: "Durée (minutes)", nombre: true };
const TICKET = { k: "ticket", label: "N° du ticket ou de l'OT" };
const CAMION = { k: "camion", label: "Camion" };
const BON = { k: "bon", label: "N° du bon" };
const ENGIN = { k: "engin", label: "Engin" };
const CHANTIER = { k: "chantier", label: "Chantier" };
const HORAMETRE = { k: "horametre", label: "Horamètre", nombre: true };
const ARTICLE = { k: "article", label: "Article" };
const QUANTITE = { k: "quantite", label: "Quantité", nombre: true };
const MOUVEMENT = { k: "reference", label: "Référence du mouvement de stock" };
const UNITE = (choix) => ({ k: "unite", label: "Unité", choix });
const PRODUCTION = { k: "production", label: "Production mesurée", nombre: true, unite: "unite" };
const TONNAGE = [PRODUCTION, UNITE(["tonnes", "m³"])];
const PANNE = "Une panne se déclare par « Déclarer une panne » : elle a un seul dossier Maintenance. Notez ici son numéro.";

/** Un menu : codes numérotés, et toujours « Autre » avec son objet obligatoire */
function menu(prefixe, libelles, champs, preuve, autres = {}) {
  return [
    ...libelles.map((libelle, i) => ({ code: `${prefixe}${String(i + 1).padStart(2, "0")}`, libelle, champs, preuve, ...autres })),
    { code: `${prefixe}99`, libelle: "Autre", champs: [OBJET, ...champs.filter((c) => c.k !== "objet")], preuve, ...autres },
  ];
}

const CHAUFFEUR = [
  { code: "CHA01", libelle: "Contrôle avant départ", champs: [CAMION, { k: "compteur", label: "Compteur", nombre: true }], preuve: "Fiche de contrôle" },
  ...[["CHA02", "Mission"], ["CHA03", "Chargement"], ["CHA04", "Transport"], ["CHA05", "Déchargement"]].map(([code, libelle]) => ({
    code, libelle, champs: [CAMION, { k: "compteurDepart", label: "Compteur au départ", nombre: true }, { k: "compteurArrivee", label: "Compteur à l'arrivée", nombre: true }, { k: "trajet", label: "Trajet" }, BON, { k: "rotations", label: "Rotations", nombre: true }, ...TONNAGE], preuve: "Bon de transport",
  })),
  { code: "CHA06", libelle: "Attente", champs: [CAMION, LIEU, DUREE], preuve: "Preuve adaptée" },
  { code: "CHA07", libelle: "Relais", champs: [CAMION, LIEU, { k: "relais", label: "Chauffeur relais" }], preuve: "Preuve adaptée" },
  { code: "CHA08", libelle: "Incident", champs: [CAMION, LIEU, TICKET], preuve: "Photo de l'incident", note: PANNE },
];
const CHAUFFEUR_AUTRE = { code: "CHA99", libelle: "Autre", champs: [OBJET, CAMION], preuve: "Preuve adaptée" };
const OPERATEUR_CHAMPS = [ENGIN, HORAMETRE, CHANTIER, DUREE, PRODUCTION, UNITE(["tonnes", "m³", "m²", "mètres"])];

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
    .concat(["Ouverture de caisse", "Encaissement", "Décaissement", "Rapprochement", "Justification", "Clôture journalière"].map((libelle, i) => ({
      code: `CAI0${i + 1}`, libelle, champs: [{ k: "reference", label: "Référence du mouvement" }, { k: "piece", label: "Référence de la pièce" }], preuve: "Pièce de caisse", note: "Ce rapport renvoie au mouvement de la Caisse : il ne le remplace pas.",
    })))
    .concat([{ code: "FIN99", libelle: "Autre", champs: [{ k: "objet", label: "Objet", requis: true }, REFERENCE], preuve: "Référence" }]),
  assistant: menu("ASS", ["Gestion de courrier", "Préparation de réunion", "Prise de rendez-vous", "Classement", "Transmission de dossier", "Accueil de visiteur", "Préparation de mission", "Réservation autorisée", "Suivi de demande"],
    [DEMANDEUR, DOSSIER, ECHEANCE, DESTINATAIRE], "Accusé ou confirmation", { note: "Décrivez la tâche, sans contenu confidentiel." }),
  rh: menu("RH", ["Dossier salarié", "Recrutement", "Contrat", "Absence", "Planning", "Contrôle du pointage", "Préparation de la paie", "Formation"],
    [{ k: "dossier", label: "Identifiant du dossier" }, { k: "avancement", label: "Avancement" }], null, { note: "Identifiant du dossier seulement : aucun document médical, aucun détail personnel." }),
  achats: menu("ACH", ["Consultation", "Demande de devis", "Comparaison", "Commande", "Relance", "Réception", "Litige fournisseur"],
    [{ k: "reference", label: "Demande ou commande liée" }, { k: "fournisseur", label: "Fournisseur" }, { k: "delai", label: "Délai" }], "Devis, bon ou accusé"),
  commercial: menu("COM", ["Prospection", "Rendez-vous", "Devis", "Offre", "Relance", "Suivi client", "Réclamation"],
    [{ k: "client", label: "Client ou dossier" }, { k: "suite", label: "Prochaine action" }], "Compte rendu"),
  informatique: menu("INF", ["Ticket", "Incident", "Assistance", "Maintenance", "Paramétrage", "Formation", "Déploiement"],
    [{ k: "ticket", label: "N° du ticket" }, DUREE, { k: "resolution", label: "Résolution" }, { k: "validation", label: "Validation par l'utilisateur" }], "Capture ou confirmation"),
  direction: menu("DIR", ["Réunion", "Décision", "Validation", "Visite", "Suivi d'objectif", "Coordination"],
    [{ k: "objet", label: "Objet" }, { k: "decision", label: "Décision" }, { k: "responsable", label: "Responsable" }, ECHEANCE], "Compte rendu"),
  chauffeur: [...CHAUFFEUR, CHAUFFEUR_AUTRE],
  operateur: menu("OPE", ["Contrôle de l'engin", "Excavation", "Chargement", "Nivellement", "Compactage", "Attente", "Transfert"], OPERATEUR_CHAMPS, "Bon ou fiche de production"),
  superviseur: menu("SUP", ["Contrôle de l'effectif", "Affectations", "Suivi de production", "Contrôle des bons", "Contrôle des dépenses", "Coordination", "Prévention", "Rapport de site"],
    [SITE, REFERENCE, { k: "effectif", label: "Effectif concerné", nombre: true }], "Fiche ou photo"),
  maintenance: menu("MNT", ["Diagnostic", "Préventif", "Réparation", "Contrôle", "Demande de pièce", "Essai", "Remise en service"],
    [TICKET, { k: "materiel", label: "Véhicule ou engin" }, { k: "technicien", label: "Technicien" }], "Photo de l'intervention", { note: "Le dossier reste dans la Maintenance : notez ici son numéro, sans le refaire." }),
  hse: menu("HSE", ["Causerie", "Contrôle des EPI", "Inspection", "Incident", "Analyse de risque", "Action corrective"],
    [SITE, { k: "participants", label: "Participants", nombre: true }, { k: "controle", label: "Contrôle effectué" }, { k: "observation", label: "Observation" }], "Preuve proportionnée"),
  logistique: menu("LOG", ["Réception", "Sortie", "Inventaire", "Transfert", "Préparation", "Livraison"], [ARTICLE, QUANTITE, MOUVEMENT, { k: "receptionnaire", label: "Réceptionnaire" }], "Bon ou photo"),
  entretien: menu("ENT", ["Nettoyage des bureaux", "Nettoyage des sanitaires", "Nettoyage des espaces communs", "Réapprovisionnement des produits", "Signalement d'un problème"], [LIEU], "Photo facultative"),
  gardiennage: menu("GAR", ["Prise de poste", "Ronde", "Contrôle des entrées et sorties", "Main courante", "Incident", "Passation"], [LIEU, { k: "reference", label: "Référence" }], "Photo facultative"),
};

export const METIERS = {
  coursier: "Coursier", finance: "Finance et caisse", assistant: "Assistants et accueil", rh: "Ressources humaines", achats: "Achats", commercial: "Commercial", informatique: "Informatique",
  direction: "Direction", chauffeur: "Chauffeur", operateur: "Opérateur d'engin", superviseur: "Superviseur", maintenance: "Maintenance", hse: "HSE", logistique: "Magasin et logistique", entretien: "Entretien des locaux", gardiennage: "Gardiennage",
};

export const STATUTS_ACTIVITE = { terminee: "Terminée", en_cours: "En cours", bloquee: "Bloquée", annulee: "Annulée" };
export const ETATS_ACTIVITE = {
  soumise: { libelle: "À valider", classe: "bg-amber-100 text-amber-900" },
  validee: { libelle: "Validée", classe: "bg-emerald-100 text-emerald-800" },
  retournee: { libelle: "Retournée", classe: "bg-red-100 text-red-800" },
  contestee: { libelle: "Participation contestée", classe: "bg-slate-200 text-slate-700" },
};

const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
// Du plus précis au plus général : le premier qui correspond décide (« coursier maintenancier » : coursier ; « superviseur HSE » : HSE)
const POSTES_METIER = [
  [/COURSIER/, "coursier"], [/GARDIEN/, "gardiennage"], [/MENAGER|TECHNICIEN DE SURFACE|ENTRETIEN/, "entretien"], [/HSE/, "hse"],
  [/COMPTABLE|FINANCI|CAISS/, "finance"], [/(^|[^A-Z])RH([^A-Z]|$)|RESSOURCES HUMAINES/, "rh"], [/DIRECTION GENERALE|GERANT|COORDINATEUR DES OPERATIONS|RESPONSABLE EXPLOITATION/, "direction"],
  [/MAINTENAN|MECANICIEN|PNEUMATICIEN|GRAISSEUR/, "maintenance"], [/LOGISTIQUE|MAGASIN/, "logistique"], [/ACHAT|APPROVISIONN/, "achats"], [/COMMERCIAL/, "commercial"], [/INFORMATIQUE|DASHCAM|VIDEO/, "informatique"],
  [/SUPERVISEUR|CHEF CHAUFFEUR/, "superviseur"], [/OPERATEUR|CONDUCTEUR D.?ENGIN/, "operateur"], [/CHAUFFEUR/, "chauffeur"], [/ASSISTANT|SECRETAIRE|ACCUEIL|STANDARD/, "assistant"],
];
const CATEGORIES_METIER = { "CONDUITE POIDS LOURDS": "chauffeur", "CONDUITE D'ENGINS": "operateur", MAINTENANCE: "maintenance", MANUTENTION: "logistique", "DIRECTION DE SITE": "superviseur" };
const ROLES_METIER = { COURSIER: "coursier", RAF: "finance", CAISSE: "finance", HSE: "hse", TECH: "maintenance", DG: "direction", N1: "direction", OPS: "direction" };

/** Métier d'une personne : poste, puis catégorie du personnel, puis rôle du compte ; sinon aucun (ACT-08) */
export function metierDe(p) {
  const poste = sansAccent(p?.poste);
  for (const [motif, metier] of POSTES_METIER) if (motif.test(poste)) return metier;
  return CATEGORIES_METIER[sansAccent(p?.categorie)] || ROLES_METIER[p?.roleCaisse] || null;
}

const VALIDES_ROLE = {
  RAF: ["coursier", "finance", "assistant", "rh", "achats", "commercial", "informatique", "entretien", "gardiennage"],
  OPS: ["chauffeur", "operateur", "superviseur", "logistique"], N1: ["chauffeur", "operateur", "superviseur", "logistique"], TECH: ["maintenance"], HSE: ["hse"],
};
const TERRAIN = ["chauffeur", "operateur", "logistique", "entretien", "gardiennage"];

/** ACT-04 : métiers dont la personne valide les lignes. Les superviseurs changent de site : pas de limite par site, comme au Pointage. */
export function metiersValides(p) {
  if (p?.roleCaisse === "DG" || p?.support) return Object.keys(METIERS);
  const metier = metierDe(p);
  return [...new Set([...(VALIDES_ROLE[p?.roleCaisse] || []), ...(metier === "superviseur" ? TERRAIN : []),
    ...(metier === "maintenance" && p?.roleMaintenance === "responsable" ? ["maintenance"] : []),
    ...(metier === "hse" && /RHSE|RESPONSABLE/.test(sansAccent(p?.poste)) ? ["hse"] : [])])];
}
export const peutValiderActivites = (p) => metiersValides(p).length > 0;
/** Jamais sa propre ligne, ni celle qu'on a saisie pour quelqu'un, ni une activité à laquelle on a participé (ORG-08).
 *  Activité commune (ACT-02) : seule la ligne d'origine se décide, la décision vaut pour les participants. */
export const peutDeciderActivite = (p, l) => metiersValides(p).includes(l?.metier) && l?.uid !== p?.uid && l?.saisiePar?.uid !== p?.uid
  && !l?.communeDe && !(l?.participants || []).some((x) => x.uid === p?.uid);

export const MAX_PARTICIPANTS = 30;
/** Autres participants d'une activité commune : noms sans doublon, sans l'auteur */
export function nettoyerParticipants(liste, auteur) {
  if (!Array.isArray(liste)) return [];
  const noms = [...new Set(liste.map((n) => String(n ?? "").trim()).filter((n) => n && n !== auteur))];
  if (noms.length > MAX_PARTICIPANTS) throw new Error(`${MAX_PARTICIPANTS} participants au plus.`);
  return noms;
}

/** Saisie assistée : le responsable du terrain pour une personne sans téléphone (les 46 chauffeurs de Tongon n'ont pas de compte) */
export const metiersAssistes = (p) => (["DG", "OPS", "N1"].includes(p?.roleCaisse) || p?.support || metierDe(p) === "superviseur" ? TERRAIN : metiersValides(p).filter((m) => TERRAIN.includes(m)));
export const peutAssisterActivites = (p) => metiersAssistes(p).length > 0;

/** Un salarié en repos, malade ou en congé n'invente pas d'activité (§14) */
export const SITUATIONS_SANS_ACTIVITE = ["repos", "malade", "conge"];

export const activiteDe = (metier, code) => (CATALOGUE[metier] || []).find((a) => a.code === code) || null;

const texte = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const heure = (h) => (/^\d{2}:\d{2}$/.test(String(h || "")) ? h : "");

/** Ligne propre, limitée aux champs de l'activité choisie */
export function nettoyerActivite(v, metier) {
  const a = activiteDe(metier, v?.code);
  const champs = {};
  for (const c of a?.champs || []) {
    const x = texte(v?.champs?.[c.k]);
    if (x) champs[c.k] = c.nombre ? Number(x.replace(",", ".")) : x;
  }
  return { code: a?.code || "", libelle: a?.libelle || "", champs, debut: heure(v?.debut), fin: heure(v?.fin), statut: v?.statut in STATUTS_ACTIVITE ? v.statut : "", resultat: texte(v?.resultat, 400), motif: texte(v?.motif, 300) };
}

/** ACT-01, ACT-06 : résultat réel obligatoire ; une course échouée est un résultat avec motif, pas une tâche « terminée » */
export function controlerActivite(l, metier) {
  const a = activiteDe(metier, l.code);
  if (!a) return "Choisir l'activité.";
  for (const c of a.champs) {
    if (c.requis && !l.champs?.[c.k]) return `Indiquer : ${c.label}.`;
    if (c.nombre && l.champs?.[c.k] !== undefined && !(Number(l.champs[c.k]) >= 0)) return `${c.label} : nombre attendu.`;
    if (c.choix && l.champs?.[c.k] !== undefined && !c.choix.includes(l.champs[c.k])) return `${c.label} : choisir dans la liste.`;
    if (c.unite && l.champs?.[c.k] !== undefined && !l.champs?.[c.unite]) return "Choisir l'unité de la production.";
  }
  if (l.debut && l.fin && l.fin < l.debut) return "L'heure de fin est avant l'heure de début.";
  if (!STATUTS_ACTIVITE[l.statut]) return "Choisir le statut.";
  if (["bloquee", "annulee"].includes(l.statut) && l.motif.length < 4) return "Indiquer le motif du blocage ou de l'annulation.";
  if (l.resultat.length < 4 || /^(fait|ok|rien)\.?$/i.test(l.resultat)) return "Décrire le résultat obtenu (« fait » ne suffit pas).";
  return null;
}
