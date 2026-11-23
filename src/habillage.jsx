// =============================================================
// Habillage commun des modules (09/11/2026, demande de David : « pages plus belles ») : en-tête de page avec
// tuile d'icône, bandeau de chiffres clés, barre de navigation du bas avec l'onglet actif surligné.
// Uniquement l'apparence : aucun calcul ni aucune donnée ici.
// =============================================================
import React, { useLayoutEffect, useRef } from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Headphones, Info, Loader2, User } from "lucide-react";
import Logo from "./Logo";

/** Pastille de l'en-tête (alertes, hors ligne, envois en attente…) : même forme partout */
export const PASTILLE_ENTETE = "relative flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold border shrink-0";
export const PASTILLE_CLAIRE = `${PASTILLE_ENTETE} bg-white/5 hover:bg-white/10 border-white/25`;

/** Nom en majuscule initiale (« SUPPORT TECHNIQUE » → « Support Technique ») pour la pastille du compte */
export const nomAffiche = (n) => String(n || "").toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (x) => x.toUpperCase());

/**
 * En-tête moderne d'un module (style du Pointage, v314) : logo nu, séparateur, « LS LOGISTIC » et nom du module
 * espacé, pastilles à droite (`children`), compte en pastille, trait orange en bas à droite.
 */
export function EnTeteModule({ module, session, onMenu, children = null, largeur = "max-w-3xl", dessous = null, titreCompte = "Mon compte", nomMasqueMobile = false }) {
  const espacement = "tracking-[0.16em]"; // même espacement pour tous les modules (v351)
  return (
    <header className="relative overflow-clip bg-gradient-to-br from-[#0B1E45] via-ls-blue-900 to-ls-blue-800 text-white shadow-lg sticky top-0 z-30 rounded-b-[1.75rem]">
      <div className={`${largeur} mx-auto px-4 py-3 flex items-center justify-between gap-2`}>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="shrink-0 drop-shadow"><Logo size={34} /></span>
          <span aria-hidden className="w-px h-8 bg-white/30 shrink-0" />
          <div className="min-w-0">
            <div className="font-black text-base tracking-tight leading-tight whitespace-nowrap">LS <span className="text-ls-orange-400">LOGISTIC</span></div>
            <div className={`text-white/75 text-[10px] font-semibold ${espacement} leading-tight whitespace-nowrap`}>{module}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          {children}
          <button onClick={onMenu} title={titreCompte}
            className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-full bg-white/5 hover:bg-white/10 text-sm border border-white/25 min-w-0 max-w-[40vw] sm:max-w-[45vw]">
            {session.support ? <Headphones className="w-4 h-4 shrink-0" /> : <User className="w-4 h-4 shrink-0" />}
            <span className={`mot-entier text-left text-[12.5px] leading-tight ${nomMasqueMobile ? "hidden min-[440px]:inline" : ""}`}>{nomAffiche(session.nom)}</span>
            <ChevronRight className="w-4 h-4 text-white/70 shrink-0" />
          </button>
        </div>
      </div>
      {dessous && <div className={`${largeur} mx-auto px-4 pb-4 -mt-1 relative`}>{dessous}</div>}
      <span aria-hidden className="pointer-events-none absolute -bottom-4 -right-6 w-1/2 h-8 rounded-[100%] border-t-[3px] border-ls-orange-500 -rotate-[4deg]" />
    </header>
  );
}

/**
 * Écran d'ouverture et de chargement (demande de David du 22/11/2026) : le logo de l'application, qui « respire »,
 * à la place du rond qui tourne. Même écran pour le démarrage et pour chaque module.
 */
export function Chargement() {
  return (
    <div className="min-h-screen bg-ls-blue-700 flex items-center justify-center" role="status" aria-label="Chargement">
      <span className="animate-pulse drop-shadow-lg"><Logo size={88} /></span>
    </div>
  );
}

/** Ancien nom (v315) : même titre que partout */
export const EnTetePageModerne = (p) => <EnTetePage {...p} />;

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
  return <div ref={ref} className={`font-chiffres tabular-nums whitespace-nowrap overflow-hidden ${className}`}>{children}</div>;
}

