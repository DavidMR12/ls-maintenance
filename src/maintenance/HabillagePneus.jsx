// =============================================================
// Habillage des fiches ouvertes des pneus (v300, demande de David du 10/11/2026) :
//  - mouvement du registre des pneus (journal_pneus) : en-tête à la couleur de l'opération, pneu retiré → pneu posé,
//    position, kilométrage, intervenants, observation ;
//  - lot de pneus reçu (lots_pneus) : chiffres clés, avancement des n° de série, achat, n° en étiquettes, historique.
// Uniquement l'apparence : le contenu vient de fichePneu (App.jsx) / ficheLot (caisse/Pneus.jsx), le PDF ne change pas.
// =============================================================
import React from "react";
import {
  CircleDot, ArrowRightLeft, Wrench, Truck, MapPin, User, UserCheck, Hash, MessageSquare, Repeat, PackagePlus, Warehouse,
  Pencil, Calendar, Store, Banknote, Receipt, History, Layers, ArrowDownToLine, ArrowUpFromLine, ArrowRight, Users, Tag, Boxes,
  Hourglass, CheckCircle2, Trash2,
} from "lucide-react";
import { TEINTES_ETAPES as TEINTE } from "../EtapesSaisie";
import { CarteFiche } from "../vuesFiche";
import { formatF } from "../../functions/shared/caisse/outils.js";
import { etatLot, ORIGINES_LOT } from "../../functions/shared/maintenance/lots-pneus.js";

const nom = (n) => String(n || "").split(" (")[0];
const nombre = (n) => new Intl.NumberFormat("fr-FR").format(Number(n) || 0);
const dateFr = (d) => (d ? String(d).split("-").reverse().join("/") : "");

/** Sorte d'opération d'après le libellé du journal (POSE - PNEU NEUF, CHANGEMENT…, STOCK - TRANSFERT → …) */
const SORTES = [
  [/^CHANGEMENT/, { nom: "Changement", Icone: ArrowRightLeft, degrade: "from-ls-orange-600 to-ls-orange-400" }],
  [/^POSE/, { nom: "Pose", Icone: ArrowDownToLine, degrade: "from-emerald-700 to-emerald-500" }],
  [/^REPARATION/, { nom: "Réparation", Icone: Wrench, degrade: "from-amber-600 to-amber-400" }],
  [/^RETRAIT/, { nom: "Retrait", Icone: ArrowUpFromLine, degrade: "from-rose-700 to-rose-500" }],
  [/^PERMUTATION/, { nom: "Permutation", Icone: Repeat, degrade: "from-violet-700 to-violet-500" }],
  [/^STOCK - ENTREE/, { nom: "Entrée en stock", Icone: PackagePlus, degrade: "from-teal-700 to-teal-500" }],
  [/^STOCK/, { nom: "Mouvement de stock", Icone: Warehouse, degrade: "from-sky-700 to-sky-500" }],
  [/REFORM|REBUT/, { nom: "Réforme", Icone: Trash2, degrade: "from-slate-700 to-slate-500" }],
];
const AUTRE = { nom: "Correction / mise à jour", Icone: Pencil, degrade: "from-ls-blue-700 to-ls-blue-500" };
const sorteDe = (type) => (SORTES.find(([re]) => re.test(String(type || "").toUpperCase())) || [null, AUTRE])[1];

