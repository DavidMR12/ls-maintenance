// Opérations journalières (cahier SAF du 12/10/2026, point 8) : mouvements financiers jour par jour
// (paiements par Wave, caisse ou banque ; approvisionnements), filtres cumulables, totaux de la période.
// RAF, Direction et caisse voient tout ; le valideur N1 seulement le transport et les rations.
// Chaque ligne ouvre la fiche de l'opération (point 14).
import Select from "../Select";
import { EnTetePage } from "../habillage";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, CalendarDays, ArrowDownCircle, ArrowUpCircle, Scale, Loader2, ClipboardCopy, FileSpreadsheet, Inbox } from "lucide-react";
import { Bandeau, ChiffreBandeau } from "../habillage";
import {
  formatF, aujourdhui, ETATS, COMPTES, ORDRE_COMPTES, compteDe, libelleMouvement, periodeRaccourci, bornesPeriode,
  filtrerOperations, totauxOperations, TYPES_N1,
} from "../../functions/shared/caisse/index.js";
import { suivreOperations, lireDemandeUneFois } from "./caisse-service";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure, EtiquetteEtat, BoutonPdf } from "./ui";
import { exporterOperations } from "./pdf";
import { lignesSaisieCaisse, texteSaisie } from "../../functions/shared/caisse/export-saisie.js";

const ICONES = {
  appro: { icone: ArrowUpCircle, couleur: "text-emerald-700", fond: "bg-emerald-50" },
  paiement: { icone: ArrowDownCircle, couleur: "text-red-700", fond: "bg-red-50" },
  solde: { icone: Scale, couleur: "text-ls-blue-700", fond: "bg-ls-blue-50" },
  retour_ration: { icone: ArrowUpCircle, couleur: "text-emerald-700", fond: "bg-emerald-50" },
};

