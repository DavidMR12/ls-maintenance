// =============================================================
// Habillage commun des modules (09/11/2026, demande de David : « pages plus belles ») : en-tête de page avec
// tuile d'icône, bandeau de chiffres clés, barre de navigation du bas avec l'onglet actif surligné.
// Uniquement l'apparence : aucun calcul ni aucune donnée ici.
// =============================================================
import React, { useLayoutEffect, useRef } from "react";

/**
 * Valeur sur une seule ligne qui rétrécit jusqu'à tenir dans sa case (gros montants dans des tuiles étroites sur
 * téléphone : signalement de David du 09/11/2026). Taille de départ donnée par les classes, puis -1 px jusqu'à 10 px.
 */
export function ValeurAjustee({ children, className = "" }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ajuster = () => {
      el.style.fontSize = "";
      let taille = parseFloat(getComputedStyle(el).fontSize) || 18;
      while (el.scrollWidth > el.clientWidth + 0.5 && taille > 10) { taille -= 1; el.style.fontSize = `${taille}px`; }
    };
    ajuster();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(ajuster);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);
  return <div ref={ref} className={`whitespace-nowrap overflow-hidden ${className}`}>{children}</div>;
}

/** Titre d'une page : tuile d'icône dégradée, titre, sous-titre, action à droite (bouton « Nouveau »…) */
export function EnTetePage({ Icone, titre, sousTitre, action = null }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-ls-blue-700 to-ls-blue-500 text-white flex items-center justify-center shadow-md shrink-0">
        <Icone className="w-5 h-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-black text-slate-900 leading-tight">{titre}</h2>
        {sousTitre && <p className="text-xs text-slate-500">{sousTitre}</p>}
      </div>
      {action}
    </div>
  );
}

/** Bandeau bleu des chiffres clés (dégradé, coins arrondis) */
export function Bandeau({ children, className = "" }) {
  return (
    <section className={`rounded-3xl bg-gradient-to-br from-ls-blue-700 via-ls-blue-700 to-ls-blue-500 text-white p-4 shadow-lg space-y-3 ${className}`}>
      {children}
    </section>
  );
}

/** Chiffre du bandeau : touchable s'il mène quelque part */
export function ChiffreBandeau({ libelle, valeur, sous, onClick, alerte = false, accent = false }) {
  const Balise = onClick ? "button" : "div";
  return (
    <Balise onClick={onClick} className={`text-left rounded-2xl p-3 border min-w-0 ${alerte ? "bg-red-500/90 border-red-300" : accent ? "bg-ls-orange-500 border-ls-orange-300 shadow-md" : "bg-white/10 border-white/15"} ${onClick ? "hover:bg-white/15" : ""}`}>
      <div className="text-[10.5px] font-bold uppercase tracking-wide text-white/80 leading-tight">{libelle}</div>
      <ValeurAjustee className="text-lg sm:text-xl font-black leading-tight">{valeur}</ValeurAjustee>
      {sous && <div className="text-[11px] text-white/75 leading-tight">{sous}</div>}
    </Balise>
  );
}

/** Barre du bas : `items` = [{ id, Icone, libelle, actif, onClick, badge }] ; un item `central` = gros bouton orange */
export function BarreBas({ items, large = false, z = "z-30", pastille = false }) {
  // Variante « pastille » (Pointage, maquette du 13/11/2026) : barre flottante arrondie, onglet actif en pastille bleu nuit
  if (pastille) return (
    <nav className={`fixed bottom-0 inset-x-0 ${z} px-2 pb-2`}>
      <div className={`${large ? "max-w-5xl" : "max-w-3xl"} mx-auto grid p-1.5 rounded-[1.75rem] bg-white/95 backdrop-blur border border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.10)]`}
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map(({ id, Icone, libelle, actif, onClick, badge }, i) => (
          <span key={id} className={`px-0.5 ${i ? "border-l border-slate-200" : ""}`}>
            <button onClick={onClick} aria-current={actif ? "page" : undefined}
              className={`w-full py-2 min-h-[56px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${actif ? "bg-gradient-to-br from-ls-blue-800 to-ls-blue-600 text-white shadow-md" : "text-[#0B1E45] hover:bg-slate-50"}`}>
              <span className="relative">
                <Icone className="w-5 h-5" />
                {badge > 0 && <span className="absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-ls-orange-500 text-white text-[10px] font-black flex items-center justify-center border-2 border-white">{badge}</span>}
              </span>
              <span className="leading-tight text-center">{libelle}</span>
            </button>
            {actif && <span aria-hidden className="block mx-auto -mt-1 w-10 h-1 rounded-full bg-ls-orange-500 relative" />}
          </span>
        ))}
      </div>
    </nav>
  );
  return (
    <nav className={`fixed bottom-0 inset-x-0 ${z} bg-white/95 backdrop-blur border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]`}>
      <div className={`${large ? "max-w-5xl" : "max-w-3xl"} mx-auto grid gap-0.5 px-1 py-1`} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map(({ id, Icone, libelle, actif, onClick, central, badge }) => (central ? (
          <button key={id} onClick={onClick} className="flex flex-col items-center justify-center gap-0.5">
            <span className={`w-12 h-12 -mt-6 rounded-2xl flex items-center justify-center shadow-lg border-4 border-white bg-gradient-to-br ${actif ? "from-ls-orange-600 to-ls-orange-500" : "from-ls-orange-500 to-ls-orange-400"}`}>
              <Icone className="w-6 h-6 text-white" />
            </span>
            <span className={`text-[10.5px] font-bold ${actif ? "text-ls-orange-600" : "text-slate-500"}`}>{libelle}</span>
          </button>
        ) : (
          <button key={id} onClick={onClick} aria-current={actif ? "page" : undefined}
            className={`py-1.5 min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold transition-colors ${actif ? "bg-ls-blue-50 text-ls-blue-700" : "text-slate-500 hover:text-slate-700"}`}>
            <span className="relative">
              <Icone className={`w-5 h-5 ${actif ? "stroke-[2.5]" : ""}`} />
              {badge > 0 && <span className="absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-ls-orange-500 text-white text-[10px] font-black flex items-center justify-center border-2 border-white">{badge}</span>}
            </span>
            <span className="leading-tight text-center">{libelle}</span>
          </button>
        )))}
      </div>
    </nav>
  );
}
