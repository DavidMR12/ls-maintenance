// Tâches affectées (cahier V1.1, ACT-03) : logique pure. Le responsable affecte une tâche avec échéance ; l'employé confirme sa prise en charge,
// signale un blocage et documente le résultat par une ligne de son rapport d'activité. Le rapport garde les tâches affectées et les imprévues.
// Une personne sans compte est suivie par le responsable qui lui a affecté la tâche (saisie assistée).

export const ETATS_TACHE = {
  affectee: { libelle: "À confirmer", classe: "bg-amber-100 text-amber-900" },
  prise: { libelle: "Prise en charge", classe: "bg-blue-100 text-blue-800" },
  bloquee: { libelle: "Bloquée", classe: "bg-red-100 text-red-800" },
  realisee: { libelle: "Réalisée, à valider", classe: "bg-amber-100 text-amber-900" },
  validee: { libelle: "Validée", classe: "bg-emerald-100 text-emerald-800" },
  annulee: { libelle: "Annulée", classe: "bg-slate-200 text-slate-700" },
};
const FINIS = ["validee", "annulee"];
export const tacheOuverte = (t) => !FINIS.includes(t?.etat);
export const tacheEnRetard = (t, aujourdhui) => ["affectee", "prise", "bloquee"].includes(t?.etat) && String(t?.echeance || "") < aujourdhui;