/**
 * Titre d'une page, commun à tous les modules (maquette de David du 13/11/2026) : bande bleu clair arrondie, camion en
 * fond à droite qui s'efface vers la gauche, pastille ronde dans un halo blanc, titre et description, action à droite.
 * Le décor est dans sa propre couche découpée : rien d'autre n'est coupé (un menu de `Select` dans `action` reste visible).
 */
const ACTION_LARGE = [
  "w-full",
  "[&>button]:w-full [&>button]:justify-center [&>button]:py-3.5 [&>button]:rounded-2xl [&>button]:text-sm [&>button]:font-black [&>button]:shadow-md",
  "[&>div]:w-full [&>div]:gap-2 [&>div>button]:flex-1 [&>div>button]:justify-center [&>div>button]:py-3.5 [&>div>button]:rounded-2xl [&>div>button]:text-sm [&>div>button]:font-black [&>div>button]:shadow-md",
].join(" ");
export function EnTetePage({ Icone, titre, sousTitre, action = null, decor = null }) {
  const bande = (
    <div className="relative flex-1 min-w-0 rounded-3xl px-3 py-3 min-h-[84px] sm:min-h-[104px] flex items-center">
      <div aria-hidden className="pointer-events-none absolute inset-0 rounded-3xl overflow-clip bg-gradient-to-r from-white via-ls-blue-50/70 to-ls-blue-100/80">
        <img src="/camion-entete.jpg" alt="" className="absolute right-0 bottom-0 h-full w-auto max-w-[60%] object-cover object-left opacity-75 [mask-image:linear-gradient(to_right,transparent,black_55%)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_55%)]" />
      </div>
      <div className="relative flex items-center gap-3 w-full">
        {decor ? <span className="w-14 h-14 flex items-center justify-center shrink-0">{decor}</span> : (
        <span className="w-14 h-14 rounded-full bg-white shadow-md flex items-center justify-center shrink-0">
          <span className="w-11 h-11 rounded-full bg-gradient-to-br from-ls-blue-800 to-ls-blue-600 text-white flex items-center justify-center"><Icone className="w-5 h-5" /></span>
        </span>)}
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-black text-[#0B1E45] leading-tight">{titre}</h2>
          {sousTitre && <p className="text-xs text-slate-700 [text-shadow:0_0_6px_rgba(255,255,255,0.9)]">{sousTitre}</p>}
        </div>
      </div>
    </div>
  );
  // Bouton (« Nouveau », export…) jamais posé sur le camion : sous la bande, en bouton large sur toute la largeur comme le
  // « Nouvelle saisie » de la Maintenance (demandes de David du 13/11/2026). Plusieurs boutons : côte à côte, à parts égales.
  return action ? (
    <div className="flex flex-col gap-2">
      {bande}
      <div className={ACTION_LARGE}>{action}</div>
    </div>
  ) : bande;
}

/** Chargement d'une partie de page (liste, fiche…) : même roue partout (v354) */
export function ChargementZone({ texte = "", className = "" }) {
  return (
    <div role="status" aria-label={texte || "Chargement"} className={`flex flex-col items-center justify-center gap-2 py-10 text-sm font-semibold text-slate-500 ${className}`}>
      <span className="w-11 h-11 rounded-full bg-white shadow-md flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-ls-blue-600" /></span>
      {texte && <span>{texte}</span>}
    </div>
  );
}

/** Message flash du bas de l'écran, commun à tous les modules (v354) : { msg, type: ok | err | info } */
export function Toast({ toast }) {
  if (!toast) return null;
  const type = toast.type === "err" ? "err" : toast.type === "info" ? "info" : "ok";
  const [Icone, fond] = { ok: [CheckCircle2, "from-emerald-600 to-emerald-500"], err: [AlertTriangle, "from-red-600 to-red-500"], info: [Info, "from-ls-blue-700 to-ls-blue-500"] }[type];
  const msg = String(toast.msg ?? "").replace(/^\s*(?:❌|✅|⚠️|⚠|✓|✔️?)\s*/u, "");
  return (
    <div role={type === "err" ? "alert" : "status"} className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-[90] w-max max-w-[92%] pl-2.5 pr-4 py-2.5 rounded-2xl shadow-xl bg-gradient-to-r ${fond} text-white text-sm font-bold flex items-center gap-2.5`}>
      <span aria-hidden className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0"><Icone className="w-5 h-5" /></span>
      <span className="leading-snug">{msg}</span>
    </div>
  );
}

/** Bouton retour commun à tous les modules (demande de David du 23/11/2026 : « un bouton ovale et très beau », identique partout) */
export function BoutonRetour({ onClick, children = "Retour", className = "", ...p }) {
  return (
    <button type="button" onClick={onClick} {...p}
      className={`group inline-flex items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full bg-white border border-ls-blue-100 shadow-[0_4px_14px_rgba(15,40,90,0.12)] hover:shadow-[0_6px_18px_rgba(15,40,90,0.18)] hover:border-ls-blue-200 active:scale-[0.98] transition text-[13px] font-black text-[#0B1E45] max-w-full ${className}`}>
      <span aria-hidden className="w-7 h-7 rounded-full bg-gradient-to-br from-ls-blue-800 to-ls-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm group-hover:-translate-x-0.5 transition-transform"><ChevronLeft className="w-4 h-4" strokeWidth={2.75} /></span>
      <span className="leading-none whitespace-nowrap truncate">{children}</span>
    </button>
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
      <div className="text-[10.5px] font-bold text-white/80 leading-tight">{libelle}</div>
      <ValeurAjustee className="text-lg sm:text-xl font-black leading-tight">{valeur}</ValeurAjustee>
      {sous && <div className="text-[11px] text-white/75 leading-tight">{sous}</div>}
    </Balise>
  );
}

/**
 * Barre du bas commune à tous les modules (style du Pointage, v314 ; généralisée en v317) : barre blanche flottante
 * arrondie, onglet actif en pastille bleu nuit soulignée d'orange ; un item `central` (« Nouvelle ») a son icône dans un
 * carré orange. Au-delà de 6 onglets, défilement horizontal sur téléphone (Opérations : 9 onglets).
 * `items` = [{ id, Icone, libelle, actif, onClick, badge, central }]
 */
export function BarreBas({ items, large = false, z = "z-30" }) {
  const nombreux = items.length > 6;
  return (
    <nav className={`fixed bottom-0 inset-x-0 ${z} px-2 pb-2`} style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0px))" }}>
      <div className={`${large ? "max-w-6xl" : "max-w-3xl"} mx-auto p-1.5 rounded-[1.75rem] bg-white/95 backdrop-blur border border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.10)] ${nombreux ? "flex overflow-x-auto sm:grid [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "grid"}`}
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map(({ id, Icone, libelle, actif, onClick, badge, central }, i) => (
          <span key={id} className={`px-0.5 ${nombreux ? "shrink-0 min-w-[68px] sm:min-w-0" : ""} ${i ? "border-l border-slate-200" : ""}`}>
            <button onClick={onClick} aria-current={actif ? "page" : undefined}
              className={`w-full py-2 min-h-[56px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] tracking-tight font-bold transition-colors ${actif ? "bg-gradient-to-br from-ls-blue-800 to-ls-blue-600 text-white shadow-md" : "text-[#0B1E45] hover:bg-slate-50"}`}>
              <span className="relative">
                {central
                  ? <span className="w-7 h-7 -my-1 rounded-xl bg-gradient-to-br from-ls-orange-500 to-ls-orange-400 text-white flex items-center justify-center shadow"><Icone className="w-5 h-5" /></span>
                  : <Icone className="w-5 h-5" />}
                {badge > 0 && <span className="absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-ls-orange-500 text-white text-[10px] font-black flex items-center justify-center border-2 border-white">{badge}</span>}
              </span>
              <span className={`leading-tight text-center ${nombreux ? "whitespace-nowrap" : ""}`}>{libelle}</span>
            </button>
            {actif && <span aria-hidden className="block mx-auto -mt-1 w-10 h-1 rounded-full bg-ls-orange-500 relative" />}
          </span>
        ))}
      </div>
    </nav>
  );
}
