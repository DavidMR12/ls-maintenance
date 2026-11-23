// =============================================================
// Contenu des fiches détaillées (FicheActivite) par sorte d'activité : saisie de la Maintenance, convoi, demande
// d'achat, journée de pointage. Chaque fonction renvoie { titre, sousTitre, rubrique, sections, photos, signatures,
// nomFichier } ; rien n'est recalculé côté serveur : la fiche montre ce que la personne voit déjà.
// =============================================================
import { chronologie, ETAPES_CYCLE, etatTicket, intervenantsDe } from "../functions/shared/maintenance/cycle.js";
import { TYPES_ACCIDENT, GRAVITES, SYSTEMES } from "../functions/shared/maintenance/etats.js";
import { STATUTS as STATUTS_PDR, ORIGINES, NATURES, URGENCES, ETAPES, visasValables, totalLigne, totalDemande, FAMILLES_PIECES, libelleMateriel, materielsDe } from "../functions/shared/maintenance/pieces.js";
import { STATUTS_CONVOI, conducteurDe, libelleFacturation, formatDuree } from "../functions/shared/operations/index.js";
import { situationDe } from "../functions/shared/pointage/index.js";

/** Date lisible quel que soit le format enregistré (texte ISO, millisecondes, horodatage Firestore) */
export function dateLisible(v, avecHeure = true) {
  const ms = typeof v === "number" ? v : typeof v === "string" ? Date.parse(v) : v?.seconds ? v.seconds * 1000 : v?.toMillis ? v.toMillis() : null;
  if (!ms || Number.isNaN(ms)) return v ? String(v) : "";
  return new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", ...(avecHeure ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Africa/Abidjan" });
}
const F = (n) => (n == null || n === "" ? "" : `${new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0))} F`);
const nom = (n) => String(n || "").split(" (")[0];
const duree = (ms) => {
  if (!ms) return "";
  const h = Math.floor(ms / 3600000); const j = Math.floor(h / 24);
  return j ? `${j} j ${h % 24} h` : `${h} h ${Math.round((ms % 3600000) / 60000)} min`;
};
const LIBELLES_AUTRES = { cout_incident: "Coût de l'incident", date_prevue: "Date prévue", date_effet: "Date d'effet", achat_general: "Achat général", motif_repetition: "Motif de l'achat répété",
  stock_site: "Magasin", gravite: "Gravité", declarant: "Déclaré par", indisponible: "Matériel indisponible", diagnostic_a_completer: "Diagnostic à compléter" };
// Champs techniques jamais montés dans la fiche
const TECHNIQUES = new Set(["id", "ts", "type", "photoURL", "photoPending", "signature", "signature_fermeture", "cycle", "t0", "_enAttente", "updatedAt", "createdAt", "checklist", "appoints",
  "ot_depenses", "ot_intervenants", "modifications", "caisse", "signalements", "stockId", "journal", "photos", "photoRouge", "maj_par", "affecte_par", "doublon_de"]);

const TYPES_SECOURS = { panne: "Panne", reparation: "Réparation", vidange: "Vidange", maintenance_journaliere: "Maintenance journalière", accident: "Accident / incident",
  incident_pneu: "Incident pneu", lavage: "Lavage", attente_piece: "En attente de pièces", piece_changee: "Pièce changée", piece_recue: "Pièce reçue", rebut: "Mise au rebut", achat: "Achat" };
