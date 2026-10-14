// =============================================================
// Sorte de mot de passe d'un compte, et mot de passe exigé par les modules sensibles.
//
// Un maintenancier se connecte en touchant son nom (mot de passe aléatoire gardé par le serveur).
// Rôle Caisse, administratif, ou personne qui a accès à un module sensible (RH, responsables du
// Pointage : décision de David du 14/10/2026) : mot de passe personnel obligatoire, choisi par la
// personne à sa première connexion (« a_definir » tant qu'il ne l'est pas).
// =============================================================
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";

const db = () => getFirestore();

export const motDePasseAleatoire = () => randomBytes(24).toString("base64url");

/** Modules sensibles qui exigent un mot de passe personnel : utilisateurs.motDePasseRequis = ["rh", "pointage"] */
export const MODULES_SENSIBLES = ["rh", "pointage"];
const modulesRequis = (p) => (Array.isArray(p?.motDePasseRequis) ? p.motDePasseRequis.filter((m) => MODULES_SENSIBLES.includes(m)) : []);

/**
 * Sorte de mot de passe d'un compte ({ roleCaisse, categorie, motDePassePersonnel, motDePasseRequis }) :
 *   - « personnel » : DG, ou mot de passe personnel défini ;
 *   - « a_definir » : rôle Caisse, administratif ou module sensible, mot de passe pas encore choisi (compte bloqué) ;
 *   - null          : maintenancier, connexion en touchant son nom.
 */
export const estAdministratif = (p) => String(p?.categorie || "").toUpperCase() === "ADMINISTRATION";
export const sorteMotDePasse = (p) => (p?.roleCaisse === "DG" || p?.motDePassePersonnel === true ? "personnel"
  : p?.roleCaisse || estAdministratif(p) || modulesRequis(p).length ? "a_definir" : null);

/**
 * Mot de passe d'un compte selon sa sorte : maintenancier → aléatoire gardé par le serveur (connexion
 * sans saisie) ; à définir → aléatoire inconnu (bloqué jusqu'au mot de passe personnel) ; personnel → inchangé.
 */
export async function appliquerMotDePasse(uid, p) {
  const sorte = sorteMotDePasse(p);
  if (sorte === "personnel") return; // mot de passe personnel : on n'y touche pas
  if (!sorte) {
    const mdp = motDePasseAleatoire();
    await getAuth().updateUser(uid, { password: mdp });
    await db().doc(`comptes_prives/${uid}`).set({ mdp });
    return;
  }
  await getAuth().updateUser(uid, { password: motDePasseAleatoire() });
  await db().doc(`comptes_prives/${uid}`).delete();
}

/**
 * Les comptes `uids` ont accès au module sensible `module` (et plus les autres) : mot de passe exigé.
 * Un compte qui se connectait sans mot de passe est déconnecté ; à sa prochaine connexion, il choisit
 * son mot de passe (écran « Première connexion »).
 */
export async function exigerMotDePasse(module, uids) {
  const voulus = new Set(uids || []);
  const comptes = await db().collection("utilisateurs").get();
  let changes = 0;
  for (const d of comptes.docs) {
    const p = d.data();
    const avant = modulesRequis(p);
    const apres = voulus.has(d.id) ? [...new Set([...avant, module])] : avant.filter((m) => m !== module);
    if (apres.length === avant.length && apres.every((m) => avant.includes(m))) continue;
    const nouveau = { ...p, motDePasseRequis: apres };
    if (sorteMotDePasse(nouveau) !== sorteMotDePasse(p)) {
      await appliquerMotDePasse(d.id, nouveau);
      if (sorteMotDePasse(nouveau)) await getAuth().revokeRefreshTokens(d.id);
    }
    const batch = db().batch();
    batch.set(d.ref, { motDePasseRequis: apres, motDePasseRequisLe: FieldValue.serverTimestamp() }, { merge: true });
    batch.set(db().doc(`annuaire/${d.id}`), { motDePasse: sorteMotDePasse(nouveau) }, { merge: true });
    await batch.commit();
    changes++;
  }
  return changes;
}
