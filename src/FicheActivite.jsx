// =============================================================
// Fiche détaillée commune (demande de Léonie du 18/10/2026 : « quand on clique sur une activité, on doit pouvoir
// consulter toute l'activité et télécharger le rapport, pour n'importe quel module »). Une fiche = un titre et des
// sections ; chaque section est une liste « libellé : valeur », une liste de points ou un tableau. Les mêmes sections
// donnent le PDF (jsPDF, en-tête LS commun : caisse/pdf.js). Photos affichées et listées dans le PDF (lien) ;
// signatures tracées au doigt intégrées au PDF.
// =============================================================
import React, { useState } from "react";
import { createPortal } from "react-dom";
import { X, Download, Loader2 } from "lucide-react";
import { nouveauDocument, t as txt } from "./caisse/pdf";

/** Valeur affichable (vide = ligne masquée) */
const vide = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);
const enTexte = (v) => (typeof v === "boolean" ? (v ? "Oui" : "Non") : Array.isArray(v) ? v.join(", ") : String(v));

/** Rapport PDF d'une fiche (mêmes sections que l'écran) */
export async function exporterFiche({ titre, sousTitre, rubrique, sections = [], photos = [], signatures = [], nomFichier, auteur }) {
  const { doc, tableau, section, enregistrer } = await nouveauDocument(titre, sousTitre, auteur, false, rubrique || "RAPPORT D'ACTIVITÉ");
  for (const s of sections) {
    if (s.lignes) {
      const l = s.lignes.filter(([, v]) => !vide(v));
      if (!l.length) continue;
      section(s.titre);
      tableau({ body: l.map(([k, v]) => [k, enTexte(v)]), columnStyles: { 0: { cellWidth: 55, fontStyle: "bold" } } });
    } else if (s.liste?.length) {
      section(s.titre);
      tableau({ body: s.liste.map((x) => [enTexte(x)]) });
    } else if (s.tableau?.body?.length) {
      section(s.titre);
      tableau({ head: [s.tableau.head], body: s.tableau.body.map((r) => r.map((c) => (vide(c) ? "" : enTexte(c)))) });
    }
  }
  if (photos.length) {
    section("Photos");
    tableau({ body: photos.map((p, i) => [`Photo ${i + 1}${p.libelle ? ` — ${p.libelle}` : ""}`, p.url]) });
  }
  for (const sg of signatures.filter((x) => x?.image)) {
    section(sg.titre || "Signature");
    let y = (doc.lastAutoTable?.finalY ?? 40) + 4;
    if (y > doc.internal.pageSize.getHeight() - 45) { doc.addPage(); y = 18; }
    try { doc.addImage(sg.image, "PNG", 12, y, 60, 24); } catch { /* image illisible : ignorée */ }
    doc.setFontSize(8); doc.setTextColor(80, 80, 80);
    doc.text(txt(`${sg.nom || ""}${sg.date ? ` · ${sg.date}` : ""}`), 12, y + 28);
    doc.lastAutoTable = { finalY: y + 30 };
  }
  enregistrer(`${nomFichier || titre}.pdf`);
}

/** Fenêtre de la fiche : toutes les sections, photos, signatures, bouton PDF */
export default function FicheActivite({ fiche, auteur, onClose }) {
  const [envoi, setEnvoi] = useState(false);
  if (!fiche) return null;
  const { titre, sousTitre, sections = [], photos = [], signatures = [] } = fiche;
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-slate-900/70 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3 flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <h3 className="font-black text-ls-blue-700 text-lg leading-tight">{titre}</h3>
            {sousTitre && <p className="text-xs text-slate-500">{sousTitre}</p>}
          </div>
          <button disabled={envoi} onClick={async () => { setEnvoi(true); try { await exporterFiche({ ...fiche, auteur }); } finally { setEnvoi(false); } }}
            className="px-3 py-2 rounded-lg bg-ls-blue-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
            {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Rapport PDF
          </button>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-4">
          {sections.map((s, i) => {
            if (s.lignes) {
              const l = s.lignes.filter(([, v]) => !vide(v));
              if (!l.length) return null;
              return (
                <section key={i}>
                  <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{s.titre}</h4>
                  <dl className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
                    {l.map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-2 px-3 py-1.5">
                        <dt className="text-slate-500">{k}</dt><dd className="font-medium text-slate-900 break-words whitespace-pre-wrap">{enTexte(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              );
            }
            if (s.liste?.length) {
              return (
                <section key={i}>
                  <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{s.titre}</h4>
                  <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
                    {s.liste.map((x, j) => <li key={j} className="px-3 py-1.5">{enTexte(x)}</li>)}
                  </ul>
                </section>
              );
            }
            if (s.tableau?.body?.length) {
              return (
                <section key={i}>
                  <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{s.titre}</h4>
                  <div className="rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-[13px] tabular-nums">
                      <thead><tr className="bg-slate-100 text-left">{s.tableau.head.map((h) => <th key={h} className="px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">{h}</th>)}</tr></thead>
                      <tbody>{s.tableau.body.map((r, j) => <tr key={j} className={j % 2 ? "bg-slate-50/70" : ""}>{r.map((c, k) => <td key={k} className="px-2.5 py-1.5 border-t border-slate-100">{vide(c) ? "—" : enTexte(c)}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                </section>
              );
            }
            return null;
          })}
          {photos.length > 0 && (
            <section>
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">Photos ({photos.length})</h4>
              <div className="flex flex-wrap gap-2">
                {photos.map((p, i) => <a key={i} href={p.url} target="_blank" rel="noreferrer" title={p.libelle || ""}><img src={p.url} alt={p.libelle || `Photo ${i + 1}`} className="w-24 h-24 object-cover rounded-lg border" /></a>)}
              </div>
            </section>
          )}
          {signatures.filter((x) => x?.image).map((sg, i) => (
            <section key={i}>
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{sg.titre || "Signature"}</h4>
              <div className="rounded-xl border border-slate-200 p-2 inline-block"><img src={sg.image} alt="Signature" className="h-16" /><div className="text-[11px] text-slate-500">{sg.nom}{sg.date ? ` · ${sg.date}` : ""}</div></div>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