/** Fiche d'une saisie de la Maintenance (tout type) */
export function ficheEntree(e, { types = [], statuts = [], checklists = {} } = {}) {
  const type = types.find((x) => x.id === e.type) || (TYPES_SECOURS[e.type] ? { label: TYPES_SECOURS[e.type] } : null);
  const consommes = new Set(TECHNIQUES);
  const L = (cle, libelle, valeur) => { consommes.add(cle); return [libelle, valeur ?? e[cle]]; };
  const sections = [];
  const tk = etatTicket(e);
  sections.push({ titre: "Informations", lignes: [
    ["Type", type?.label || e.type],
    L("ticket_numero", "N° de ticket"),
    L("ot_numero", "N° d'OT"),
    L("camion", "Engin"),
    L("site", "Site"),
    ["Ouverte le", dateLisible(e.ts)],
    L("maintenancier", "Saisie par", nom(e.maintenancier)),
    L("statut", "Statut", statuts.find((s) => s.id === e.statut)?.label || e.statut),
    ["État du ticket", tk?.nom],
    L("origine", "Origine"),
    L("closed_at", "Fermée le", e.closed_at ? dateLisible(e.closed_at) : ""),
    L("closed_by", "Fermée par", nom(e.closed_by)),
    L("duration_ms", "Durée", duree(e.duration_ms)),
    L("duree_min", "Durée (minutes)"),
    L("resolution_note", "Travaux réalisés / résolution"),
  ] });
  sections.push({ titre: "Compteurs", lignes: [L("km", "Kilométrage", e.km != null ? `${e.km} km` : ""), L("heures", "Heures moteur", e.heures != null ? `${e.heures} h` : "")] });
  sections.push({ titre: "Description", lignes: [L("description", "Description")] });
  // Check-list complète : chaque élément, coché ou non
  const cl = checklists[e.type];
  if (Array.isArray(e.checklist) && cl) {
    const coches = new Set(e.checklist);
    sections.push({ titre: `Check-list (${coches.size} étape${coches.size > 1 ? "s" : ""} vérifiée${coches.size > 1 ? "s" : ""})`,
      tableau: { head: ["Groupe", "Élément", "Vérifié"], body: cl.flatMap((g) => g.items.map((i) => [g.group, i.label, coches.has(i.id) ? "✓ Oui" : "Non"])) } });
  }
  if (Array.isArray(e.appoints) && e.appoints.length) sections.push({ titre: "Appoints", tableau: { head: ["Liquide", "Litres"], body: e.appoints.map((a) => [a.liquide, a.litres]) } });
  sections.push({ titre: "Pièce et stock", lignes: [
    L("piece", "Pièce"), L("quantite", "Quantité"), L("provenance", "Provenance", e.provenance === "achat_direct" ? "Achetée directement" : e.provenance === "stock" ? "Stock" : e.provenance),
    L("emplacement", "Localisation de la pièce"), L("prix_unitaire", "Prix unitaire", F(e.prix_unitaire)), L("montant", "Montant", F(e.montant)), L("fournisseur", "Fournisseur"),
    L("mode_paiement", "Mode de paiement"), L("paye_par", "Payé par"), L("ancienne_piece", "Ancienne pièce"),
    L("validation", "Validation de la sortie"), L("validation_achat", "Validation de l'achat"), L("pdr", "Demande d'achat"),
  ] });
  sections.push({ titre: "Ordre de travail", lignes: [L("ot_nature", "Nature"), L("ot_priorite", "Priorité"), ["Intervenants", intervenantsDe(e).join(", ")]] });
  if (Array.isArray(e.ot_depenses) && e.ot_depenses.length) sections.push({ titre: "Dépenses de l'OT", tableau: { head: ["Libellé", "Catégorie", "Montant", "Par", "Date"], body: e.ot_depenses.map((d) => [d.libelle, d.categorie, F(d.montant), nom(d.par), dateLisible(d.date, false)]) } });
  sections.push({ titre: "Diagnostic", lignes: Object.keys(e).filter((k) => k.startsWith("diag_")).map((k) => {
    const libelles = { diag_systeme: "Système", diag_sous_systeme: "Sous-système", diag_composant: "Composant", diag_symptome: "Symptôme", diag_gravite: "Gravité", diag_cause: "Cause", diag_action: "Action" };
    const v = k === "diag_gravite" ? GRAVITES[e[k]] || e[k] : k === "diag_systeme" ? (SYSTEMES[e[k]] ? e[k] : e[k]) : e[k];
    return L(k, libelles[k] || k.replace("diag_", "").replace(/_/g, " "), v);
  }) });
  sections.push({ titre: "Accident / incident", lignes: [
    L("accident_type", "Nature", TYPES_ACCIDENT[e.accident_type] || e.accident_type), L("accident_gravite", "Gravité", GRAVITES[e.accident_gravite] || e.accident_gravite),
    L("accident_immobilise", "Immobilisation"), L("etat_resultant", "État résultant"), L("accident_hse", "Déclaration HSE"), L("accident_temoins", "Témoins"), L("accident_mesures", "Mesures prises"),
  ] });
  sections.push({ titre: "Incident pneu", lignes: [L("incident_type", "Type"), L("position_pneu", "Position"), L("serie_pneu", "N° de série"), L("date_incident", "Date", e.date_incident ? dateLisible(e.date_incident) : ""), L("panne_liee", "Panne liée"),
    e.type === "incident_pneu" ? L("chauffeur_nom", "Chauffeur concerné") : null, L("intervenant_pneu", "Maintenancier intervenant")].filter(Boolean) });
  // v349 : le chauffeur d'une panne n'est pas un « incident pneu »
  if (e.type !== "incident_pneu") sections.push({ titre: "Chauffeur", lignes: [L("chauffeur_nom", "Chauffeur présent sur le camion")] });
  // Formation du 19/10/2026 (point 13) : types de dépannage, prestations du jour, saisie groupée
  consommes.add("groupe_saisie");
  const liste = (k, l) => (Array.isArray(e[k]) && e[k].length ? (consommes.add(k), [l, e[k].join(", ")]) : null);
  sections.push({ titre: "Prestations", lignes: [liste("types_depannage", "Type de dépannage"), liste("prestations_jour", "Prestations du jour"), liste("groupe_engins", "Saisie groupée (engins)")].filter(Boolean) });
  sections.push({ titre: "Lavage / document", lignes: [L("lavage_type", "Type de lavage"), L("doc_type", "Document"), L("date_expiration", "Expire le")] });
  if (Array.isArray(e.signalements) && e.signalements.length) sections.push({ titre: "Signalements", tableau: { head: ["Date", "Par", "Description", "Gravité"], body: e.signalements.map((s) => [dateLisible(s.at), nom(s.par?.nom), s.description, GRAVITES[s.gravite] || s.gravite]) } });
  if (e.type === "panne") sections.push({ titre: "Suivi du ticket", tableau: { head: ["Date", "Étape", "Par", "Note"], body: chronologie(e).map((c) => [dateLisible(c.at), ETAPES_CYCLE[c.etape] || c.etape, nom(c.par?.nom), c.note]) } });
  if (Array.isArray(e.modifications) && e.modifications.length) sections.push({ titre: "Modifications", tableau: { head: ["Date", "Par", "Champs modifiés"], body: e.modifications.map((m) => [dateLisible(m.at), nom(m.par), (m.champs || []).join(", ")]) } });
  if (e.caisse) sections.push({ titre: "Caisse", lignes: [["Demande", e.caisse.num], ["État", e.caisse.etat], ["Libellé", e.caisse.libelle]] });
  // Tout autre champ simple non repris ci-dessus
  const autres = Object.keys(e).filter((k) => !consommes.has(k) && !k.startsWith("diag_") && e[k] != null && e[k] !== "" && typeof e[k] !== "object")
    .map((k) => [LIBELLES_AUTRES[k] || k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), e[k]]);
  if (e.declarant?.nom) autres.push(["Déclaré par", e.declarant.nom]);
  if (autres.length) sections.push({ titre: "Autres informations", lignes: autres });
  const photos = [
    ...(e.photoURL ? [{ url: e.photoURL, libelle: "Photo de la saisie" }] : []),
    ...(Array.isArray(e.photos) ? e.photos.filter((p) => p?.url).map((p, i) => ({ url: p.url, libelle: p.libelle || `Photo ${i + 2}` })) : []),
  ];
  const signatures = [
    e.signature?.image && { titre: "Signature", image: e.signature.image, nom: nom(e.signature.nom), date: dateLisible(e.signature.at) },
    e.signature_fermeture?.image && { titre: "Signature à la fermeture", image: e.signature_fermeture.image, nom: nom(e.signature_fermeture.nom), date: dateLisible(e.signature_fermeture.at) },
  ].filter(Boolean);
  return { titre: `${type?.label || e.type}${e.camion ? ` — ${e.camion}` : ""}`, sousTitre: [e.ticket_numero, e.ot_numero, e.site, dateLisible(e.ts)].filter(Boolean).join(" · "),
    rubrique: "MAINTENANCE · RAPPORT D'ACTIVITÉ", sections, photos, signatures, nomFichier: `LS_${e.type}_${e.camion || ""}_${String(dateLisible(e.ts, false)).replace(/\//g, "-")}` };
}

