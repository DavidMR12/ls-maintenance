// =============================================================
// Dossier RH — historique complet du collaborateur (demande transmise par David le 04/11/2026) : ses pointages et
// journées, les sommes qu'il a reçues, et, bien à part, les dépenses qu'il a créées ou qui lui sont rattachées.
// Lu par le serveur dans le Pointage, la Caisse et la Maintenance (historiqueSalarieRH) : aucune double saisie.
// =============================================================
import React, { useMemo, useState } from "react";
import { Download, RefreshCw, ScrollText } from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import Tableau, { Pastille } from "../Tableau";
import FicheActivite from "../FicheActivite";
import Select from "../Select";
import { Carte, classeChamp, formatDateHeure, telechargerCsv } from "../caisse/ui";
import { messageErreur } from "../session";
import { SITUATIONS } from "../../functions/shared/pointage/index.js";
import { commandeRH } from "./rh-service";

const jourFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const fcfa = (n) => (n == null ? "—" : `${Number(n).toLocaleString("fr-FR")} F`);
const situation = (k) => SITUATIONS.find((s) => s.k === k)?.court || k || "—";
const moisFr = (m) => { const [a, n] = m.split("-"); return `${["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][Number(n) - 1]} ${a}`; };

const Liens = ({ liste }) => (liste?.length ? (
  <span className="flex flex-wrap gap-1">{liste.map((j, i) => <a key={i} href={j.url} target="_blank" rel="noreferrer" className="text-ls-blue-700 underline whitespace-nowrap">{j.libelle}</a>)}</span>
) : <span className="text-slate-400">—</span>);

const Bloc = ({ titre, couleur, resume, children }) => (
  <div className={`rounded-2xl border border-slate-200 border-l-[5px] ${couleur} bg-white p-3 shadow-sm space-y-2`}>
    <div className="flex items-baseline justify-between gap-2 flex-wrap"><h3 className="font-black text-sm uppercase">{titre}</h3><span className="text-xs text-slate-600">{resume}</span></div>
    {children}
  </div>
);

/** Fiche d'une ligne de l'historique : journée, somme reçue ou dépense */
function ficheHistorique({ sorte, x }, nom, matricule) {
  const qui = `${nom} (${matricule})`;
  if (sorte === "pointage") return {
    titre: `Journée du ${jourFr(x.date)}`, sousTitre: qui, rubrique: "JOURNÉE POINTÉE", nomFichier: `journee-${matricule}-${x.date}`,
    sections: [{ titre: "Journée", lignes: [["Date", jourFr(x.date)], ["Site", x.site], ["Situation", situation(x.situation)], ["Au travail", x.travail ? "Oui" : "Non"], ["Véhicule", x.vehicule], ["État", x.etat]] }],
  };
  if (sorte === "versement") return {
    titre: `${x.nature || "Somme reçue"} — ${fcfa(x.montant)}`, sousTitre: qui, rubrique: "SOMME REÇUE", nomFichier: `versement-${matricule}-${x.num || x.date}`,
    sections: [{ titre: "Versement", lignes: [["Date", jourFr(x.date)], ["Nature", x.nature], ["Libellé", x.libelle], ["N° de demande", x.num], ["Mode", x.mode], ["Payé le", jourFr(x.datePaiement)], ["Montant", fcfa(x.montant)]] }],
  };
  return {
    titre: `${x.nature || "Dépense"} — ${fcfa(x.montant)}`, sousTitre: qui, rubrique: "DÉPENSE RATTACHÉE", nomFichier: `depense-${matricule}-${x.num || x.date}`,
    sections: [
      { titre: "Dépense", lignes: [["Date", jourFr(x.date)], ["Source", x.source], ["Nature", x.nature], ["Lien avec le salarié", x.lien], ["Motif", x.motif], ["Camion", x.camion], ["N°", x.num], ["État", x.etat], ["Montant", fcfa(x.montant)]] },
      { titre: "Justificatifs", liste: (x.justificatifs || []).map((j) => `${j.libelle} : ${j.url}`) },
    ],
  };
}

