// =============================================================
// Cloud Functions — notifications « push » sur les téléphones
//
// Les téléphones qui ont activé les notifications (écran Alertes de
// l'application) enregistrent leur jeton dans la collection `push_tokens` :
//   { token, nom, sujets: ["pannes", "validations"], creeLe, ... }
//
// - onPanneCreated      : nouvelle panne → tous les abonnés « pannes »
// - onValidationDemandee : achat ou sortie de pièce à valider → abonnés « validations »
//
// L'ancienne alerte WhatsApp (Twilio) est dans l'historique Git.
// =============================================================
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

initializeApp();
const db = getFirestore();

const REGION = "europe-west1";
const JETON_INVALIDE = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

/** Engin lisible (l'identifiant est déjà normalisé par l'application) */
const engin = (data) => data.camion || "engin non précisé";
const prenom = (nom) => String(nom || "").split(" (")[0];

/**
 * Envoie une notification aux téléphones abonnés à `sujet`, sauf à l'auteur.
 * Message « data » uniquement : c'est le service worker de l'application
 * (public/push-handler.js) qui l'affiche.
 */
async function notifier(sujet, auteur, { titre, corps, url, tag }) {
  const snap = await db.collection("push_tokens").where("sujets", "array-contains", sujet).get();
  const cibles = snap.docs.filter((d) => d.data().nom !== auteur);
  if (cibles.length === 0) return;

  const res = await getMessaging().sendEachForMulticast({
    tokens: cibles.map((d) => d.data().token),
    data: { titre, corps, url: url || "/", tag: tag || sujet },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });

  // Nettoyage des jetons qui ne sont plus valides (application désinstallée…)
  await Promise.all(res.responses.map((r, i) => {
    if (r.success) return null;
    console.warn(`Échec d'envoi (${cibles[i].data().nom}) :`, r.error?.code);
    return JETON_INVALIDE.has(r.error?.code) ? cibles[i].ref.delete() : null;
  }));
  console.log(`${sujet} : ${res.successCount}/${cibles.length} notification(s) envoyée(s)`);
}

export const onPanneCreated = onDocumentCreated(
  { document: "entries/{entryId}", region: REGION },
  async (event) => {
    const data = event.data?.data();
    if (!data || data.type !== "panne") return;
    await notifier("pannes", data.maintenancier, {
      titre: `🚨 Panne : ${engin(data)}`,
      corps: [data.site, data.description, `Signalée par ${prenom(data.maintenancier)}`].filter(Boolean).join("\n"),
      url: "/",
      tag: `panne-${event.params.entryId}`,
    });
  }
);

export const onValidationDemandee = onDocumentCreated(
  { document: "entries/{entryId}", region: REGION },
  async (event) => {
    const data = event.data?.data();
    if (!data) return;
    const achat = data.validation_achat === "en_attente";
    const sortie = data.validation === "en_attente";
    if (!achat && !sortie) return;
    const montant = Number(data.montant) || 0;
    const quoi = achat
      ? `Achat à valider${montant ? ` : ${new Intl.NumberFormat("fr-FR").format(montant)} FCFA` : ""}`
      : data.type === "rebut" ? "Mise au rebut à valider" : "Sortie de pièce à valider";
    await notifier("validations", data.maintenancier, {
      titre: `🧾 ${quoi}`,
      corps: [data.piece || data.description, data.camion, `Demandé par ${prenom(data.maintenancier)}`]
        .filter(Boolean).join(" · "),
      url: "/",
      tag: `validation-${event.params.entryId}`,
    });
  }
);