/** Fiche d'un convoi (Opérations) */
export function ficheConvoi(c) {
  return {
    titre: `Convoi ${c.id}`, sousTitre: [c.contexte, c.date?.split("-").reverse().join("/"), STATUTS_CONVOI[c.statut]].filter(Boolean).join(" · "), rubrique: "OPÉRATIONS · CONVOI",
    sections: [
      { titre: "Convoi", lignes: [["Statut", STATUTS_CONVOI[c.statut] || c.statut], ["Mission", c.mission], ["Site", c.contexte], ["Lieu de départ", c.depart], ["Destination", c.destination], ["Lieu réel / itinéraire", c.lieu],
        ["Départ réel", c.departAt ? dateLisible(c.departAt) : ""], ["Arrivée réelle", c.arriveeAt ? dateLisible(c.arriveeAt) : ""], ["Durée", c.duree != null ? formatDuree(c.duree) : ""],
        ["Équipes à compléter", (c.aCompleter || []).join(", ")], ["Motif (compteur)", c.motifCompteur], ["Annulation", c.annulation ? `${c.annulation.motif} (${c.annulation.par?.nom || ""})` : ""]] },
      { titre: "Véhicules", tableau: { head: ["Camion", "Conducteur", "Suppléant (motif)", "Km départ", "Km arrivée", "Distance", "Facturation", "BL"],
        body: (c.vehicules || []).map((l) => [l.immat, conducteurDe(l).nom, l.suppleant ? `${l.suppleantNom} (${l.motifSuppleant || ""})` : "", l.kmDepart, l.kmArrivee, l.distance, libelleFacturation(l), l.bl]) } },
      { titre: "Historique", tableau: { head: ["Date", "Action", "Par", "Note"], body: (c.histo || []).map((h) => [dateLisible(h.at), h.action, h.par?.nom, h.note]) } },
    ],
    photos: (c.vehicules || []).filter((l) => l.blPhoto?.url).map((l) => ({ url: l.blPhoto.url, libelle: `BL ${l.bl || ""} — ${l.immat}` })),
    nomFichier: `LS_convoi_${c.id}`,
  };
}

