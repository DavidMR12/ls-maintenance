// Pneus côté Caisse : stock (dépôt et sites), réception d'un lot acheté, envois vers les
// sites et retours au dépôt. Registre UNIQUE partagé avec la Maintenance (collection `pneus`) :
// le montage, les permutations et la réforme se font dans la Maintenance.
// Écritures : uniquement par les commandes serveur (functions/caisse.js). Avenant V94 : les lots se reçoivent dans la
// Maintenance (Stock > Pneumatiques) ; ici, consultation des lots.
import Select from "../Select";
import { useLotsPneus } from "../maintenance/PneusStock";
import Tableau, { Pastille } from "../Tableau";
import FicheActivite from "../FicheActivite";
import { habillageLotPneus } from "../maintenance/HabillagePneus";
import { etatLot, ORIGINES_LOT } from "../../functions/shared/maintenance/lots-pneus.js";
import { EnTetePage } from "../habillage";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft, Plus, Search, Download, Send, Undo2, Loader2, Check, X, AlertTriangle, ImagePlus, CircleDot, Package, Inbox, Info, SlidersHorizontal,
} from "lucide-react";
import { Bandeau, ChiffreBandeau } from "../habillage";
import {
  formatF, formatDate, aujourdhui, norm, cleSerie, lireSeries, genererSeries, controlerReception, statutCaisse,
  QUALITES_PNEU, MAX_PNEUS_OPERATION,
} from "../../functions/shared/caisse/index.js";
import { messageErreur } from "../session";
import { suivrePneus, suivreJournalPneu, compresserImage, envoyerPhotoCaisse, commandeCaisse } from "./caisse-service";
import { Carte, Champ, Fenetre, classeChamp, telechargerCsv } from "./ui";

const ROLES_PNEUS = ["CAISSE", "RAF", "DG", "TECH", "OPS"];
const peutGerer = (u) => u.support || u.roles.some((r) => ROLES_PNEUS.includes(r));
const PAGE = 150;
const STATUTS = {
  stock: { label: "Au dépôt", couleur: "bg-ls-blue-100 text-ls-blue-800" },
  site: { label: "Sur site", couleur: "bg-emerald-100 text-emerald-800" },
  monte: { label: "Monté", couleur: "bg-slate-200 text-slate-700" },
  reforme: { label: "Réformé", couleur: "bg-red-100 text-red-800" },
  autre: { label: "Réparation / autre", couleur: "bg-orange-100 text-orange-800" },
};
const lieuDe = (p, st, depot) => (st === "stock" ? depot : st === "site" ? p.lieu
  : st === "monte" ? [p.immat, p.position].filter(Boolean).join(" · ") : st === "reforme" ? "Réformé" : p.location);

