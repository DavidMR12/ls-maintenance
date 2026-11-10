// =============================================================
// Fiche détaillée commune (demande de Léonie du 18/10/2026 : « quand on clique sur une activité, on doit pouvoir
// consulter toute l'activité et télécharger le rapport, pour n'importe quel module »). Une fiche = un titre et des
// sections ; chaque section est une liste « libellé : valeur », une liste de points ou un tableau. Les mêmes sections
// donnent le PDF (jsPDF, en-tête LS commun : caisse/pdf.js). Photos affichées et listées dans le PDF (lien) ;
// signatures tracées au doigt intégrées au PDF.
// =============================================================
import React, { useState } from "react";
import { Download, Loader2, FileText } from "lucide-react";
import { PanneauFiche, BoutonEnTete, CarteFiche, GrilleInfos, TableauFiche } from "./vuesFiche";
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

/**
 * Fenêtre de la fiche : toutes les sections, photos, signatures, bouton PDF.
 * `habillage` (facultatif, Maintenance : maintenance/HabillageSaisie.jsx ; convois : operations/HabillageConvoi.jsx) :
 * { enTete, masquer(section, libellé), masquerSection(titre), section(titre), ligne(libellé) }
 * — en-tête illustré, informations déjà dans l'en-tête masquées, icônes de couleur. Le PDF reste complet.
 */
export default function FicheActivite({ fiche, auteur, onClose, pied = null, habillage = null }) {
  const [envoi, setEnvoi] = useState(false);
  if (!fiche) return null;
  const { titre, sousTitre, sections = [], photos = [], signatures = [] } = fiche;
  const H = habillage || {};
  const decoS = (t) => H.section?.(t) || {};
  const coche = (c) => (c === "✓ Oui" ? <span className="font-bold text-emerald-700">✓ Oui</span> : c === "Non" ? <span className="text-slate-400">Non</span> : c);
  // Habillage du 09/11/2026 : fenêtre à en-tête bleu, sections en cartes, informations en tuiles
  return (
    <PanneauFiche titre={titre} sousTitre={sousTitre} Icone={FileText} onClose={onClose} z="z-[60]"
      actions={<BoutonEnTete disabled={envoi} onClick={async () => { setEnvoi(true); try { await exporterFiche({ ...fiche, auteur }); } finally { setEnvoi(false); } }}>
        {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Rapport PDF
      </BoutonEnTete>}>
      {H.enTete}
      {sections.map((s, i) => {
        if (H.masquerSection?.(s.titre)) return null;
        if (s.lignes) {
          const l = s.lignes.filter(([k, v]) => !vide(v) && !H.masquer?.(s.titre, k));
          if (!l.length) return null;
          return <CarteFiche key={i} titre={s.titre} {...decoS(s.titre)}><GrilleInfos items={l.map(([k, v]) => [k, enTexte(v), H.ligne?.(k)])} /></CarteFiche>;
        }
        if (s.liste?.length) {
          return (
            <CarteFiche key={i} titre={s.titre} compteur={s.liste.length} {...decoS(s.titre)}>
              <ul className="space-y-1.5 text-sm">
                {s.liste.map((x, j) => <li key={j} className="flex gap-2 rounded-xl bg-slate-50 px-3 py-2"><span aria-hidden className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ls-blue-500 shrink-0" /><span className="min-w-0">{enTexte(x)}</span></li>)}
              </ul>
            </CarteFiche>
          );
        }
        if (s.tableau?.body?.length) {
          return (
            <CarteFiche key={i} titre={s.titre} compteur={s.tableau.body.length} {...decoS(s.titre)}>
              <TableauFiche head={s.tableau.head} body={s.tableau.body} classe="text-[13px]" cellule={(c) => (vide(c) ? "—" : habillage ? coche(enTexte(c)) : enTexte(c))} />
            </CarteFiche>
          );
        }
        return null;
      })}
      {photos.length > 0 && (
        <CarteFiche titre="Photos" compteur={photos.length} {...decoS("Photos")}>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {photos.map((p, i) => <a key={i} href={p.url} target="_blank" rel="noreferrer" title={p.libelle || ""} className="relative block aspect-square rounded-xl overflow-hidden ring-1 ring-slate-200 shadow-sm hover:ring-2 hover:ring-ls-blue-400">
              <img src={p.url} alt={p.libelle || `Photo ${i + 1}`} className="w-full h-full object-cover" />
              {p.libelle && <span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[10px] px-1 py-0.5 truncate">{p.libelle}</span>}
            </a>)}
          </div>
        </CarteFiche>
      )}
      {signatures.filter((x) => x?.image).map((sg, i) => (
        <CarteFiche key={i} titre={sg.titre || "Signature"} {...decoS(sg.titre || "Signature")}>
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2 inline-block"><img src={sg.image} alt="Signature" className="h-16" /><div className="text-[11px] text-slate-500">{sg.nom}{sg.date ? ` · ${sg.date}` : ""}</div></div>
        </CarteFiche>
      ))}
      {pied}
    </PanneauFiche>
  );
}