/** Ligne d'un mouvement (à placer dans un <li>) : libellé « Site – Nature – Montant », date et n° de demande (point 14) */
export function LigneMouvement({ m, onOuvrir }) {
  const l = ICONES[m.type] || ICONES.solde;
  return (
    <button onClick={() => onOuvrir(m)} className="w-full text-left py-2 px-1 flex gap-2.5 items-start hover:bg-slate-50 rounded-xl">
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${l.fond || "bg-slate-50"}`}><l.icone className={`w-5 h-5 ${l.couleur}`} /></span>
        <span className="flex-1 min-w-0 text-sm">
          <span className="block font-bold text-slate-900">{libelleMouvement(m)}</span>
          <span className="block text-xs text-slate-500">
            {formatDateHeure(m.at)}{m.demande?.num ? ` · ${m.demande.num}` : ""} · {COMPTES[compteDe(m)].nom} · {m.par?.nom || "—"}
          </span>
        </span>
        <span className={`text-sm font-black whitespace-nowrap ${l.couleur}`}>
          {m.type === "solde" ? "= " : m.montant > 0 ? "+ " : "− "}{formatF(Math.abs(m.montant))}
        </span>
    </button>
  );
}

/** Fiche d'un approvisionnement ou d'un recomptage (un paiement ouvre la fiche de sa demande) */
export function FicheMouvement({ m, onClose }) {
  const lignes = [
    ["Opération", { appro: "Approvisionnement", retour_ration: "Retour d'argent des rations" }[m.type] || "Solde compté"], ["Compte", COMPTES[compteDe(m)].nom],
    ["Montant", formatF(m.montant)], ["Date", formatDateHeure(m.at)], ["Par", m.par?.nom || "—"],
    m.type === "solde" && m.ecart != null && ["Écart avec le solde précédent", `${m.ecart > 0 ? "+" : ""}${formatF(m.ecart)}`],
    m.note && ["Note", m.note],
  ].filter(Boolean);
  return (
    <Fenetre titre={libelleMouvement(m)} onClose={onClose}>
      <dl className="grid grid-cols-2 gap-2">
        {lignes.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-2"><dt className="text-[11px] font-bold text-slate-500">{k}</dt><dd className="text-sm font-medium text-slate-900">{v}</dd></div>
        ))}
      </dl>
    </Fenetre>
  );
}

export default function Operations({ config, utilisateur, personnes = [], toutes, onOuvrirDemande, onRetour, onToast }) {
  const estN1 = utilisateur.roles.includes("N1") && !utilisateur.roles.some((r) => ["RAF", "DG", "CAISSE"].includes(r));
  const [periode, setPeriode] = useState(() => periodeRaccourci("jour", aujourdhui()));
  const [f, setF] = useState({ site: "", service: "", nature: "", statut: "", compte: "", q: "" });
  const [mouvements, setMouvements] = useState(null);
  const [demandes, setDemandes] = useState({});
  const [fiche, setFiche] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    setMouvements(null);
    return suivreOperations(bornesPeriode(periode), estN1 ? TYPES_N1 : null, setMouvements);
  }, [periode.debut, periode.fin, estN1]);

  // Demandes liées : celles déjà chargées, sinon lues une fois (statut à jour pour le filtre)
  const connues = useMemo(() => new Map(toutes.map((d) => [d.id, d])), [toutes]);
  useEffect(() => {
    const manquantes = [...new Set((mouvements || []).map((m) => m.demande?.id).filter((id) => id && !connues.has(id) && !(id in demandes)))];
    manquantes.forEach((id) => lireDemandeUneFois(id).then((d) => setDemandes((x) => ({ ...x, [id]: d }))));
  }, [mouvements, connues]);

  const ops = (mouvements || []).map((m) => ({ ...m, d: m.demande?.id ? connues.get(m.demande.id) || demandes[m.demande.id] || null : null }));
  const liste = filtrerOperations(ops, f);
  const tot = totauxOperations(liste);
  const raccourci = (k) => setPeriode(periodeRaccourci(k, aujourdhui()));
  const ouvrir = (m) => (m.type === "paiement" && m.demande?.id ? onOuvrirDemande(m.demande.id) : setFiche(m));
  const natures = estN1 ? config.types.filter((t) => TYPES_N1.includes(t.k)) : config.types;

  return (
    <div className="space-y-4">
      <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Demandes</button>
      <EnTetePage Icone={CalendarDays} titre="Opérations journalières" sousTitre="Entrées et sorties d’argent de la période, filtres et exports" />
      {estN1 && <p className="inline-block text-xs font-bold text-slate-600 rounded-full bg-slate-100 px-3 py-1">Transport du personnel et rations seulement.</p>}
      <Bandeau>
        <div className="grid grid-cols-3 gap-2">
          <ChiffreBandeau libelle="Entrées" valeur={formatF(tot.entrees)} />
          <ChiffreBandeau libelle="Sorties" valeur={formatF(tot.sorties)} />
          <ChiffreBandeau libelle="Solde" valeur={formatF(tot.solde)} alerte={tot.solde < 0} accent={tot.solde >= 0} />
        </div>
        <p className="text-[11px] text-white/80">{liste.length} opération(s) du {periode.debut.split("-").reverse().join("/")} au {periode.fin.split("-").reverse().join("/")}</p>
      </Bandeau>

      <Carte titre="Période">
        <div className="flex gap-1.5 flex-wrap">
          {[["jour", "Aujourd’hui"], ["semaine", "Cette semaine"], ["mois", "Ce mois"]].map(([k, l], _i, tous) => {
            // Un seul raccourci allumé : le lundi, « Cette semaine » couvre le même jour qu'« Aujourd’hui »
            const correspond = (x) => { const p = periodeRaccourci(x, aujourdhui()); return p.debut === periode.debut && p.fin === periode.fin; };
            const actif = tous.find(([x]) => correspond(x))?.[0] === k;
            return (
              <button key={k} onClick={() => raccourci(k)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 shadow-sm ${actif ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Du"><input type="date" value={periode.debut} max={periode.fin} onChange={(e) => e.target.value && setPeriode((p) => ({ ...p, debut: e.target.value }))} className={classeChamp} /></Champ>
          <Champ label="Au"><input type="date" value={periode.fin} min={periode.debut} onChange={(e) => e.target.value && setPeriode((p) => ({ ...p, fin: e.target.value }))} className={classeChamp} /></Champ>
        </div>
      </Carte>

      <Carte titre="Filtres">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select value={f.site} onChange={(e) => set("site", e.target.value)} className={classeChamp} aria-label="Site">
            <option value="">Tous les sites</option>
            {config.sites.map((s) => <option key={s}>{s}</option>)}
          </Select>
          <Select value={f.service} onChange={(e) => set("service", e.target.value)} className={classeChamp} aria-label="Service">
            <option value="">Tous les services</option>
            {config.services.map((s) => <option key={s.nom}>{s.nom}</option>)}
          </Select>
          <Select value={f.nature} onChange={(e) => set("nature", e.target.value)} className={classeChamp} aria-label="Nature de l'opération">
            <option value="">Toutes les natures</option>
            {!estN1 && <option value="appro">Approvisionnement</option>}
            {natures.map((t) => <option key={t.k} value={t.k}>{t.nom}</option>)}
          </Select>
          <Select value={f.statut} onChange={(e) => set("statut", e.target.value)} className={classeChamp} aria-label="Statut">
            <option value="">Tous les statuts</option>
            {Object.entries(ETATS).map(([k, e]) => <option key={k} value={k}>{e.libelle}</option>)}
          </Select>
          <Select value={f.compte} onChange={(e) => set("compte", e.target.value)} className={classeChamp} aria-label="Moyen de paiement">
            <option value="">Tous les moyens de paiement</option>
            {ORDRE_COMPTES.map((c) => <option key={c} value={c}>{COMPTES[c].nom}</option>)}
          </Select>
          <Select value={f.q} onChange={(e) => set("q", e.target.value)} className={classeChamp} recherche aria-label="Demandeur ou bénéficiaire">
            <option value="">Tous les demandeurs et bénéficiaires</option>
            {personnes.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
          </Select>
        </div>
      </Carte>

      <Carte titre={`Opérations (${liste.length})`}>
        {mouvements === null ? <Loader2 className="w-6 h-6 animate-spin text-slate-400" /> : !liste.length ? (
          <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune opération sur cette période avec ces filtres.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {liste.map((m) => (
              <li key={m.id}>
                <LigneMouvement m={m} onOuvrir={ouvrir} />
                {m.d && <div className="pl-12 pb-2"><EtiquetteEtat d={m.d} /></div>}
              </li>
            ))}
          </ul>
        )}
        <dl className="grid grid-cols-3 gap-2 pt-2 mt-1 border-t-2 border-slate-200 text-center rounded-b-xl">
          <div><dt className="text-[11px] font-bold text-slate-500">Entrées</dt><dd className="font-black text-emerald-700">{formatF(tot.entrees)}</dd></div>
          <div><dt className="text-[11px] font-bold text-slate-500">Sorties</dt><dd className="font-black text-red-700">{formatF(tot.sorties)}</dd></div>
          <div><dt className="text-[11px] font-bold text-slate-500">Solde de la période</dt><dd className={`font-black ${tot.solde < 0 ? "text-red-700" : "text-ls-blue-800"}`}>{formatF(tot.solde)}</dd></div>
        </dl>
      </Carte>
      <BoutonPdf label="Exporter ces opérations (PDF)" disabled={!liste.length} onToast={onToast}
        onExporter={() => exporterOperations(liste, {
          periode, totaux: tot, auteur: utilisateur.nom,
          filtres: [
            estN1 && "Transport du personnel et rations", f.site && `Site : ${f.site}`, f.service && `Service : ${f.service}`,
            f.nature && `Nature : ${f.nature === "appro" ? "Approvisionnement" : config.types.find((x) => x.k === f.nature)?.nom || f.nature}`,
            f.statut && `Statut : ${ETATS[f.statut]?.libelle}`, f.compte && `Moyen : ${COMPTES[f.compte].nom}`, f.q && `Nom : ${f.q}`,
          ].filter(Boolean).join(" · ") || "Sans filtre",
        })} />
      {!estN1 && <ExportSaisie liste={liste} periode={periode} onToast={onToast} />}
      {fiche && <FicheMouvement m={fiche} onClose={() => setFiche(null)} />}
    </div>
  );
}

/**
 * Export pour l'onglet « SAISIE CAISSE » du tableau de bord (demande du SAF du 29/10/2026) : les 22 colonnes B à W,
 * une ligne par sortie d'argent (paiement complet ou acompte), sans titre ni total. « Copier » met les lignes dans le
 * presse-papiers : un clic sur la cellule B de la première ligne vide, puis Ctrl+V dans Excel. Les filtres affichés s'appliquent.
 */
function ExportSaisie({ liste, periode, onToast }) {
  const paiements = liste.filter((m) => m.type === "paiement" && Number(m.montant) < 0);
  const lignes = lignesSaisieCaisse(liste);
  const enAttente = paiements.length - lignes.length; // demandes encore en cours de lecture
  const aVerifier = lignes.filter((l) => /Poste à vérifier/.test(l[20])).length;
  const copier = async () => {
    try { await navigator.clipboard.writeText(texteSaisie(lignes) + "\r\n"); onToast(`✅ ${lignes.length} ligne(s) copiée(s) : collez-les dans SAISIE CAISSE (colonne B)`); }
    catch { onToast("❌ Copie impossible sur cet appareil : utilisez « Télécharger »", "err"); }
  };
  const telecharger = () => {
    const blob = new Blob(["\ufeff" + texteSaisie(lignes) + "\r\n"], { type: "text/tab-separated-values;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `SAISIE_CAISSE_${periode.debut}${periode.fin !== periode.debut ? `_${periode.fin}` : ""}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <Carte titre="Export pour le tableau de bord (SAISIE CAISSE)">
      <p className="text-xs text-slate-600">{lignes.length} sortie(s) d'argent : paiements et acomptes de la période, 22 colonnes (B à W) dans l'ordre du tableau, sans titre ni total. Dans Excel, cliquez sur la cellule <b>B</b> de la première ligne vide de l'onglet SAISIE CAISSE, puis collez.</p>
      {enAttente > 0 && <p className="text-xs text-amber-800">⏳ {enAttente} paiement(s) en cours de chargement : patientez avant de copier.</p>}
      {aVerifier > 0 && <p className="text-xs text-amber-800">⚠ {aVerifier} ligne(s) avec un poste repris par défaut (« Poste à vérifier » dans les observations).</p>}
      <div className="grid grid-cols-2 gap-2">
        <button disabled={!lignes.length || enAttente > 0} onClick={copier} className="py-3 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"><ClipboardCopy className="w-4 h-4" /> Copier</button>
        <button disabled={!lignes.length || enAttente > 0} onClick={telecharger} className="py-3 rounded-xl bg-white border-2 border-emerald-700 text-emerald-800 disabled:border-slate-300 disabled:text-slate-400 font-bold text-sm flex items-center justify-center gap-1.5"><FileSpreadsheet className="w-4 h-4" /> Télécharger</button>
      </div>
    </Carte>
  );
}
