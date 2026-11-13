// Pointage hors connexion (cahier V1.1, TEC-03, TEC-04, REC34, REC46) — logique pure, sans IndexedDB ni Firebase.
// Le téléphone garde chaque déclaration (photo comprise) jusqu'à la réponse du serveur ; l'identifiant de la déclaration
// empêche tout doublon, même si elle arrive deux fois. Rien n'est validé sur le téléphone.
import { horloge } from "./index.js";

/** Au-delà, la déclaration n'est plus retenue : elle reste visible et se régularise avec les RH */
export const JOURS_MAX_HORS_LIGNE = 7;
const MARGE_MS = 10 * 60000;
const JOUR_MS = 86400000;

/**
 * Date retenue pour une déclaration : celle du téléphone seulement pour une déclaration portant son identifiant.
 * Heure capturée et heure reçue restent séparées ; une heure dans le futur prend la date du serveur et reste signalée.
 */
export function dateDeclaration(v, maintenant = Date.now()) {
  const aujourdhui = horloge(maintenant).date;
  const heure = Number(v?.heureAppareil);
  if (!v?.horsLigneId || !Number.isFinite(heure) || heure <= 0) return { date: aujourdhui, horsLigne: false, horlogeSuspecte: false, tropAncienne: false };
  const horlogeSuspecte = heure > maintenant + MARGE_MS;
  return {
    date: horlogeSuspecte ? aujourdhui : horloge(heure).date,
    horsLigne: maintenant - heure > MARGE_MS || horlogeSuspecte,
    horlogeSuspecte,
    tropAncienne: maintenant - heure > JOURS_MAX_HORS_LIGNE * JOUR_MS,
  };
}

/** Coupure de réseau (à garder sur le téléphone), par opposition à un refus du serveur (à montrer tout de suite) */
export const erreurReseau = (e) => /unavailable|deadline-exceeded|network|retry-limit|canceled/.test(String(e?.code || ""));

/** Ma journée telle qu'elle sera une fois les déclarations en attente envoyées (affichage seulement) */
export function jourAvecAttente(jour, attentes = [], date) {
  let j = jour;
  for (const e of attentes.filter((x) => x.date === date && !x.assiste && !x.data?.veille)) {
    const d = e.data || {};
    j = e.type === "declarerFinDeJournee"
      ? { ...j, soir: { ...j?.soir, etat: "declaree", compteurFin: d.compteurFin === "" ? undefined : Number(d.compteurFin), changement: d.changement || null, enAttente: true } }
      : { ...j, date, site: d.site, situation: d.situation, etat: "declaree", enAttente: true,
        details: { vehicule: d.vehicule, compteur: d.compteur, unite: d.unite, motif: d.motif, lieu: d.lieu, commentaire: d.commentaire } };
  }
  return j;
}

/**
 * Envoie la file dans l'ordre de saisie (le matin avant le soir). Une entrée ne quitte le téléphone qu'après la réponse du
 * serveur ; à la première erreur, le reste attend le prochain passage.
 */
export async function viderFile({ lister, retirer, envoyer }) {
  const r = { envoyes: 0, nonRetenues: [], erreur: null };
  const file = [...await lister()].sort((a, b) => a.at - b.at);
  for (const e of file) {
    try {
      const reponse = await envoyer(e);
      await retirer(e.id);
      r.envoyes += 1;
      if (reponse?.nonRetenue) r.nonRetenues.push(reponse.nonRetenue);
    } catch (err) { r.erreur = err; break; }
  }
  return r;
}
