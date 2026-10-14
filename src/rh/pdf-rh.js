// Exports PDF du module RH : liste filtrée des absences et congés, fiche d'un agent (totaux par mois et par année).
import { nouveauDocument } from "../caisse/pdf";
import { TYPES_ABSENCE, DUREES, formatJour, totauxAgent } from "../../functions/shared/rh/index.js";

const RUBRIQUE = "RESSOURCES HUMAINES";
const nombre = (n) => String(n).replace(".", ",");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const libelleMoisRH = (ym) => `${MOIS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

const ligneTableau = (l) => [formatJour(l.date), l.agent, TYPES_ABSENCE[l.type] || l.type, DUREES[l.duree]?.libelle || "", l.observation || ""];

export async function exporterAbsences(lignes, { filtres, auteur }) {
  const { tableau, enregistrer } = await nouveauDocument("Absences et congés", filtres, auteur, true, RUBRIQUE);
  const total = lignes.reduce((s, l) => s + l.jours, 0);
  tableau({
    head: [["Date", "Agent", "Type", "Durée", "Observation"]],
    body: [...lignes.map(ligneTableau), [{ content: `${lignes.length} ligne(s) · ${nombre(total)} jour(s)`, colSpan: 5, styles: { fontStyle: "bold" } }]],
  });
  enregistrer("Absences_RH.pdf");
}

export async function exporterFicheAgent(agent, lignes, { alerte, auteur }) {
  const { tableau, section, enregistrer } = await nouveauDocument(`Fiche agent : ${agent.nom}`,
    [agent.poste, alerte && `ABSENCES RÉPÉTÉES : ${alerte.nombre} absences non justifiées (${alerte.dates.map(formatJour).join(", ")})`].filter(Boolean).join(" · "),
    auteur, false, RUBRIQUE);
  const { mois, annees } = totauxAgent(lignes);
  const colonnes = Object.keys(TYPES_ABSENCE);
  const entete = [["Période", ...colonnes.map((k) => TYPES_ABSENCE[k]), "Total (jours)"]];
  const corps = (table, libelle) => Object.keys(table).sort().reverse().map((k) => [libelle(k), ...colonnes.map((c) => nombre(table[k][c] || 0)), nombre(table[k].total)]);
  section("Totaux par année");
  tableau({ head: entete, body: corps(annees, (k) => k) });
  section("Totaux par mois");
  tableau({ head: entete, body: corps(mois, libelleMoisRH) });
  section("Historique");
  tableau({ head: [["Date", "Agent", "Type", "Durée", "Observation"]], body: lignes.map(ligneTableau) });
  enregistrer(`Fiche_${agent.nom}.pdf`);
}
