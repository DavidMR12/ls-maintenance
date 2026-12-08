// =============================================================
// Cloud Functions — notifications « push » sur les téléphones
//
// Les téléphones qui ont activé les notifications (écran Alertes de
// l'application) enregistrent leur jeton dans la collection `push_tokens` :
//   { token, nom, sujets: ["pannes", "validations"], creeLe, ... }
//
// - onPanneCreated       : nouvelle panne → tous les abonnés « pannes »
// - onValidationDemandee : achat ou sortie de pièce à valider → abonnés « validations »
// - onPanneWhatsApp      : nouvelle panne → message WhatsApp (API Cloud de Meta)
//
// L'ancienne alerte WhatsApp via Twilio est dans l'historique Git.
// =============================================================
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { journaliser } from "./journal-notifications.js";
import { getMessaging } from "firebase-admin/messaging";

initializeApp();
const db = getFirestore();

// Comptes et rôles (connexion individuelle) : voir comptes.js
export { traiterCommande } from "./comptes.js";
// Caisse : notification au valideur suivant (rations, transport du personnel)
export { onDemandeCaisseEcrite } from "./notifications-caisse.js";
// Caisse : reprise automatique des achats saisis dans la Maintenance
export { onEntreeMaintenanceEcrite, onDemandeRepriseEcrite } from "./reprise-maintenance.js";
// Opérations : clôture dans la Maintenance d'une panne déclarée dans les Opérations
export { onPanneOperationsEcrite, alertesOperations } from "./operations.js";
// Pointage : rappels de la situation du jour (toutes les 15 minutes)
export { rappelsPointage, alertesJoursPointage, onPointageJourEcrit } from "./pointage.js";
export { rappelsTachesActivite } from "./activites.js";
// Planning : rempli avec le pointage, personnes pointées inscrites d'office (toutes les 30 minutes, 08/11/2026)
export { planningDepuisPointage } from "./planning.js";
// Module RH V2 : échéances des pièces des dossiers salariés (tous les jours à 6 h)
export { alertesRH } from "./rh-dossiers.js";
// Module RH V2, lot RH2 : traçabilité des conducteurs et signaux rouges trimestriels (toutes les 6 heures)
export { tracabiliteRH } from "./rh-tracabilite.js";
// Maintenance V5, lot M1 : état du parc (source unique), journal, remise en service, preuves photo
export { onAffectationVehicule, onEntreeParc, photosMaintenance } from "./maintenance-parc.js";
// Maintenance V5, lot M2 : retour de la Caisse vers les demandes de pièces (paiement, refus, annulation)
export { onDemandeMiroirEcrite } from "./maintenance-pieces.js";
// Avenant V94b : relance quotidienne des séries de pneus à compléter
export { relanceSeriesPneus } from "./maintenance-lots.js";
// Avenant V94c : relances quotidiennes du service Maintenance (RAS) et sites silencieux
export { relancesMaintenance } from "./maintenance-relances.js";
// Module Financier : demandes de la Caisse payées par chèque ou virement reprises comme opérations fournisseurs
export { onDemandePayeeFinancier, relevesFinancier } from "./financier.js";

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
  await journaliser(cibles.map((d) => d.data().uid), { titre, corps, url: url || "/", tag: tag || sujet }, "maintenance");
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

// =============================================================
// WhatsApp — API Cloud de Meta (messages « modèle » approuvés)
//
// Configuration (functions/.env, non versionné) :
//   WHATSAPP_PHONE_ID      identifiant du numéro expéditeur (WhatsApp Manager)
//   WHATSAPP_DESTINATAIRES numéros au format international sans « + », séparés par des virgules
//   WHATSAPP_MODELE        nom du modèle approuvé (défaut : alerte_panne)
//   WHATSAPP_LANGUE        langue du modèle (défaut : fr)
//   WHATSAPP_API_VERSION   version de l'API Graph (défaut : v23.0)
// Jeton d'accès : secret Firebase WHATSAPP_TOKEN
//   firebase functions:secrets:set WHATSAPP_TOKEN
// Tant que WHATSAPP_PHONE_ID ou les destinataires sont vides, la fonction ne fait rien.
//
// Modèle « alerte_panne » (catégorie Utilité, français) à faire approuver :
//   🚨 Nouvelle panne signalée
//   Engin : {{1}}
//   Site : {{2}}
//   Description : {{3}}
//   Signalée par : {{4}}
//   Détails dans l'application LS Maintenance.
// =============================================================
const WHATSAPP_TOKEN = defineSecret("WHATSAPP_TOKEN");

/** Paramètre de modèle : Meta refuse retours à la ligne, tabulations et longues suites d'espaces */
const paramTexte = (v, max = 250) => {
  const t = String(v || "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  return (t || "—").slice(0, max);
};

export const onPanneWhatsApp = onDocumentCreated(
  { document: "entries/{entryId}", region: REGION, secrets: [WHATSAPP_TOKEN] },
  async (event) => {
    const data = event.data?.data();
    if (!data || data.type !== "panne") return;

    const phoneId = process.env.WHATSAPP_PHONE_ID;
    const destinataires = String(process.env.WHATSAPP_DESTINATAIRES || "")
      .split(",").map((n) => n.replace(/\D/g, "")).filter(Boolean);
    if (!phoneId || destinataires.length === 0) {
      console.log("WhatsApp non configuré (WHATSAPP_PHONE_ID / WHATSAPP_DESTINATAIRES) : aucun envoi.");
      return;
    }
    const version = process.env.WHATSAPP_API_VERSION || "v23.0";
    const url = `https://graph.facebook.com/${version}/${phoneId}/messages`;
    const parametres = [
      engin(data), data.site, data.description, prenom(data.maintenancier),
    ].map((v) => ({ type: "text", text: paramTexte(v) }));

    const resultats = await Promise.allSettled(destinataires.map(async (to) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${WHATSAPP_TOKEN.value()}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: process.env.WHATSAPP_MODELE || "alerte_panne",
            language: { code: process.env.WHATSAPP_LANGUE || "fr" },
            components: [{ type: "body", parameters: parametres }],
          },
        }),
      });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      return to;
    }));

    resultats.forEach((r, i) => {
      if (r.status === "rejected") console.error(`WhatsApp : échec vers ${destinataires[i]} :`, r.reason?.message);
      else console.log(`WhatsApp : alerte envoyée à ${destinataires[i]}`);
    });
  }
);
// Sites d'entraînement (v376) : suppression automatique des demandes après le 11/12/2026 17 h
export { purgeEntrainement } from "./entrainement.js";
// Liste du personnel complétée automatiquement par les comptes de l'application (v378)
export { onCompteVersPersonnel, comptesPersonnelHoraire } from "./personnel-comptes.js";
