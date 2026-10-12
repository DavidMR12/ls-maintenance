// Circuit de validation d'une demande : accord préalable du service, puis palier selon le total.
import { ROLES } from "./config-defaut.js";

export const ROLE_COURT = {
  DG: "DG", RAF: "RAF", TECH: "Resp. technique", OPS: "Resp. opérations", CAISSE: "Caisse", SUP: "Superviseur", COURSIER: "Coursier", N1: "N1",
};

/** Premier palier dont le plafond est vide (illimité) ou ≥ total */
export function palierPour(total, seuils) {
  for (const p of seuils) if (p.max == null || total <= p.max) return p;
  return seuils[seuils.length - 1];
}

/** Plafond du palier précédent (pour « au-delà de … ») */
export function plafondPrecedent(palier, seuils) {
  const i = seuils.indexOf(palier);
  return i > 0 ? seuils[i - 1].max : 0;
}

/** Étapes d'un palier : une seule étape (mode « un ») ou une par rôle, dans l'ordre (mode « tous ») */
export function etapesDuPalier(palier) {
  const roles = (palier.roles || []).filter((r) => ROLES[r]);
  if (!roles.length) return [{ label: "Validation", roles: ["DG"] }];
  if (palier.mode === "un") return [{ label: "Validation financière", roles }];
  return roles.map((r) => ({ label: `Validation ${ROLE_COURT[r]}`, roles: [r] }));
}

/**
 * Circuit complet, figé dans la demande à la création (ou à la ré-soumission).
 * @returns {{ palier: object, etapes: Array<{label, roles, fait: null}> }}
 */
export function circuitPour(service, total, config, typeK = null) {
  const palier = palierPour(total, config.seuils);
  // Type à circuit imposé (salaire) : étapes dans cet ordre, sans accord de service ni palier,
  // et sans validation « partout » de la DG (ordre hiérarchique strict)
  const t = typeK ? (config.types || []).find((x) => x.k === typeK) : null;
  if (t && Array.isArray(t.circuit) && t.circuit.length) {
    return {
      palier,
      etapes: t.circuit.filter((c) => ROLES[c.role]).map((c) => ({
        label: `Validation ${c.niveau || ROLE_COURT[c.role]}${c.nom ? ` (${c.nom})` : ""}`, roles: [c.role],
        ...(c.nom ? { nom: c.nom } : {}), ...(c.niveau ? { niveau: c.niveau } : {}), strict: true, fait: null,
      })),
    };
  }
  const etapes = [];
  const svc = config.services.find((s) => s.nom === service);
  if (svc && svc.prealable) {
    etapes.push({ label: `Accord ${ROLE_COURT[svc.role]} (${svc.nom.toLowerCase()})`, roles: [svc.role] });
  }
  etapesDuPalier(palier).forEach((e) => etapes.push(e));
  return { palier, etapes: etapes.map((e) => ({ label: e.label, roles: e.roles, fait: null })) };
}
