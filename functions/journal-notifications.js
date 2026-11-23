// =============================================================
// Synthèse des notifications (demande de Mme SOULAMA du 21/10/2026) : chaque notification envoyée par un module est
// aussi enregistrée ici, même si le destinataire n'a pas activé les notifications sur son téléphone. Chacun retrouve les
// siennes et indique « J'ai pris connaissance » ; la Direction générale voit toutes les notifications de l'entreprise
// et qui en a pris connaissance ou non.
//
// Collection notifications/{id} { uids, titre, corps, url, tag, module, at, lus { uid: date } } (écrite par les fonctions ;
// lecture : destinataires, Direction, support).
// =============================================================
import { getFirestore } from "firebase-admin/firestore";
import { couperAuMot } from "./shared/texte.js";

const db = () => getFirestore();
const texte = (s, max = 300) => couperAuMot(s, max);

/** Enregistre la notification (jamais bloquant : une erreur n'empêche pas l'envoi) */
export async function journaliser(uids, message = {}, module = "") {
  try {
    const liste = [...new Set((uids || []).filter((x) => typeof x === "string" && x))].slice(0, 300);
    await db().collection("notifications").add({
      uids: liste, titre: texte(message.titre, 200), corps: texte(message.corps, 500), url: texte(message.url, 200) || "/", tag: texte(message.tag, 120),
      module: texte(module, 30), at: Date.now(), lus: {},
    });
  } catch (e) {
    console.error("Journal des notifications :", e.message);
  }
}

class ErreurNotification extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refus = (m, code = "failed-precondition") => { throw new ErreurNotification(code, m); };

/** « J'ai pris connaissance » : une ou plusieurs notifications (200 au plus) ; la Direction aussi pour celles des autres */
async function prendreConnaissance(request) {
  if (!request.auth) refus("Connexion requise.", "unauthenticated");
  const t = request.auth.token || {};
  if (t.actif !== true) refus("Compte inactif.", "permission-denied");
  const uid = request.auth.uid;
  const direction = t.c === "DG" || t.t === true;
  const ids = [...new Set((Array.isArray(request.data?.ids) ? request.data.ids : []).map((x) => texte(x, 60)).filter(Boolean))].slice(0, 200);
  if (!ids.length) refus("Aucune notification choisie.", "invalid-argument");
  const now = Date.now();
  let n = 0;
  for (const id of ids) {
    const ref = db().doc(`notifications/${id}`);
    const s = await ref.get();
    if (!s.exists) continue;
    const d = s.data();
    if (!direction && !(d.uids || []).includes(uid)) continue;
    if (d.lus?.[uid]) continue;
    await ref.update({ lus: { ...(d.lus || {}), [uid]: now } });
    n++;
  }
  return { ok: true, n };
}

export const COMMANDES_NOTIFICATIONS = { prendreConnaissance };
