// Circuit de validation d'une demande : accord préalable du service, puis palier selon le total.
import { ROLES } from "./config-defaut.js";
import { CIRCUIT_TRANSPORT_RATION, TYPES_N1_OPERATION } from "./config.js";

export const ROLE_COURT = {
  DG: "DG", RAF: "RAF", TECH: "Resp. technique", OPS: "Resp. opérations", CAISSE: "Caisse", SUP: "Superviseur", COURSIER: "Coursier", N1: "N1", HSE: "HSE",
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

// Validation finale de M. ou Mme SOULAMA (demande du SAF du 14/10/2026) : dernière étape de TOUTES les
// demandes, après tous les autres valideurs ; un seul des deux suffit (rôle DG) ; personne d'autre ne
// peut la donner, ni la Caisse, ni le compte support (permissions.js).
export const ETAPE_FINALE = {
  label: "Validation finale M. ou Mme SOULAMA", roles: ["DG"], niveau: "SOULAMA", strict: true, finale: true,
};
export const estEtapeFinale = (e) => !!e?.finale;

// Premier valideur des demandes du service HSE (demande de David du 06/11/2026) : M. ANKRA KOMET YVES EMMANUEL,
// responsable HSE, nommément (son nom suffit : tous les rôles Caisse sauf DG et CAISSE, quel que soit son profil).
// S'il est lui-même le demandeur, l'étape est retirée (`sansAutoValidationHse`).
export const VALIDEUR_HSE = "ANKRA KOMET YVES EMMANUEL";
export const ROLES_VALIDEUR_HSE = ["HSE", "SUP", "TECH", "OPS", "RAF", "N1", "COURSIER"];
export const etapeHse = () => ({
  label: `Validation Resp. HSE (${VALIDEUR_HSE})`, roles: [...ROLES_VALIDEUR_HSE], nom: VALIDEUR_HSE, niveau: "Resp. HSE", strict: true, hse: true, fait: null,
});
const estHse = (service) => /^hse\b/i.test(String(service || "").trim());
const cleNomHse = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
/** Retire l'étape du responsable HSE quand c'est lui qui fait la demande (on ne valide pas sa propre demande) */
export const sansAutoValidationHse = (etapes, nomDemandeur) =>
  (cleNomHse(nomDemandeur) === cleNomHse(VALIDEUR_HSE) ? (etapes || []).filter((e) => !e.hse) : etapes);

/**
 * Étapes terminées par la validation finale : la Direction est retirée des étapes précédentes (elle valide
 * en dernier), une étape qui ne contenait que la Direction disparaît, puis l'étape finale est ajoutée.
 */
export function avecValidationFinale(etapes) {
  const avant = (etapes || []).filter((e) => !e.finale)
    .map((e) => ({ ...e, roles: (e.roles || []).filter((r) => r !== "DG") }))
    .filter((e) => e.roles.length)
    .map((e) => (e.label === "Validation financière" && e.roles.length === 1 ? { ...e, label: `Validation ${ROLE_COURT[e.roles[0]]}` } : e));
  return [...avant, { ...ETAPE_FINALE, roles: [...ETAPE_FINALE.roles], fait: null }];
}

/**
 * Demande écrite avant la validation finale (migration, une seule fois) : étape finale ajoutée aux demandes
 * en attente ; une demande validée mais pas encore payée revient en attente de la validation finale, sauf si
 * sa dernière étape (Direction seule) est déjà validée. Renvoie la demande modifiée, ou null.
 */
export function ajouterValidationFinale(d, now) {
  if (!d || d.paiement || !["attente", "valide"].includes(d.statut)) return null;
  const c = d.circuit || [];
  if (c.some((e) => e.finale)) return null;
  const note = (action) => ({ at: now, by: { uid: null, nom: "Application" }, action, note: "Demande du SAF du 14/10/2026" });
  const derniere = c[c.length - 1];
  const parDirection = (e) => (e?.roles || []).length === 1 && e.roles[0] === "DG";
  if (d.statut === "valide") {
    if (parDirection(derniere) && derniere.fait) {
      return { ...d, circuit: c.map((e, i) => (i === c.length - 1 ? { ...e, ...ETAPE_FINALE, fait: e.fait } : e)) };
    }
    return { ...d, statut: "attente", etape: c.length, updatedAt: now,
      circuit: [...c, { ...ETAPE_FINALE, roles: ["DG"], fait: null }],
      histo: [...(d.histo || []), note("Remise en attente de la validation finale M. ou Mme SOULAMA")] };
  }
  const faites = c.slice(0, d.etape || 0);
  return { ...d, circuit: [...faites, ...avecValidationFinale(c.slice(d.etape || 0))], updatedAt: now,
    histo: [...(d.histo || []), note("Validation finale M. ou Mme SOULAMA ajoutée au circuit")] };
}

// Valideur RH (Mme SORO) : n° 2 des rations et du transport des chauffeurs, après le N1 (Direction, 30/11/2026)
export const NOM_VALIDEUR_RH = "YTE FATIMAH KPILE";
const estEtapeN1 = (x) => x?.niveau === "N1" || (x?.roles || []).includes("N1");
const estEtapeRh = (x) => x?.niveau === "RH";
const etapeN1 = () => ({ label: "Validation N1", roles: ["N1"], niveau: "N1", strict: true, fait: null });
const etapeRh = () => ({ label: `Validation RH (${NOM_VALIDEUR_RH})`, roles: ["SUP"], nom: NOM_VALIDEUR_RH, niveau: "RH", strict: true, fait: null });
export const estServiceOperation = (service) => /^op/i.test(String(service || "").trim());

/**
 * Rectification de la Direction du 30/11/2026 : demandes en attente remises au nouveau circuit, sans perdre les
 * validations déjà données. Rations et transport : le N1 (TRAORE IBRAHIMA) est replacé avant l'étape RH s'il manque
 * (rations passées à Mme SORO par la v367), sinon à l'étape en cours ; l'étape RH (Mme SORO) est ajoutée après le N1,
 * ou à l'étape en cours si le N1 a déjà validé. Carburant du service Opération pas encore validé : N1 en premier.
 * Rien à la validation finale. Renvoie la demande modifiée ou null.
 */
export function ajusterCircuitN1Rh(d, now) {
  if (!d || d.statut !== "attente") return null;
  const rh = ["ration", "transport"].includes(d.type);
  const carb = TYPES_N1_OPERATION.includes(d.type) && estServiceOperation(d.service);
  if (!rh && !carb) return null;
  const c = [...(d.circuit || [])];
  const i = d.etape || 0;
  if (!c[i] || c[i].finale) return null;
  const notes = [];
  if (!c.some(estEtapeN1)) {
    if (carb && (i > 0 || c.some((x) => x.fait))) return null;
    const k = c.findIndex((x, n) => n >= i && estEtapeRh(x));
    c.splice(k < 0 ? i : k, 0, etapeN1());
    notes.push("N1 (TRAORE IBRAHIMA) valideur n° 1");
  }
  if (rh && !c.some(estEtapeRh)) {
    c.splice(Math.max(i, c.findIndex(estEtapeN1) + 1), 0, etapeRh());
    notes.push("Mme SORO (RH) valideur n° 2");
  }
  if (!notes.length) return null;
  return { ...d, circuit: c, updatedAt: now,
    histo: [...(d.histo || []), { at: now, by: { uid: null, nom: "Application" }, action: `Circuit ajusté : ${notes.join(", ")}`, note: "Rectification de la Direction du 30/11/2026" }] };
}

/**
 * Circuit complet, figé dans la demande à la création (ou à la ré-soumission).
 * @returns {{ palier: object, etapes: Array<{label, roles, fait: null}> }}
 */
export function circuitPour(service, total, config, typeK = null) {
  const c = circuitDeBase(service, total, config, typeK);
  return estHse(service) ? { ...c, etapes: [etapeHse(), ...c.etapes] } : c;
}

function circuitDeBase(service, total, config, typeK) {
  const palier = palierPour(total, config.seuils);
  // Type à circuit imposé (salaire) : étapes dans cet ordre, sans accord de service ni palier,
  // et sans validation « partout » de la DG (ordre hiérarchique strict)
  const t = typeK ? (config.types || []).find((x) => x.k === typeK) : null;
  const impose = TYPES_N1_OPERATION.includes(typeK) && estServiceOperation(service) ? CIRCUIT_TRANSPORT_RATION
    : t && Array.isArray(t.circuit) && t.circuit.length ? t.circuit : null;
  if (impose) {
    return {
      palier,
      etapes: avecValidationFinale(impose.filter((c) => ROLES[c.role]).map((c) => ({
        label: `Validation ${c.niveau || ROLE_COURT[c.role]}${c.nom ? ` (${c.nom})` : ""}`, roles: [c.role],
        ...(c.nom ? { nom: c.nom } : {}), ...(c.niveau ? { niveau: c.niveau } : {}), strict: true, fait: null,
      }))),
    };
  }
  const etapes = [];
  const svc = config.services.find((s) => s.nom === service);
  if (svc && svc.prealable) {
    etapes.push({ label: `Accord ${ROLE_COURT[svc.role]} (${svc.nom.toLowerCase()})`, roles: [svc.role] });
  }
  etapesDuPalier(palier).forEach((e) => etapes.push(e));
  return { palier, etapes: avecValidationFinale(etapes.map((e) => ({ label: e.label, roles: e.roles, fait: null }))) };
}