export function HistoriqueSalarie({ matricule, nom, onToast }) {
  const [h, setH] = useState(null);
  const [charge, setCharge] = useState(false);
  const [mois, setMois] = useState("");
  const [vu, setVu] = useState(null); // { sorte, x } : fiche d'une ligne de l'historique
  const charger = async () => {
    setCharge(true);
    try { setH(await commandeRH("historiqueSalarieRH", { matricule })); setMois(""); }
    catch (e) { onToast("❌ " + messageErreur(e), "err"); }
    setCharge(false);
  };
  const listeMois = useMemo(() => (h ? [...new Set([...h.pointages, ...h.versements, ...h.depenses].map((x) => String(x.date || "").slice(0, 7)).filter(Boolean))].sort().reverse() : []), [h]);
  const dans = (x) => !mois || String(x.date || "").startsWith(mois);
  const pointages = h ? h.pointages.filter(dans) : [];
  const versements = h ? h.versements.filter(dans) : [];
  const depenses = h ? h.depenses.filter(dans) : [];
  const somme = (l) => l.reduce((t, x) => t + (x.montant || 0), 0);

  const exporter = () => {
    const titre = `Historique — ${nom} (${matricule})${mois ? ` — ${moisFr(mois)}` : ""}`;
    const lignes = [
      [titre], ["Généré le", formatDateHeure(Date.now())], [],
      ["POINTAGES ET JOURNÉES"], ["Date", "Site", "Situation", "Véhicule"], ...pointages.map((p) => [jourFr(p.date), p.site, situation(p.situation), p.vehicule]), [],
      ["SOMMES REÇUES"], ["Date", "Nature", "Libellé", "N° demande", "Mode", "Payé le", "Montant (FCFA)"],
      ...versements.map((v) => [jourFr(v.date), v.nature, v.libelle, v.num, v.mode, jourFr(v.datePaiement), String(v.montant)]), ["Total reçu", "", "", "", "", "", String(somme(versements))], [],
      ["DÉPENSES CRÉÉES OU RATTACHÉES (ce ne sont pas des sommes versées au salarié)"], ["Date", "Source", "Nature", "Lien", "Motif", "Camion", "N°", "État", "Montant (FCFA)", "Justificatifs"],
      ...depenses.map((d) => [jourFr(d.date), d.source, d.nature, d.lien, d.motif, d.camion, d.num, d.etat, d.montant == null ? "" : String(d.montant), (d.justificatifs || []).map((j) => j.url).join(" ")]),
      ["Total des dépenses", "", "", "", "", "", "", "", String(somme(depenses))],
    ];
    telechargerCsv(`historique-${matricule}${mois ? `-${mois}` : ""}.csv`, lignes);
    commandeRH("tracerExportRH", { objet: `Historique ${matricule}${mois ? ` ${mois}` : ""}`, format: "csv", lignes: pointages.length + versements.length + depenses.length }).catch(() => {});
  };

  if (!h) {
    return (
      <Carte titre="Historique complet (pointages, sommes reçues, dépenses)" Icone={ScrollText} classe={TEINTE.violet}>
        <p className="text-xs text-slate-600 mb-2">Repris automatiquement du Pointage, de la Caisse et de la Maintenance, sur les 12 derniers mois. La consultation est inscrite au journal d'audit.</p>
        <button onClick={charger} disabled={charge} className="w-full py-2.5 rounded-full bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-sm">{charge ? "Chargement…" : "Afficher l'historique"}</button>
      </Carte>
    );
  }
  return (
    <Carte titre="Historique complet" Icone={ScrollText} classe={TEINTE.violet}>
      <div className="flex gap-2 mb-3">
        <Select value={mois} onChange={(e) => setMois(e.target.value)} className={classeChamp} aria-label="Mois">
          <option value="">Les 12 derniers mois (depuis le {jourFr(h.depuis)})</option>
          {listeMois.map((m) => <option key={m} value={m}>{moisFr(m)}</option>)}
        </Select>
        <button onClick={charger} disabled={charge} className="px-3 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700" title="Actualiser"><RefreshCw className={`w-4 h-4 ${charge ? "animate-spin" : ""}`} /></button>
        <button onClick={exporter} className="px-3 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700" title="Export CSV"><Download className="w-4 h-4" /></button>
      </div>
      <div className="space-y-3">
        <Bloc titre="1. Pointages et journées" couleur="border-ls-blue-700"
          resume={`${pointages.length} journée(s) · ${pointages.filter((p) => p.travail).length} au travail · ${[...new Set(pointages.map((p) => p.site).filter(Boolean))].join(", ") || "aucun site"}`}>
          <Tableau lignes={pointages} vide="Aucune journée pointée sur la période." largeurMin={420} hauteurMax={320} onLigne={(x) => setVu({ sorte: "pointage", x })} colonnes={[
            { titre: "Date", rendu: (p) => jourFr(p.date) },
            { titre: "Site", rendu: (p) => p.site || "—" },
            { titre: "Situation", rendu: (p) => <Pastille classe={p.travail ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}>{situation(p.situation)}</Pastille> },
            { titre: "Véhicule", rendu: (p) => <span className="font-mono text-[12px]">{p.vehicule || "—"}</span> },
          ]} />
        </Bloc>

        <Bloc titre="2. Sommes reçues" couleur="border-emerald-600" resume={<>{versements.length} versement(s) · total <b>{fcfa(somme(versements))}</b></>}>
          <p className="text-[11px] text-slate-500">Demandes de la Caisse payées : rations (sa ligne du lot), primes, heures sup., avances, transport et autres sommes à son nom.</p>
          <Tableau lignes={versements} vide="Aucune somme reçue sur la période." largeurMin={560} hauteurMax={320} onLigne={(x) => setVu({ sorte: "versement", x })} colonnes={[
            { titre: "Date", rendu: (v) => jourFr(v.date) },
            { titre: "Nature", rendu: (v) => v.nature },
            { titre: "Libellé", rendu: (v) => <span className="text-slate-600">{v.libelle}</span> },
            { titre: "N°", rendu: (v) => <span className="font-mono text-[12px]">{v.num}</span> },
            { titre: "Payé le", rendu: (v) => `${jourFr(v.datePaiement)}${v.mode ? ` · ${v.mode}` : ""}` },
            { titre: "Montant", classe: "text-right", rendu: (v) => <b>{fcfa(v.montant)}</b> },
          ]} />
        </Bloc>

        <Bloc titre="3. Dépenses créées ou rattachées" couleur="border-orange-500" resume={<>{depenses.length} dépense(s) · total <b>{fcfa(somme(depenses))}</b></>}>
          <p className="text-[11px] text-slate-500">Ce ne sont pas des sommes versées au salarié : demandes qu'il a créées, carburant reçu comme chauffeur, pannes, incidents de pneus et demandes de pièces où il était le chauffeur présent.</p>
          <Tableau lignes={depenses} vide="Aucune dépense sur la période." largeurMin={720} hauteurMax={360} onLigne={(x) => setVu({ sorte: "depense", x })} colonnes={[
            { titre: "Date", rendu: (d) => jourFr(d.date) },
            { titre: "Nature", rendu: (d) => <><b>{d.nature}</b><div className="text-[11px] text-slate-500">{d.source} · {d.lien}</div></> },
            { titre: "Motif", rendu: (d) => <span className="text-slate-600">{d.motif || "—"}</span> },
            { titre: "Camion", rendu: (d) => <span className="font-mono text-[12px]">{d.camion || "—"}</span> },
            { titre: "N° · état", rendu: (d) => <><span className="font-mono text-[12px]">{d.num || "—"}</span><div className="text-[11px] text-slate-500">{d.etat || ""}</div></> },
            { titre: "Montant", classe: "text-right", rendu: (d) => <b>{fcfa(d.montant)}</b> },
            { titre: "Justificatifs", rendu: (d) => <Liens liste={d.justificatifs} /> },
          ]} />
        </Bloc>
      </div>
      {vu && <FicheActivite fiche={ficheHistorique(vu, nom, matricule)} onClose={() => setVu(null)} />}
    </Carte>
  );
}