function Puce({ Icone, cls = "bg-slate-100 text-slate-700", children }) {
  return <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${cls}`}><Icone className="w-3.5 h-3.5 shrink-0" />{children}</span>;
}
function Tuile({ Icone, teinte, libelle, valeur, detail }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 flex items-start gap-2 min-w-0">
      <span aria-hidden className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${TEINTE[teinte]}`}><Icone className="w-4 h-4" /></span>
      <div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 leading-tight">{libelle}</div>
        <div className="text-sm font-black text-slate-900 leading-tight break-words">{valeur}</div>{detail && <div className="text-[10.5px] text-slate-500 leading-tight">{detail}</div>}</div>
    </div>
  );
}
/** Carte d'un pneu (retiré ou posé) */
function CartePneu({ sens, serie, lignes, cls, Icone }) {
  return (
    <div className={`flex-1 min-w-0 rounded-2xl border-2 p-3 ${cls}`}>
      <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wide opacity-80"><Icone className="w-3.5 h-3.5" />{sens}</div>
      <div className="mt-1 flex items-center gap-2"><CircleDot className="w-6 h-6 shrink-0 opacity-70" /><span className="font-mono font-black text-base break-all leading-tight">{serie}</span></div>
      {lignes.filter(([, v]) => v).map(([k, v]) => <div key={k} className="text-[11px] mt-0.5"><span className="opacity-70">{k} : </span><b>{v}</b></div>)}
    </div>
  );
}

const SECTIONS_PNEU = new Set(["Opération", "Pneus", "Intervenants", "Observations"]);