/** Fiche d'une demande d'achat de la Maintenance */
export function ficheDemandeAchat(d) {
  const valables = visasValables(d);
  return {
    titre: `Demande d'achat ${d.id}`, sousTitre: [libelleMateriel(d), d.site, STATUTS_PDR[d.statut]?.nom].filter(Boolean).join(" · "), rubrique: "MAINTENANCE · DEMANDE D'ACHAT",
    sections: [
      { titre: "Demande", lignes: [["Statut", STATUTS_PDR[d.statut]?.nom || d.statut], [materielsDe(d).length > 1 ? `Matériels (${materielsDe(d).length})` : "Matériel", materielsDe(d).join(", ") || d.immat], ["Site", d.site], ["Origine", ORIGINES[d.origine]], ["Nature", NATURES[d.nature]], ["Urgence", URGENCES[d.urgence]],
        ["Ticket lié", d.lien], ["Besoin", d.motif], ["Demandeur", d.demandeur?.nom], ["Soumise le", d.soumiseLe ? dateLisible(d.soumiseLe) : ""], ["Superviseur valideur", d.superviseur?.nom],
        ["N° Caisse", d.caisseNum], ["Total estimé", F(totalDemande(d))], ["Motif du réachat", d.motifReachat], ["Justification du doublon", d.justificationDoublon]] },
      { titre: "Lignes", tableau: { head: ["Famille", "Désignation", "Réf.", "Qté", "PU", "Total", "Fournisseur", "Reçu", "Monté"],
        body: (d.lignes || []).map((l) => [FAMILLES_PIECES[l.famille] || l.famille, l.designation, l.ref, `${l.qte} ${l.unite || ""}`, F(l.pu), F(totalLigne(l)), l.fournisseur, l.recue, l.montee]) } },
      { titre: "Visas", tableau: { head: ["Niveau", "Valideur", "Date", "Note"], body: ETAPES.map((e) => { const v = valables.find((x) => x.etape === e.niveau); return [e.label, v?.par?.nom || "", v ? dateLisible(v.at) : "", v?.note || ""]; }) } },
      { titre: "Réceptions", tableau: { head: ["Date", "BL", "Par", "Anomalies"], body: (d.receptions || []).map((r) => [dateLisible(r.at), r.bl, r.par?.nom, (r.anomalies || []).map((a) => `${a.quantite} : ${a.motif}`).join(" ; ")]) } },
      { titre: "Historique", tableau: { head: ["Date", "Action", "Par", "Note"], body: (d.histo || []).map((h) => [dateLisible(h.at), h.action, h.par?.nom, h.note]) } },
    ],
    photos: [...(d.lignes || []).flatMap((l) => (l.photos || []).map((p) => ({ url: p.url, libelle: l.designation }))), ...(d.devis || []).filter((p) => !p.pdf).map((p) => ({ url: p.url, libelle: p.nom || "Devis" }))],
    nomFichier: `LS_demande_${d.id}`,
  };
}