export const ETATS_RAPPEL = ["affectee", "prise", "bloquee"];
export const joursDeRetard = (t, aujourdhui) => Math.round((Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${t.echeance}T00:00:00Z`)) / 86400000);
/** Rappel 1, 3 et 7 jours après l'échéance, puis chaque semaine : assez pour ne rien oublier, sans devenir un bruit quotidien */
export const rappelDu = (jours) => jours === 1 || jours === 3 || (jours >= 7 && jours % 7 === 0);

const grouper = (liste, cle) => Object.values(liste.reduce((g, t) => { (g[cle(t)] ||= { uid: cle(t), taches: [] }).taches.push(t); return g; }, {}));

/** La veille de l'échéance : une fois, à qui doit agir ; une tâche bloquée attend le responsable, une tâche affectée le jour même vient d'être notifiée */
export function planVeille(taches, aujourdhui) {
  const dues = taches.filter((t) => ["affectee", "prise"].includes(t.etat) && !t.rappelVeille && joursDeRetard(t, aujourdhui) === -1 && new Date(t.at).toISOString().slice(0, 10) < aujourdhui);
  return { dues, destinataires: grouper(dues, (t) => (t.sansCompte ? t.par.uid : t.uid)) };
}

/** Rappels du jour, regroupés par destinataire. Une tâche bloquée attend le responsable, pas la personne ; une personne sans compte passe par son responsable. */
export function planRappels(taches, aujourdhui) {
  const dues = taches.filter((t) => ETATS_RAPPEL.includes(t.etat) && t.relanceLe !== aujourdhui && rappelDu(joursDeRetard(t, aujourdhui)));
  return { dues, personnes: grouper(dues.filter((t) => !t.sansCompte && t.etat !== "bloquee"), (t) => t.uid), responsables: grouper(dues.filter((t) => t.par?.uid), (t) => t.par.uid) };
}

/** Deux semaines de retard : la Direction est alertée, une seule fois par tâche ; les rappels habituels continuent */
export const JOURS_ALERTE_DIRECTION = 14;
export const alertesDirection = (taches, aujourdhui) => taches.filter((t) => ETATS_RAPPEL.includes(t.etat) && !t.alerteDirection && joursDeRetard(t, aujourdhui) >= JOURS_ALERTE_DIRECTION);

const texte = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const dateValide = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));

export const nettoyerTache = (v) => ({ titre: texte(v?.titre, 120), consigne: texte(v?.consigne, 400), echeance: dateValide(v?.echeance) ? v.echeance : "" });

export function controlerTache(t, aujourdhui) {
  if (t.titre.length < 4) return "Indiquer la tâche.";
  if (!t.echeance) return "Indiquer l'échéance.";
  if (t.echeance < aujourdhui) return "L'échéance est déjà passée.";
  return null;
}

/** La personne elle-même ; pour une personne sans compte, le responsable qui a affecté la tâche */
export const peutAgirSurTache = (u, t) => t?.uid === u?.uid || (!!t?.sansCompte && t?.par?.uid === u?.uid);
export const peutAnnulerTache = (u, t) => t?.par?.uid === u?.uid || u?.roleCaisse === "DG" || !!u?.support;

/** Prendre en charge, reprendre après un blocage, signaler un blocage, annuler : champs à écrire sur la tâche */
export function agirSurTache(t, action, motif = "") {
  const note = texte(motif, 300);
  if (action === "prendre") {
    if (!["affectee", "bloquee"].includes(t.etat)) throw new Error("Cette tâche est déjà prise en charge.");
    return { etat: "prise", blocage: null };
  }
  if (action === "bloquer") {
    if (!["affectee", "prise"].includes(t.etat)) throw new Error("Cette tâche ne peut plus être bloquée.");
    if (note.length < 4) throw new Error("Indiquer le motif du blocage.");
    return { etat: "bloquee", blocage: note };
  }
  // Validation directe (Direction, 04/11/2026) : par le responsable qui a affecté la tâche ou la Direction, avant, pendant
  // ou après l'échéance, quel que soit l'avancement ; la note est facultative
  if (action === "valider") {
    if (!tacheOuverte(t)) throw new Error("Cette tâche est déjà close.");
    return { etat: "validee", validationDirecte: { avant: t.etat, note, enRetardDe: null } };
  }
  if (action === "annuler") {
    if (!tacheOuverte(t) || t.etat === "realisee") throw new Error("Cette tâche ne peut plus être annulée.");
    if (note.length < 4) throw new Error("Indiquer le motif de l'annulation.");
    return { etat: "annulee", motifAnnulation: note };
  }
  throw new Error("Action inconnue.");
}

/** Nouvelle échéance, motivée : les rappels repartent de zéro, l'échéance d'origine reste visible pour ne pas masquer un retard */
export function modifierEcheance(t, echeance, motif, aujourdhui) {
  const note = texte(motif, 300);
  if (!["affectee", "prise", "bloquee"].includes(t.etat)) throw new Error("L'échéance de cette tâche ne se modifie plus.");
  if (!dateValide(echeance)) throw new Error("Indiquer la nouvelle échéance.");
  if (echeance === t.echeance) throw new Error("C'est déjà l'échéance de cette tâche.");
  if (echeance < aujourdhui) throw new Error("L'échéance est déjà passée.");
  if (note.length < 4) throw new Error("Indiquer le motif du changement.");
  return { echeance, echeanceInitiale: t.echeanceInitiale || t.echeance, relanceLe: null, rappelVeille: null, alerteDirection: null };
}

/** Ligne du rapport liée à la tâche : seule une ligne terminée la marque réalisée, en attente de validation */
export function apresLigne(t, idLigne, ligne) {
  if (!tacheOuverte(t)) throw new Error("Cette tâche est close.");
  if (t.etat === "realisee" && t.ligne !== idLigne) throw new Error("Cette tâche est déjà réalisée : son résultat attend la validation.");
  if (ligne.statut === "terminee") return { etat: "realisee", ligne: idLigne, blocage: null };
  if (ligne.statut === "en_cours") return { etat: "prise", ligne: null, blocage: null };
  return { etat: "bloquee", ligne: null, blocage: ligne.motif };
}

/** Décision sur la ligne qui a réalisé la tâche : validée, elle clôt la tâche ; retournée, la tâche reste à faire */
export function apresDecision(t, idLigne, valide) {
  if (t.ligne !== idLigne || t.etat === "validee") return null;
  return valide ? { etat: "validee" } : { etat: "prise", ligne: null };
}
