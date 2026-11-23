// Étiquettes QR à imprimer (rapport d'évolution du 15/10/2026) : une par article du stock et une par
// localisation de la pièce (magasin + étagère / travée). Planche A4 de 3 colonnes, à découper et coller.
import { useVuePersistante } from "../vuePersistante";
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Printer, Loader2, QrCode } from "lucide-react";
import { qrArticle, qrLocalisation } from "./Scanner";

/** Localisations distinctes du stock : { site, localisation } */
export function localisationsDuStock(stock) {
  const vues = new Map();
  for (const it of stock) {
    const loc = String(it.emplacement || "").trim();
    if (!loc || !it.site) continue;
    vues.set(`${it.site}|${loc}`, { site: it.site, localisation: loc });
  }
  return [...vues.values()].sort((a, b) => a.site.localeCompare(b.site) || a.localisation.localeCompare(b.localisation));
}

export default function Etiquettes({ stock, onClose }) {
  const [onglet, setOnglet] = useVuePersistante("etiquettes", "articles");
  const articles = useMemo(() => stock.filter((it) => it.destination !== "Camion")
    .sort((a, b) => String(a.site).localeCompare(String(b.site)) || String(a.part).localeCompare(String(b.part))), [stock]);
  const localisations = useMemo(() => localisationsDuStock(stock), [stock]);
  const [choixA, setChoixA] = useState([]);
  const [choixL, setChoixL] = useState([]);
  const [planche, setPlanche] = useState(null); // [{ image, titre, sous }]
  const [prepa, setPrepa] = useState(false);

  const basculer = (liste, setListe, cle) => setListe(liste.includes(cle) ? liste.filter((x) => x !== cle) : [...liste, cle]);
  const preparer = async () => {
    setPrepa(true);
    const QRCode = (await import("qrcode")).default;
    const options = { errorCorrectionLevel: "M", margin: 1, width: 240 };
    const a = await Promise.all(articles.filter((it) => choixA.includes(it.id)).map(async (it) => ({
      image: await QRCode.toDataURL(qrArticle(it.id), options), titre: it.part,
      sous: [it.site, it.emplacement, it.serial && `N° ${it.serial}`].filter(Boolean).join(" · "),
    })));
    const l = await Promise.all(localisations.filter((x) => choixL.includes(`${x.site}|${x.localisation}`)).map(async (x) => ({
      image: await QRCode.toDataURL(qrLocalisation(x.site, x.localisation), options), titre: x.localisation, sous: `Localisation · ${x.site}`,
    })));
    setPlanche([...a, ...l]);
    setPrepa(false);
  };

  if (planche) return <Planche etiquettes={planche} onRetour={() => setPlanche(null)} />;
  const nb = choixA.length + choixL.length;
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-4 space-y-3 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between">
          <h3 className="font-black text-ls-blue-700 flex items-center gap-2"><QrCode className="w-5 h-5" /> Étiquettes QR à imprimer</h3>
          <button onClick={onClose} aria-label="Fermer" className="p-2 rounded-xl hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-2 gap-1 bg-white border border-slate-200 shadow-sm p-1 rounded-full">
          {[["articles", `Articles (${choixA.length})`], ["localisations", `Localisations (${choixL.length})`]].map(([k, l]) => (
            <button key={k} onClick={() => setOnglet(k)} className={`py-2 rounded-full font-bold text-sm transition ${onglet === k ? "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow" : "text-slate-500"}`}>{l}</button>
          ))}
        </div>
        {onglet === "articles" ? (
          <Liste elements={articles.map((it) => ({ cle: it.id, titre: it.part, sous: [it.site, it.emplacement].filter(Boolean).join(" · ") }))}
            choix={choixA} basculer={(c) => basculer(choixA, setChoixA, c)} toutCocher={(t) => setChoixA(t ? articles.map((x) => x.id) : [])} />
        ) : (
          <Liste elements={localisations.map((x) => ({ cle: `${x.site}|${x.localisation}`, titre: x.localisation, sous: x.site }))}
            choix={choixL} basculer={(c) => basculer(choixL, setChoixL, c)} toutCocher={(t) => setChoixL(t ? localisations.map((x) => `${x.site}|${x.localisation}`) : [])}
            vide="Aucune localisation : renseignez la « Localisation de la pièce » des articles du stock." />
        )}
        <button disabled={!nb || prepa} onClick={preparer}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none text-white font-bold flex items-center justify-center gap-2">
          {prepa ? <Loader2 className="w-5 h-5 animate-spin" /> : <Printer className="w-5 h-5" />} {prepa ? "Préparation…" : `Préparer ${nb} étiquette${nb > 1 ? "s" : ""}`}
        </button>
      </div>
    </div>,
    document.body
  );
}

function Liste({ elements, choix, basculer, toutCocher, vide = "Aucun article." }) {
  if (!elements.length) return <p className="text-sm text-slate-500 py-6 text-center">{vide}</p>;
  const tout = elements.every((e) => choix.includes(e.cle));
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <label className="flex items-center gap-2 text-sm font-bold text-slate-700 pb-2">
        <input type="checkbox" checked={tout} onChange={(e) => toutCocher(e.target.checked)} className="w-4 h-4" /> Tout cocher ({elements.length})
      </label>
      <div className="overflow-y-auto divide-y divide-slate-100 border-2 border-slate-100 rounded-xl">
        {elements.map((e) => (
          <label key={e.cle} className="flex items-center gap-2 px-3 py-2 text-sm">
            <input type="checkbox" checked={choix.includes(e.cle)} onChange={() => basculer(e.cle)} className="w-4 h-4" />
            <span className="flex-1 min-w-0"><span className="font-bold">{e.titre}</span> <span className="text-xs text-slate-500">{e.sous}</span></span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** Planche à imprimer : seule la planche sort à l'impression (mécanisme de la fiche OT) */
function Planche({ etiquettes, onRetour }) {
  useEffect(() => {
    document.body.classList.add("ot-printing");
    return () => document.body.classList.remove("ot-printing");
  }, []);
  return createPortal(
    <div className="ot-portal fixed inset-0 z-[70] bg-slate-100 overflow-y-auto">
      <div className="no-print sticky top-0 bg-white border-b-2 border-slate-200 p-3 flex gap-2">
        <button onClick={onRetour} className="flex-1 py-2.5 rounded-xl bg-slate-100 font-bold text-slate-700">Retour</button>
        <button onClick={() => window.print()} className="flex-[2] py-2.5 rounded-xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-bold flex items-center justify-center gap-2">
          <Printer className="w-5 h-5" /> Imprimer ({etiquettes.length})
        </button>
      </div>
      <div className="ot-sheet bg-white max-w-3xl mx-auto p-4 grid grid-cols-3 gap-3">
        {etiquettes.length === 0 && <Loader2 className="w-6 h-6 animate-spin" />}
        {etiquettes.map((e, i) => (
          <div key={i} className="border-2 border-dashed border-slate-400 rounded-lg p-2 text-center break-inside-avoid">
            <img src={e.image} alt="" className="w-full max-w-[150px] mx-auto" />
            <div className="text-xs font-black text-slate-900 leading-tight mt-1">{e.titre}</div>
            <div className="text-[10px] text-slate-600 leading-tight">{e.sous}</div>
            <div className="text-[9px] text-slate-400 mt-0.5">LS LOGISTIC & TRANSPORT</div>
          </div>
        ))}
      </div>
    </div>,
    document.body
  );
}