/** Habillage de la fiche d'une opération du registre des pneus */
export function habillageMouvementPneu(l) {
  const s = sorteDe(l.type);
  const immat = l.immat ? String(l.immat) : "";
  const intervenants = [
    l.pneumaticien && [Wrench, "bg-ls-orange-50 text-ls-orange-800", `Pneumaticien : ${nom(l.pneumaticien)}`],
    l.chauffeur && [UserCheck, "bg-teal-50 text-teal-800", `Chauffeur : ${l.chauffeur}`],
    l.superviseur && [Users, "bg-indigo-50 text-indigo-800", `Superviseur : ${nom(l.superviseur)}`],
    l.saisiPar && [User, "bg-slate-100 text-slate-700", `Saisi par ${nom(l.saisiPar)}`],
  ].filter(Boolean);
  const enTete = (
    <>
      <section className="rounded-3xl overflow-hidden bg-white border border-slate-200 shadow-lg">
        <div className={`bg-gradient-to-br ${s.degrade} text-white px-4 py-4 flex items-center gap-3`}>
          <span aria-hidden className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 shadow-inner"><s.Icone className="w-6 h-6" /></span>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-white/80">{s.nom}</div>
            <div className="font-black text-base leading-tight break-words">{l.type || "Opération pneu"}</div>
            <div className="text-[11px] text-white/85">{[dateFr(l.date), l.heure].filter(Boolean).join(" à ")}</div>
          </div>
          {l.km != null && (
            <div className="text-right shrink-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-white/75">Compteur</div>
              <div className="text-lg font-black leading-tight tabular-nums">{nombre(l.km)}</div>
              <div className="text-[10.5px] text-white/80">km</div>
            </div>
          )}
        </div>
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <Puce Icone={immat ? Truck : Warehouse} cls="bg-ls-blue-50 text-ls-blue-800 font-mono">{immat || "Stock"}</Puce>
            {l.position && <Puce Icone={CircleDot} cls="bg-violet-50 text-violet-800">Position {l.position}{l.positionDest ? <> <ArrowRight className="w-3 h-3" /> {l.positionDest}</> : null}</Puce>}
            {l.site && <Puce Icone={MapPin} cls="bg-rose-50 text-rose-800">{l.site}</Puce>}
            {l.bon && <Puce Icone={Hash} cls="bg-amber-50 text-amber-900">Bon {l.bon}</Puce>}
            {l.dimension && <Puce Icone={Tag}>{l.dimension}</Puce>}
            {l.origine && <Puce Icone={Layers} cls="bg-sky-50 text-sky-800">Origine : {l.origine}</Puce>}
          </div>
          {(l.serieRetire || l.seriePose) && (
            <div className="flex flex-col sm:flex-row items-stretch gap-2">
              {l.serieRetire && <CartePneu sens="Pneu retiré" serie={l.serieRetire} Icone={ArrowUpFromLine} cls="border-rose-200 bg-rose-50/70 text-rose-900"
                lignes={[["Motif", l.motif], ["Sculpture", l.sculptRetire != null && l.sculptRetire !== "" ? `${l.sculptRetire} mm` : ""], ["Destination", l.destination]]} />}
              {l.serieRetire && l.seriePose && <span aria-hidden className="self-center w-8 h-8 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center shrink-0 rotate-90 sm:rotate-0"><ArrowRight className="w-4 h-4 text-slate-500" /></span>}
              {l.seriePose && <CartePneu sens={l.serieRetire ? "Pneu posé" : "Pneu concerné"} serie={l.seriePose} Icone={ArrowDownToLine} cls="border-emerald-200 bg-emerald-50/70 text-emerald-900"
                lignes={[["État", l.etatPose], ...(!l.serieRetire ? [["Motif", l.motif], ["Destination", l.destination]] : [])]} />}
            </div>
          )}
          {intervenants.length > 0 && <div className="flex flex-wrap gap-1.5">{intervenants.map(([I, c, t]) => <Puce key={t} Icone={I} cls={c}>{t}</Puce>)}</div>}
          {l.obs && (
            <div className="rounded-2xl bg-violet-50/60 border border-violet-100 border-l-4 border-l-violet-400 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wide text-violet-700"><MessageSquare className="w-3.5 h-3.5" />Observation</div>
              <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap break-words">{l.obs}</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
  return { enTete, masquerSection: (t) => SECTIONS_PNEU.has(t), section: (t) => (t === "Photos" ? { Icone: CircleDot, classe: TEINTE.ciel } : {}) };
}

const SECTIONS_LOT = new Set(["Lot", "Achat", "Numéros de série", "Suivi"]);

/** Habillage de la fiche d'un lot de pneus reçu */
export function habillageLotPneus(x) {
  const e = etatLot(x);
  const at = x.createdAt || x.at;
  const recu = at ? new Date(at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : dateFr(x.date);
  const pct = Math.round((e.identifies / Math.max(1, e.recus)) * 100);
  const series = (x.series || []).map((s) => (typeof s === "string" ? s : s?.serie || "")).filter(Boolean);
  const montant = x.pu ? x.pu * x.qte : 0;
  const histo = (x.histo || []).slice().sort((a, b) => (a.at || 0) - (b.at || 0));
  const enTete = (
    <>
      <section className="rounded-3xl overflow-hidden bg-white border border-slate-200 border-t-[6px] shadow-lg" style={{ borderTopColor: e.reste ? "#DC2626" : "#059669" }}>
        <div className="bg-gradient-to-br from-teal-700 via-teal-600 to-ls-blue-500 text-white px-4 py-4 flex items-center gap-3">
          <span aria-hidden className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 shadow-inner"><Boxes className="w-6 h-6" /></span>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-white/80">Lot de pneus reçu</div>
            <div className="font-mono font-black text-base sm:text-lg leading-tight break-all">{x.num}</div>
            <div className="text-[11px] text-white/85">{[x.site || x.lieu, recu].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10.5px] font-bold uppercase tracking-wide text-white/75">Reçus</div>
            <div className="text-2xl font-black leading-tight tabular-nums">{x.qte}</div>
            <div className="text-[10.5px] text-white/80">pneu(s)</div>
          </div>
        </div>
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black text-white ${e.reste ? "bg-red-600" : "bg-emerald-600"}`}>
              {e.reste ? <Hourglass className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}{e.reste ? `${e.reste} n° à compléter` : "Complet"}
            </span>
            {(x.dim || x.marque) && <Puce Icone={CircleDot} cls="bg-slate-100 text-slate-800">{[x.dim, x.marque].filter(Boolean).join(" · ")}</Puce>}
            {x.qual && <Puce Icone={Tag} cls="bg-amber-50 text-amber-900">{x.qual}</Puce>}
            <Puce Icone={Layers} cls="bg-indigo-50 text-indigo-800">{ORIGINES_LOT[x.origine] || "Caisse"}{x.pdr ? ` · ${x.pdr}` : ""}</Puce>
            {(x.site || x.lieu) && <Puce Icone={MapPin} cls="bg-rose-50 text-rose-800">{x.site || x.lieu}</Puce>}
            {(x.par?.nom || x.by?.nom) && <Puce Icone={User}>Reçu par {nom(x.par?.nom || x.by?.nom)}</Puce>}
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600"><span>N° de série identifiés</span><span className="tabular-nums">{e.identifies} / {e.recus}</span></div>
            <div className="mt-1.5 h-2.5 rounded-full bg-slate-200 overflow-hidden"><div className={`h-full ${e.reste ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} /></div>
            {e.reste > 0 && <div className="mt-1 text-[11px] text-red-700 font-bold">Les pneus sans n° ne peuvent être ni montés, ni transférés, ni sortis.</div>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tuile Icone={Store} teinte="violet" libelle="Fournisseur" valeur={x.fournisseur || "—"} />
            <Tuile Icone={Receipt} teinte="ardoise" libelle="Facture / BL" valeur={x.fact || "—"} />
            <Tuile Icone={Banknote} teinte="ambre" libelle="Prix unitaire" valeur={x.pu ? formatF(x.pu) : "—"} />
            <Tuile Icone={Banknote} teinte="vert" libelle="Montant" valeur={montant ? formatF(montant) : "—"} />
          </div>
          {x.note && (
            <div className="rounded-2xl bg-violet-50/60 border border-violet-100 border-l-4 border-l-violet-400 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wide text-violet-700"><MessageSquare className="w-3.5 h-3.5" />Note</div>
              <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap break-words">{x.note}</p>
            </div>
          )}
        </div>
      </section>
      <CarteFiche titre="Numéros de série" compteur={series.length || null} Icone={Hash} classe={TEINTE.indigo}>
        {series.length || e.reste ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {series.map((s, i) => (
              <div key={`${s}-${i}`} className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 min-w-0">
                <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-black flex items-center justify-center shrink-0">{i + 1}</span>
                <span className="font-mono text-xs font-bold text-slate-900 truncate" title={s}>{s}</span>
              </div>
            ))}
            {e.reste > 0 && (
              <div className="col-span-2 sm:col-span-3 rounded-xl border-2 border-dashed border-red-200 bg-red-50/50 px-3 py-2 text-xs font-bold text-red-700 text-center">
                + {e.reste} pneu(s) sans n° de série
              </div>
            )}
          </div>
        ) : <p className="rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">Aucun numéro.</p>}
      </CarteFiche>
      {histo.length > 0 && (
        <CarteFiche titre="Historique du lot" compteur={histo.length} Icone={History} classe={TEINTE.ardoise}>
          <ol className="relative ml-1">
            {histo.map((h, k) => (
              <li key={k} className="relative pl-6 pb-3 last:pb-0">
                {k < histo.length - 1 && <span aria-hidden className="absolute left-[7px] top-4 bottom-0 w-0.5 bg-slate-200" />}
                <span aria-hidden className={`absolute left-0 top-1 w-4 h-4 rounded-full border-2 ${k === histo.length - 1 ? "bg-teal-600 border-teal-600" : "bg-white border-teal-400"}`} />
                <div className="text-sm font-bold text-slate-900">{h.action}</div>
                <div className="text-[11px] text-slate-500 inline-flex items-center gap-1"><Calendar className="w-3 h-3" />{h.at ? new Date(h.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : ""}{h.par?.nom ? ` · ${nom(h.par.nom)}` : ""}</div>
              </li>
            ))}
          </ol>
        </CarteFiche>
      )}
    </>
  );
  return { enTete, masquerSection: (t) => SECTIONS_LOT.has(t) };
}
