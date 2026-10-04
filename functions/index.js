// =============================================================
// Cloud Function : alerte WhatsApp automatique à chaque panne
// Se déclenche à chaque nouvelle entrée dans la collection "entries".
// Si entry.type === "panne", envoie un message WhatsApp (via Twilio)
// aux numéros listés dans ALERT_RECIPIENTS.
// =============================================================
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import twilio from "twilio";

initializeApp();

// Secrets Firebase (jamais stockés en clair dans le code, voir déploiement)
const TWILIO_ACCOUNT_SID = defineSecret("TWILIO_ACCOUNT_SID");
const TWILIO_AUTH_TOKEN = defineSecret("TWILIO_AUTH_TOKEN");
const TWILIO_WHATSAPP_FROM = defineSecret("TWILIO_WHATSAPP_FROM"); // ex: whatsapp:+14155238886

// -------------------------------------------------------------
// 📱 Les 4 destinataires des alertes.
// Format international obligatoire, préfixé "whatsapp:".
// Exemple Côte d'Ivoire : whatsapp:+2250700000000
// -------------------------------------------------------------
const ALERT_RECIPIENTS = [
  "whatsapp:+2250105898536", // ⚠️ Expert Boris
  "whatsapp:+2250173916468", // ⚠️ Isaac Loic
  "whatsapp:+2250777287672", // ⚠️ Namory
  "whatsapp:+2250142716739", // ⚠️ Leonie
];

export const onPanneCreated = onDocumentCreated(
  {
    document: "entries/{entryId}",
    secrets: [TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM],
    region: "europe-west1",
  },
  async (event) => {
    const data = event.data?.data();
    if (!data || data.type !== "panne") return; // on ne réagit qu'aux pannes

    const client = twilio(TWILIO_ACCOUNT_SID.value(), TWILIO_AUTH_TOKEN.value());
    const from = TWILIO_WHATSAPP_FROM.value();

    const site = data.site || "site inconnu";
    const camion = data.camion || "véhicule inconnu";
    const description = data.description || "aucune description fournie";
    const maintenancier = data.maintenancier || "non renseigné";

    const message =
      `🚨 *Nouvelle panne signalée*\n\n` +
      `🚚 Véhicule : ${camion}\n` +
      `📍 Site : ${site}\n` +
      `👤 Signalé par : ${maintenancier}\n` +
      `📝 Description : ${description}`;

    const results = await Promise.allSettled(
      ALERT_RECIPIENTS.map((to) => client.messages.create({ from, to, body: message }))
    );

    results.forEach((r, i) => {
      if (r.status === "rejected") {
        console.error(`Échec envoi WhatsApp à ${ALERT_RECIPIENTS[i]} :`, r.reason?.message);
      } else {
        console.log(`Message WhatsApp envoyé à ${ALERT_RECIPIENTS[i]}`);
      }
    });
  }
);