export default function Pneus({ config, utilisateur, personnes = [], toutes, onToast }) {
  const [pneus, setPneus] = useState(null);
  const [vue, setVue] = useState("liste");
  const [fiche, setFiche] = useState(null);
  const [filtre, setFiltre] = useState({ statut: "dispo", site: "", q: "", modele: "" });
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState(new Set());
  const [action, setAction] = useState(null);
  useEffect(() => suivrePneus(setPneus), []);

  const depot = config.depot;
  const gerer = peutGerer(utilisateur);
  const avecStatut = useMemo(() => (pneus || []).map((p) => ({ ...p, st: statutCaisse(p, depot) })), [pneus, depot]);
  const parCle = useMemo(() => Object.fromEntries((pneus || []).map((p) => [p.cle || cleSerie(p.serial), p])), [pneus]);
  const modeles = useMemo(() => [...new Set(avecStatut.map((p) => `${p.marque || "?"} · ${p.dimension || "?"}`))].sort(), [avecStatut]);
  const sitesPresents = useMemo(() => [...new Set(avecStatut.filter((p) => p.st === "site").map((p) => p.lieu))].sort(), [avecStatut]);
  const compte = (st) => avecStatut.filter((p) => p.st === st).length;

  const q = norm(filtre.q);
  const filtres = avecStatut.filter((p) =>
    (filtre.statut === "tous" || (filtre.statut === "dispo" ? p.st === "stock" || p.st === "site" : p.st === filtre.statut))
    && (!filtre.site || p.lieu === filtre.site)
    && (!filtre.modele || `${p.marque || "?"} · ${p.dimension || "?"}` === filtre.modele)
    && (!q || norm([p.serial, p.marque, p.dimension, p.lieu, p.immat, p.lot, p.fournisseur].join(" ")).includes(q)))
    .sort((a, b) => String(a.serial).localeCompare(String(b.serial)));
  const affiches = filtres.slice(0, page * PAGE);
  const choisis = avecStatut.filter((p) => selection.has(p.serial));
  const basculer = (s) => setSelection((x) => { const y = new Set(x); if (y.has(s)) y.delete(s); else y.add(s); return y; });
  const selectionnables = filtres.filter((p) => p.st === "stock" || p.st === "site");

  const exporter = () => telechargerCsv(`stock_pneus_${aujourdhui()}.csv`, [
    ["N° de série", "Marque", "Dimension", "État", "Prix unitaire", "Statut", "Lieu / camion", "Position", "Lot", "Fournisseur", "Facture / BL", "Date d'achat"],
    ...filtres.map((p) => [p.serial, p.marque, p.dimension, p.etat, p.pu ?? "", STATUTS[p.st].label, lieuDe(p, p.st, depot),
      p.position || "", p.lot || "", p.fournisseur || "", p.fact || "", formatDate(p.dateAchat || p.dateEntree)]),
  ]);

  if (vue === "lots") return <LotsRecus onRetour={() => setVue("liste")} />;
  if (fiche) {
    const p = avecStatut.find((x) => x.serial === fiche);
    return <FichePneu p={p} depot={depot} onRetour={() => setFiche(null)} />;
  }

  return (
    <div className="space-y-4">
      <EnTetePage Icone={CircleDot} titre="Pneus" sousTitre="Stock du dépôt et des sites, envois et lots reçus"
        action={gerer ? <button onClick={() => setVue("lots")} className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-slate-700 font-bold text-xs shrink-0"><Package className="w-4 h-4 text-ls-blue-600" /> Lots reçus</button> : null} />
      <p className="text-xs text-slate-500 flex items-start gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 mt-px text-ls-blue-500" />Les lots de pneus se reçoivent dans la Maintenance (Stock &gt; Pneumatiques), un pneu = un n° de série. La Caisse consulte les lots, achats et paiements.</p>

      <Bandeau>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {["stock", "site", "monte", "reforme"].map((st) => (
            <ChiffreBandeau key={st} libelle={STATUTS[st].label} valeur={pneus ? compte(st) : "…"} accent={filtre.statut === st}
              onClick={() => { setFiltre((f) => ({ ...f, statut: f.statut === st ? "dispo" : st })); setPage(1); }} />
          ))}
        </div>
      </Bandeau>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ls-blue-700"><SlidersHorizontal className="w-4 h-4 text-ls-orange-500" /> Filtres</div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[["dispo", "Disponibles"], ["tous", "Tous"], ["autre", "Réparation / autre"]].map(([s, l]) => (
            <button key={s} onClick={() => { setFiltre((f) => ({ ...f, statut: s })); setPage(1); }}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border-2 ${filtre.statut === s ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 border-ls-blue-700 text-white" : "bg-white border-slate-200 text-slate-700"}`}>{l}</button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" value={filtre.q} onChange={(e) => { setFiltre((f) => ({ ...f, q: e.target.value })); setPage(1); }}
            placeholder="N° de série, marque, lot, camion…" className={`${classeChamp} pl-9`} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select value={filtre.site} onChange={(e) => setFiltre((f) => ({ ...f, site: e.target.value }))} className={classeChamp} aria-label="Site">
            <option value="">Tous les lieux</option>
            <option value={depot}>{depot}</option>
            {sitesPresents.map((s) => <option key={s}>{s}</option>)}
          </Select>
          <Select value={filtre.modele} onChange={(e) => setFiltre((f) => ({ ...f, modele: e.target.value }))} className={classeChamp} aria-label="Modèle">
            <option value="">Tous les modèles</option>
            {modeles.map((m) => <option key={m}>{m}</option>)}
          </Select>
        </div>
      </div>

      {gerer && selectionnables.length > 0 && (
        <div className="flex items-center gap-2 text-xs">
          <button onClick={() => setSelection(new Set(selectionnables.slice(0, MAX_PNEUS_OPERATION).map((p) => p.serial)))}
            className="px-3 py-1.5 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-700 font-bold">Tout sélectionner{selectionnables.length > MAX_PNEUS_OPERATION ? ` (${MAX_PNEUS_OPERATION} max)` : ""}</button>
          <button onClick={() => setSelection(new Set())} className="px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 font-bold">Rien</button>
          <span className={`rounded-full px-2.5 py-1 font-bold ${selection.size ? "bg-ls-orange-50 text-ls-orange-700" : "text-slate-500"}`}>{selection.size} sélectionné(s)</span>
        </div>
      )}

      {pneus === null ? (
        <div className="text-center py-10 text-slate-500"><Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />Chargement des pneus…</div>
      ) : !filtres.length ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500"><Inbox className="w-7 h-7 mx-auto text-slate-300 mb-1" />{pneus.length ? "Aucun pneu avec ces filtres." : "Aucun pneu enregistré. Commencez par une réception de lot."}</p>
      ) : (
        <div className="space-y-1.5">
          <Tableau lignes={affiches} cle={(p) => p.serial} largeurMin={680} onLigne={(p) => setFiche(p.serial)}
            colonnes={[
              ...(gerer ? [{ titre: "", rendu: (p) => ((p.st === "stock" || p.st === "site")
                ? <input type="checkbox" checked={selection.has(p.serial)} onClick={(e) => e.stopPropagation()} onChange={() => basculer(p.serial)} className="w-4 h-4" aria-label={`Sélectionner ${p.serial}`} /> : null) }] : []),
              { titre: "N° de série", rendu: (p) => <b className="font-mono whitespace-nowrap">{p.serial}</b> },
              { titre: "Marque", rendu: (p) => p.marque || "—" },
              { titre: "Dimension", rendu: (p) => <span className="whitespace-nowrap">{p.dimension || "—"}</span> },
              { titre: "État", rendu: (p) => p.etat || "—" },
              { titre: "Lieu / camion", rendu: (p) => <span className="whitespace-nowrap text-xs">{lieuDe(p, p.st, depot)}</span> },
              { titre: "Lot", rendu: (p) => <span className="text-xs text-slate-500 whitespace-nowrap">{p.lot || "—"}</span> },
              { titre: "Statut", rendu: (p) => <Pastille classe={STATUTS[p.st].couleur}>{STATUTS[p.st].label}</Pastille> },
            ]} />
          {filtres.length > affiches.length && (
            <button onClick={() => setPage((x) => x + 1)} className="w-full py-2.5 rounded-xl bg-white border-2 border-slate-200 text-slate-700 font-bold text-sm">
              Afficher la suite ({filtres.length - affiches.length} restant(s))
            </button>
          )}
        </div>
      )}

      <button onClick={exporter} disabled={!filtres.length}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-slate-200 bg-white shadow-sm text-slate-700 font-bold text-sm disabled:opacity-50">
        <Download className="w-4 h-4" /> Exporter le stock affiché (CSV)
      </button>

      {selection.size > 0 && (
        <div className="sticky bottom-20 grid grid-cols-2 gap-2">
          <button onClick={() => setAction("transfert")} className="flex items-center justify-center gap-1.5 py-3 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black text-sm shadow-lg">
            <Send className="w-4 h-4" /> Envoyer vers un site ({selection.size})
          </button>
          <button onClick={() => setAction("retour")} disabled={!choisis.some((p) => p.st === "site")}
            className="flex items-center justify-center gap-1.5 py-3 rounded-xl bg-white border-2 border-slate-200 text-slate-700 font-bold text-sm shadow-lg disabled:opacity-40">
            <Undo2 className="w-4 h-4" /> Retour au dépôt
          </button>
        </div>
      )}
      {action && (
        <FenetreMouvement action={action} choisis={choisis} config={config} personnes={personnes} onToast={onToast}
          onClose={(fait) => { setAction(null); if (fait) setSelection(new Set()); }} />
      )}
    </div>
  );
}

/** Envoi vers un site ou retour au dépôt des pneus sélectionnés */
function FenetreMouvement({ action, choisis, config, personnes, onToast, onClose }) {
  const [site, setSite] = useState("");
  const [remisA, setRemisA] = useState("");
  const [convoi, setConvoi] = useState("");
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(false);
  const transfert = action === "transfert";
  const concernes = transfert ? choisis : choisis.filter((p) => p.st === "site");
  const valider = async () => {
    if (transfert && (!site || remisA.trim().length < 3)) { onToast("Indiquez le site et la personne à qui les pneus sont remis", "err"); return; }
    setEnCours(true);
    try {
      const series = concernes.map((p) => p.serial);
      const r = transfert
        ? await commandeCaisse("transfererPneus", { series, site, remisA, convoi })
        : await commandeCaisse("retournerPneusAuDepot", { series, motif });
      onToast(transfert ? `${r.nombre} pneu(s) envoyé(s) vers ${site}` : `${r.nombre} pneu(s) revenu(s) au dépôt`);
      onClose(true);
    } catch (e) {
      onToast("❌ " + messageErreur(e), "err");
    } finally {
      setEnCours(false);
    }
  };
  return (
    <Fenetre titre={transfert ? `Envoyer ${concernes.length} pneu(s) vers un site` : `Retour au dépôt (${concernes.length})`} onClose={() => !enCours && onClose(false)}>
      <p className="text-xs text-slate-600 font-mono break-words rounded-xl bg-slate-50 border border-slate-200 p-2 max-h-28 overflow-y-auto">{concernes.map((p) => p.serial).join(", ")}</p>
      {transfert ? (
        <>
          <Champ label="Site de destination" requis>
            <Select value={site} onChange={(e) => setSite(e.target.value)} className={classeChamp}>
              <option value="">— choisir —</option>
              {config.sites.map((s) => <option key={s}>{s}</option>)}
            </Select>
          </Champ>
          <Champ label="Remis à" requis>
            {personnes.length ? (
              <Select value={remisA} onChange={(e) => setRemisA(e.target.value)} className={classeChamp} recherche aria-label="Remis à">
                <option value="">Rechercher la personne…</option>
                {personnes.map((p) => <option key={p.nom} value={p.nom}>{p.nom}{p.poste ? ` — ${p.poste}` : ""}</option>)}
              </Select>
            ) : <input value={remisA} onChange={(e) => setRemisA(e.target.value)} placeholder="Nom de la personne qui reçoit les pneus" className={classeChamp} />}
          </Champ>
          <Champ label="Camion de transport"><input value={convoi} onChange={(e) => setConvoi(e.target.value)} placeholder="ex. 443WWCI01" autoCapitalize="characters" className={classeChamp} /></Champ>
        </>
      ) : (
        <>
          {concernes.length < choisis.length && <p className="text-xs text-orange-700">Seuls les pneus qui sont sur un site reviennent au dépôt ; les autres sont ignorés.</p>}
          <Champ label="Motif"><input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. Surplus, mauvaise dimension" className={classeChamp} /></Champ>
        </>
      )}
      <div className="flex gap-2 pt-1">
        <button onClick={valider} disabled={enCours || !concernes.length}
          className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-ls-orange-500 to-ls-orange-600 text-white font-black shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none">
          {enCours ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} Confirmer
        </button>
        <button onClick={() => onClose(false)} disabled={enCours} className="px-4 py-3 rounded-xl border-2 border-slate-200 font-bold text-slate-700">Fermer</button>
      </div>
    </Fenetre>
  );
}

/** Fiche d'un pneu et son historique (journal partagé avec la Maintenance) */
function FichePneu({ p, depot, onRetour }) {
  const [journal, setJournal] = useState(undefined);
  useEffect(() => (p ? suivreJournalPneu(p.serial, setJournal) : undefined), [p?.serial]);
  const retour = <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Pneus</button>;
  if (!p) return <div className="space-y-4">{retour}<p className="text-slate-500">Pneu introuvable.</p></div>;
  const infos = [
    ["Statut", STATUTS[p.st].label], ["Lieu / camion", lieuDe(p, p.st, depot)], ["Marque", p.marque], ["Dimension", p.dimension],
    ["État", p.etat], ["Prix unitaire", p.pu ? formatF(p.pu) : "—"], ["Lot", p.lot || "—"], ["Fournisseur", p.fournisseur || "—"],
    ["Facture / BL", p.fact || "—"], ["Date d’achat", formatDate(p.dateAchat || p.dateEntree) || "—"],
  ];
  return (
    <div className="space-y-4">
      {retour}
      <div className="flex items-center gap-3 rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 p-4 text-white shadow-lg">
        <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0"><CircleDot className="w-6 h-6" /></span>
        <div className="min-w-0">
          <h2 className="text-xl font-black font-mono break-all leading-tight">{p.serial}</h2>
          <div className="flex flex-wrap gap-1 mt-1 text-[11px] font-bold">
            <span className={`px-2 py-0.5 rounded-full ${STATUTS[p.st].couleur}`}>{STATUTS[p.st].label}</span>
            <span className="px-2 py-0.5 rounded-full bg-white/15">{[p.marque, p.dimension].filter(Boolean).join(" · ") || "—"}</span>
          </div>
        </div>
      </div>
      <Carte>
        <dl className="grid grid-cols-2 gap-2">
          {infos.map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-2"><dt className="text-[11px] font-bold text-slate-500">{k}</dt><dd className="text-sm font-medium text-slate-900">{v || "—"}</dd></div>)}
        </dl>
      </Carte>
      <Carte titre="Historique">
        {journal === undefined ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : !journal.length ? <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Aucun mouvement.</p> : (
          <ul className="space-y-1.5 border-l-2 border-ls-blue-100 ml-1.5 pl-3">
            {journal.map((l) => (
              <li key={l.id} className="relative text-sm"><span className="absolute -left-[17px] top-1.5 w-2 h-2 rounded-full bg-ls-blue-500" />
                <span className="text-[11px] font-mono text-slate-500">{formatDate(l.date)} {l.heure || ""}</span>{" "}
                <b>{l.type}</b>{l.immat ? ` · ${l.immat}` : ""}{l.position ? ` · ${l.position}` : ""}{l.obs ? ` · ${l.obs}` : ""}
                <span className="text-xs text-slate-500"> — {l.saisiPar || l.pneumaticien || "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </div>
  );
}

/** Lots reçus (consultation) : quantité, numéros identifiés, origine, fournisseur, montant — avenant V94 (§7.1) */
function LotsRecus({ onRetour }) {
  const lots = useLotsPneus();
  const l = (lots || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const [ouvert, setOuvert] = useState(null);
  return (
    <div className="space-y-3">
      <button onClick={onRetour} className="inline-flex items-center gap-1 pl-2 pr-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-sm font-bold text-ls-blue-700"><ChevronLeft className="w-4 h-4" /> Pneus</button>
      <EnTetePage Icone={Package} titre="Lots de pneus reçus" sousTitre="Consultation : quantités, numéros de série, fournisseurs" />
      <Carte titre={`${l.length} lot(s)`}>
        {lots === null ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : (
          <Tableau lignes={l} cle={(x) => x.num} vide="Aucun lot." largeurMin={760} onLigne={setOuvert}
            colonnes={[
              { titre: "Lot", rendu: (x) => <b className="whitespace-nowrap">{x.num}</b> },
              { titre: "Site", rendu: (x) => x.site || x.lieu || "—" },
              { titre: "Qté", classe: "text-right", rendu: (x) => x.qte },
              { titre: "Pneus", rendu: (x) => <span className="whitespace-nowrap">{x.dim} {x.marque}</span> },
              { titre: "Origine", rendu: (x) => <span className="text-xs">{ORIGINES_LOT[x.origine] || "Caisse"}{x.pdr ? ` ${x.pdr}` : ""}</span> },
              { titre: "Fournisseur · facture", rendu: (x) => <span className="text-xs">{[x.fournisseur, x.fact].filter(Boolean).join(" · ") || "—"}</span> },
              { titre: "Montant", classe: "text-right", rendu: (x) => <span className="whitespace-nowrap">{x.pu ? formatF(x.pu * x.qte) : "—"}</span> },
              { titre: "N° de série", rendu: (x) => { const e = etatLot(x); return <Pastille classe={e.reste ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}>{e.reste ? `${e.reste} à compléter` : "Complet"}</Pastille>; } },
            ]} />
        )}

      </Carte>
      {ouvert && <FicheActivite fiche={ficheLot(ouvert)} habillage={habillageLotPneus(ouvert)} onClose={() => setOuvert(null)} />}
    </div>
  );
}

/** Fiche d'un lot de pneus reçu : quantités, numéros de série, fournisseur */
export function ficheLot(x) {
  const e = etatLot(x);
  const at = x.createdAt || x.at;
  return {
    titre: `Lot ${x.num}`, sousTitre: [x.site || x.lieu, `${x.qte} pneu(s)`, e.reste ? `${e.reste} n° à compléter` : "Complet"].filter(Boolean).join(" · "),
    rubrique: "LOT DE PNEUS", nomFichier: `lot-${x.num}`,
    sections: [
      { titre: "Lot", lignes: [["N° de lot", x.num], ["Reçu le", at ? new Date(at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : ""], ["Site", x.site || x.lieu],
        ["Pneus", [x.dim, x.marque].filter(Boolean).join(" ")], ["Quantité", x.qte], ["Origine", `${ORIGINES_LOT[x.origine] || "Caisse"}${x.pdr ? ` ${x.pdr}` : ""}`],
        ["Reçu par", x.par?.nom || x.by?.nom]] },
      { titre: "Achat", lignes: [["Fournisseur", x.fournisseur], ["N° de facture / BL", x.fact], ["Prix unitaire", x.pu ? formatF(x.pu) : ""], ["Montant", x.pu ? formatF(x.pu * x.qte) : ""]] },
      { titre: "Numéros de série", tableau: { head: ["N°", "Numéro de série"], body: (x.series || []).map((s, i) => [String(i + 1), typeof s === "string" ? s : s?.serie || ""]) } },
      { titre: "Suivi", lignes: [["Identifiés", `${x.qte - (e.reste || 0)} / ${x.qte}`], ["Reste à compléter", e.reste ? String(e.reste) : ""]] },
    ],
  };
}
