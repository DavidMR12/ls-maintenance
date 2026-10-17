// =============================================================
// Tableau commun (demande de David, 17/10/2026 : « de telles données dans un tableau très propre, partout dans
// l'application ») : en-tête fixe, lignes alternées, défilement horizontal sur téléphone, chiffres alignés, ligne de
// détail facultative sous une ligne (ajustement, actions), ligne cliquable.
// colonnes : [{ titre, rendu: (ligne) => contenu, classe?: "text-right", entete?: classe de l'en-tête }]
// =============================================================
import React, { Fragment } from "react";

export default function Tableau({ colonnes, lignes, cle = (l, i) => l.id ?? i, vide = "Aucune donnée.", onLigne, classeLigne, detail, largeurMin = 560, hauteurMax }) {
  if (!lignes.length) {
    return <div className="bg-white rounded-xl p-6 text-center border-2 border-dashed border-slate-200 text-slate-500 text-sm">{vide}</div>;
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-auto" style={hauteurMax ? { maxHeight: hauteurMax } : undefined}>
      <table className="w-full text-[13px] tabular-nums border-collapse" style={{ minWidth: largeurMin }}>
        <thead className="sticky top-0 z-10">
          <tr className="bg-slate-100 text-left">
            {colonnes.map((c, i) => (
              <th key={i} className={`px-2.5 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-600 border-b border-slate-200 whitespace-nowrap ${c.entete || c.classe || ""}`}>{c.titre}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => {
            const d = detail ? detail(l) : null;
            return (
              <Fragment key={cle(l, i)}>
                <tr onClick={onLigne ? () => onLigne(l) : undefined}
                  className={`${i % 2 ? "bg-slate-50/70" : "bg-white"} ${onLigne ? "cursor-pointer hover:bg-ls-blue-50" : ""} ${classeLigne ? classeLigne(l) || "" : ""}`}>
                  {colonnes.map((c, j) => (
                    <td key={j} className={`px-2.5 py-2 border-b border-slate-100 align-middle ${c.classe || ""}`}>{c.rendu(l)}</td>
                  ))}
                </tr>
                {d && <tr className={i % 2 ? "bg-slate-50/70" : "bg-white"}><td colSpan={colonnes.length} className="px-2.5 pb-2.5 border-b border-slate-100">{d}</td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Pastille de statut dans une cellule */
export const Pastille = ({ children, classe = "bg-slate-100 text-slate-700" }) => (
  <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap ${classe}`}>{children}</span>
);
