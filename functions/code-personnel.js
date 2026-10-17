// =============================================================
// Code personnel (4 à 6 chiffres) : le code de caisse, étendu aux modules sensibles (décision de
// David du 14/10/2026). Un seul code par personne, gardé sous forme d'empreinte (scrypt) dans
// codes_caisse/{uid} ; 5 erreurs → bloqué, la Direction le réinitialise (écran Comptes).
//   - Caisse : exigé pour chaque paiement et chaque approvisionnement (functions/caisse.js) ;
//   - RH et Équipe du jour du Pointage : exigé à l'ouverture. `deverrouillerModule` écrit
//     deverrouillages/{uid} { rh | pointage | financier: échéance } ; les règles Firestore et les commandes
//     serveur refusent les données de ces modules sans déverrouillage en cours.
// =============================================================
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { codeCaisseValide } from "./shared/caisse/index.js";

const db = () => getFirestore();

class ErreurCode extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const refCode = (uid) => db().doc(`codes_caisse/${uid}`);
const ESSAIS_MAX = 5;
const empreinteCode = (code, sel) => scryptSync(String(code), sel, 32).toString("hex");

/** Modules ouverts avec le code personnel, et durée d'un déverrouillage (une journée de travail) */
export const MODULES_A_CODE = ["rh", "pointage", "financier"];
export const DUREE_DEVERROUILLAGE_MS = 12 * 60 * 60 * 1000;

function compteActif(request) {
  if (!request.auth) throw new ErreurCode("unauthenticated", "Connexion requise.");
  if (request.auth.token?.actif !== true) throw new ErreurCode("permission-denied", "Compte inactif.");
  return { uid: request.auth.uid, support: request.auth.token.t === true };
}

/** Vérifie le code personnel ; compte les erreurs (le compteur est enregistré même en cas d'échec) */
export async function verifierCodePersonnel(uid, code) {
  const r = await db().runTransaction(async (tx) => {
    const s = await tx.get(refCode(uid));
    if (!s.exists) return { absent: true };
    const c = s.data();
    if ((c.essais || 0) >= ESSAIS_MAX) return { bloque: true };
    const bon = codeCaisseValide(code)
      && timingSafeEqual(Buffer.from(empreinteCode(code, c.sel), "hex"), Buffer.from(c.empreinte, "hex"));
    const essais = bon ? 0 : (c.essais || 0) + 1;
    tx.update(refCode(uid), { essais });
    return { bon, reste: ESSAIS_MAX - essais };
  });
  if (r.absent) throw new ErreurCode("failed-precondition", "Choisissez d'abord votre code personnel.");
  if (r.bloque) throw new ErreurCode("permission-denied", "Code personnel bloqué après 5 erreurs : demandez à la Direction de le réinitialiser.");
  if (!r.bon) {
    throw new ErreurCode("permission-denied", r.reste > 0
      ? `Code personnel incorrect (encore ${r.reste} essai${r.reste > 1 ? "s" : ""}).`
      : "Code personnel incorrect. Il est maintenant bloqué : demandez à la Direction de le réinitialiser.");
  }
}

/** La personne choisit son code, puis le change en donnant l'ancien (tout compte actif) */
export async function definirCodePersonnel(request) {
  const u = compteActif(request);
  const { code, ancien } = request.data || {};
  if (!codeCaisseValide(code)) throw new ErreurCode("invalid-argument", "Le code doit faire 4 à 6 chiffres.");
  if ((await refCode(u.uid).get()).exists) await verifierCodePersonnel(u.uid, ancien);
  const sel = randomBytes(16).toString("hex");
  await refCode(u.uid).set({ empreinte: empreinteCode(code, sel), sel, essais: 0, definiLe: FieldValue.serverTimestamp() });
  await db().doc(`utilisateurs/${u.uid}`).set({ codeCaisse: true }, { merge: true });
  return { ok: true };
}

/** Ouverture d'un module sensible avec le code personnel */
async function deverrouillerModule(request) {
  const u = compteActif(request);
  const module = String(request.data?.module || "");
  if (!MODULES_A_CODE.includes(module)) throw new ErreurCode("invalid-argument", "Module inconnu.");
  await verifierCodePersonnel(u.uid, request.data?.code);
  const echeance = Date.now() + DUREE_DEVERROUILLAGE_MS;
  await db().doc(`deverrouillages/${u.uid}`).set({ [module]: Timestamp.fromMillis(echeance) }, { merge: true });
  return { ok: true, echeance };
}

/** Refuse une action d'un module sensible sans déverrouillage en cours (Direction et support en sont dispensés : `dispense`) */
export async function exigerDeverrouillage(uid, module, dispense = false) {
  if (dispense) return;
  const s = await db().doc(`deverrouillages/${uid}`).get();
  const echeance = s.exists ? s.data()[module] : null;
  if (!echeance || echeance.toMillis() <= Date.now()) {
    throw new ErreurCode("permission-denied", "Code personnel demandé : fermez puis rouvrez le module pour le saisir.");
  }
}

export const COMMANDES_CODE = { definirCodePersonnel, deverrouillerModule };