/** Fiche d'une journée de pointage */
export function ficheJourPointage(j) {
  const s = situationDe(j.situation);
  return {
    titre: `Pointage du ${String(j.date || "").split("-").reverse().join("/")}${j.nom ? ` — ${j.nom}` : ""}`, sousTitre: [j.site, s?.libelle].filter(Boolean).join(" · "), rubrique: "POINTAGE · JOURNÉE",
    sections: [
      { titre: "Matin", lignes: [["Situation", s?.libelle || j.situation], ["Site déclaré", j.site], ["Véhicule", j.details?.vehicule], ["Compteur de départ", j.details?.compteur], ["Motif", j.details?.motif],
        ["Lieu", j.details?.lieu], ["Commentaire", j.details?.commentaire], ["Déclaré à", j.declaration?.recuLe ? dateLisible(j.declaration.recuLe) : ""], ["Pointé par", j.declaration?.assiste ? `${j.declaration.par?.nom} (${j.declaration.motifAssistance || ""})` : ""],
        ["État", j.etat], ["Décision", j.decision ? `${j.decision.par?.nom || ""}${j.decision.motif ? ` : ${j.decision.motif}` : ""}` : ""], ["Affectation Opérations", j.affectationOps?.siteAffecte]] },
      { titre: "Soir", lignes: [["État", j.soir?.etat],
        ...(j.soir?.changement ? [["Changement de camion", `${j.details?.vehicule || "?"} → ${j.soir.changement.vehicule}`], ["Compteur de l'ancien camion à la remise", j.soir.changement.compteurRemise], ["Compteur du nouveau camion à la prise", j.soir.changement.compteurPrise]] : []),
        ["Compteur de fin", j.soir?.compteurFin], ["Motif d'écart", j.soir?.motifEcart]] },
    ],
    photos: [j.photo?.url && { url: j.photo.url, libelle: "Photo du matin" }, j.soir?.photo?.url && { url: j.soir.photo.url, libelle: "Photo du soir" }].filter(Boolean),
    nomFichier: `LS_pointage_${j.date}_${j.nom || ""}`,
  };
}
