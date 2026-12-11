// Opérations journalières (cahier SAF du 12/10/2026, point 8) : mouvements financiers jour par jour
// (paiements par Wave, caisse ou banque ; approvisionnements), filtres cumulables, totaux de la période.
// RAF, Direction et caisse voient tout ; le valideur N1 seulement le transport et les rations.
// Chaque ligne ouvre la fiche de l'opération (point 14).
import Select from "../Select";
import { EnTetePage, BoutonRetour, ChargementZone } from "../habillage";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, ArrowDownCircle, ArrowUpCircle, Scale, Loader2, ClipboardCopy, FileSpreadsheet, Inbox, Layers, Banknote, Landmark, FileText, User, Wallet, Filter } from "lucide-react";
import { Bandeau, ChiffreBandeau } from "../habillage";
import {
  formatF, aujourdhui, ETATS, COMPTES, ORDRE_COMPTES, compteDe, libelleMouvement, periodeRaccourci, bornesPeriode,
  filtrerOperations, totauxOperations, TYPES_N1,
} from "../../functions/shared/caisse/index.js";
import { suivreOperations, lireDemandeUneFois } from "./caisse-service";
import { Carte, Champ, Fenetre, classeChamp, formatDateHeure, EtiquetteEtatDouce, BoutonPdf } from "./ui";
import { exporterOperations } from "./pdf";
import { lignesSaisieCaisse, texteSaisie } from "../../functions/shared/caisse/export-saisie.js";

const ICONES = {
  appro: { icone: ArrowUpCircle, couleur: "text-emerald-700", fond: "bg-emerald-50" },
  paiement: { icone: ArrowDownCircle, couleur: "text-red-700", fond: "bg-red-50" },
  solde: { icone: Scale, couleur: "text-ls-blue-700", fond: "bg-ls-blue-50" },
  retour_ration: { icone: ArrowUpCircle, couleur: "text-emerald-700", fond: "bg-emerald-50" },
};

const MOYENS = { wave: Layers, especes: Banknote, banque: Landmark };
const dateCourte = (ms) => { const x = new Date(ms); const p = (n) => String(n).padStart(2, "0"); return `${p(x.getDate())}/${p(x.getMonth() + 1)} à ${p(x.getHours())}:${p(x.getMinutes())}`; };

/**
 * Ligne d'un mouvement (à placer dans un <li>), v379 (maquette de David du 11/12/2026) : carte teintée, bord de couleur
 * (rouge sortie, vert entrée), titre « Site – Nature », montant en pastille, date | n°, moyen | auteur, état de la demande.
 */
export function LigneMouvement({ m, d = null, onOuvrir }) {
  const entree = m.type !== "solde" && m.montant > 0;
  const solde = m.type === "solde";
  const ton = solde ? { bord: "#2E78D0", fond: "bg-ls-blue-50/60", pastille: "bg-ls-blue-100 text-ls-blue-800", icone: "bg-ls-blue-100 text-ls-blue-700", I: Scale }
    : entree ? { bord: "#16A34A", fond: "bg-white", pastille: "bg-emerald-50 text-emerald-700", icone: "bg-emerald-50 text-emerald-700", I: ArrowUpCircle }
    : { bord: "#DC2626", fond: "bg-red-50/40", pastille: "bg-red-100/70 text-red-700", icone: "bg-red-100/70 text-red-600", I: ArrowDownCircle };
  const titre = libelleMouvement(m).replace(/ – [^–]*$/, "");
  const Moyen = MOYENS[compteDe(m)] || Landmark;
  return (
    <button onClick={() => onOuvrir(m)} style={{ borderLeftColor: ton.bord }}
      className={`w-full text-left rounded-2xl border border-slate-200 border-l-[5px] shadow-sm hover:shadow-md transition-shadow p-3 flex gap-3 items-start ${ton.fond}`}>
      <span className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center shrink-0 ${ton.icone}`}><ton.I className="w-6 h-6" /></span>
      <span className="flex-1 min-w-0 space-y-1.5">
        <span className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <span className="font-black text-[15px] text-[#0B1E45] leading-snug mot-entier min-w-0">{titre}</span>
          <span className={`ml-auto px-2.5 py-1 rounded-xl text-sm font-black whitespace-nowrap font-chiffres shrink-0 ${ton.pastille}`}>
            {solde ? "= " : entree ? "+ " : "- "}{formatF(Math.abs(m.montant))}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-slate-600">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><CalendarDays className="w-4 h-4 text-slate-500" /><span className="font-chiffres">{dateCourte(m.at)}</span></span>
          {m.demande?.num && <><span aria-hidden className="w-px h-4 bg-slate-300" /><span className="inline-flex items-center gap-1.5 whitespace-nowrap"><FileText className="w-4 h-4 text-slate-500" />{m.demande.num}</span></>}
        </span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-slate-600">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Moyen className="w-4 h-4 text-slate-500" />{COMPTES[compteDe(m)].nom}</span>
          <span aria-hidden className="w-px h-4 bg-slate-300" />
          <span className="inline-flex items-center gap-1.5 min-w-0"><User className="w-4 h-4 text-slate-500 shrink-0" /><span className="mot-entier">{m.par?.nom || "—"}</span></span>
        </span>
        <span className="flex items-center justify-between gap-2 pt-0.5">
          {d ? <EtiquetteEtatDouce d={d} /> : <span />}
          <span className="w-8 h-8 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center shrink-0"><ChevronRight className="w-4 h-4 text-slate-700" /></span>
        </span>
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
  const [sens, setSens] = useState("");
  const liste = filtrerOperations(ops, f);
  const visibles = sens ? liste.filter((m) => m.type !== "solde" && (sens === "entrees" ? m.montant > 0 : m.montant < 0)) : liste;
  const tot = totauxOperations(liste);
  const raccourci = (k) => setPeriode(periodeRaccourci(k, aujourdhui()));
  const ouvrir = (m) => (m.type === "paiement" && m.demande?.id ? onOuvrirDemande(m.demande.id) : setFiche(m));
  const natures = estN1 ? config.types.filter((t) => TYPES_N1.includes(t.k)) : config.types;

  return (
    <div className="space-y-4">
      <BoutonRetour onClick={onRetour}>Demandes</BoutonRetour>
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

      <Carte Icone={Wallet} classe="bg-emerald-100 text-emerald-700" titre={
        <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
          <span className="text-lg">Opérations ({visibles.length})</span>
          <span className="relative shrink-0">
            <Filter className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
            <Select value={sens} onChange={(e) => setSens(e.target.value)} recherche={false} aria-label="Entrées ou sorties"
              className="pl-9 pr-3 py-2 rounded-2xl border border-slate-200 bg-white shadow-sm text-sm font-bold text-slate-800">
              <option value="">Toutes</option><option value="sorties">Sorties</option><option value="entrees">Entrées</option>
            </Select>
          </span>
        </span>}>
        {mouvements === null ? <ChargementZone /> : !visibles.length ? (
          <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />Aucune opération sur cette période avec ces filtres.</p>
        ) : (
          <ul className="space-y-3">
            {visibles.map((m) => (
              <li key={m.id}><LigneMouvement m={m} d={m.d} onOuvrir={ouvrir} /></li>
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
