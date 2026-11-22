// Illustrations en couleur posées à gauche de l'en-tête de page de chaque module (v338, demande de David du 23/11/2026),
// dans le même esprit que le portefeuille de la Caisse (IllustrationPortefeuille) : même cadre 120 × 90, même taille, même ombre.
import React from "react";

const CLASSE = "w-14 h-auto drop-shadow-md";
const Or = ({ id }) => <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFD45C" /><stop offset="1" stopColor="#E59A12" /></linearGradient>;
const Bleu = ({ id }) => <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2E78D0" /><stop offset="1" stopColor="#123A7A" /></linearGradient>;
const Orange = ({ id }) => <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FF9A4D" /><stop offset="1" stopColor="#E0621A" /></linearGradient>;
const Vert = ({ id }) => <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#34D399" /><stop offset="1" stopColor="#059669" /></linearGradient>;

/** Maintenance : engrenage bleu et clé orange */
export function IllustrationMaintenance() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Bleu id="im-bleu" /><Orange id="im-orange" /></defs>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x="39" y="14" width="14" height="16" rx="3" fill="#2E78D0" transform={`rotate(${i * 45} 46 44)`} />)}
      <circle cx="46" cy="44" r="25" fill="url(#im-bleu)" />
      <circle cx="46" cy="44" r="25" fill="#ffffff" opacity="0.08" />
      <circle cx="46" cy="44" r="9" fill="#F8FAFC" />
      <g transform="rotate(-45 84 57)">
        <rect x="54" y="51" width="46" height="12" rx="6" fill="url(#im-orange)" />
        <circle cx="104" cy="57" r="13" fill="url(#im-orange)" />
        <rect x="106" y="52" width="14" height="10" rx="2" fill="#F8FAFC" />
        <circle cx="62" cy="57" r="2.5" fill="#FFE2CC" />
      </g>
    </svg>
  );
}

/** Financier : banque bleue, billet vert, pièces d'or */
export function IllustrationFinancier() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Bleu id="if-bleu" /><Or id="if-or" /><Vert id="if-vert" /></defs>
      <rect x="56" y="6" width="54" height="28" rx="4" fill="url(#if-vert)" transform="rotate(10 83 20)" />
      <circle cx="84" cy="21" r="6" fill="#A7F3D0" transform="rotate(10 83 20)" />
      <polygon points="12,36 52,12 92,36" fill="url(#if-bleu)" />
      <rect x="14" y="36" width="76" height="6" rx="2" fill="#123A7A" />
      {[20, 37, 54, 71].map((x) => <rect key={x} x={x} y="44" width="12" height="26" rx="2" fill="#E8F0FB" stroke="#9DB8DF" strokeWidth="1" />)}
      <rect x="10" y="70" width="84" height="9" rx="3" fill="url(#if-bleu)" />
      <circle cx="52" cy="27" r="4" fill="#FFD45C" />
      {[0, 1, 2, 3].map((i) => <ellipse key={`a${i}`} cx="100" cy={82 - i * 6} rx="14" ry="5" fill="url(#if-or)" stroke="#C47F0E" strokeWidth="0.8" />)}
    </svg>
  );
}

/** HSE : casque de chantier jaune et écusson vert coché */
export function IllustrationHse() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Or id="ih-or" /><Vert id="ih-vert" /></defs>
      <path d="M22 62 C22 34 40 20 58 20 C76 20 94 34 94 62 Z" fill="url(#ih-or)" />
      <rect x="52" y="18" width="12" height="44" rx="5" fill="#FFE68A" />
      <path d="M34 60 C34 44 40 34 48 28" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.5" />
      <rect x="12" y="60" width="92" height="11" rx="5.5" fill="#E59A12" />
      <path d="M86 46 L110 52 L110 66 C110 76 100 84 98 86 C96 84 86 76 86 66 Z" fill="url(#ih-vert)" transform="translate(-4 0)" />
      <path d="M88 64 L93 69 L102 58" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

/** Opérations : camion benne bleu et orange sur la route */
export function IllustrationOperations() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Bleu id="io-bleu" /><Orange id="io-orange" /></defs>
      <rect x="2" y="80" width="116" height="5" rx="2.5" fill="#CBD5E1" />
      {[14, 44, 74, 104].map((x) => <rect key={x} x={x} y="81.5" width="12" height="2" rx="1" fill="#ffffff" />)}
      <polygon points="8,26 72,26 66,60 8,60" fill="url(#io-bleu)" />
      <polygon points="8,26 72,26 71,32 8,32" fill="#ffffff" opacity="0.15" />
      <path d="M74 36 h18 l12 12 v14 h-30 z" fill="url(#io-orange)" />
      <path d="M78 40 h12 l8 8 h-20 z" fill="#DCEBFB" />
      <rect x="6" y="58" width="100" height="7" rx="3.5" fill="#123A7A" />
      {[24, 46, 88].map((x) => (
        <g key={x}><circle cx={x} cy="70" r="9" fill="#0B1E45" /><circle cx={x} cy="70" r="4" fill="#CBD5E1" /></g>
      ))}
    </svg>
  );
}

/** Planning : calendrier à en-tête orange et pastille verte cochée */
export function IllustrationPlanning() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Orange id="ip-orange" /><Vert id="ip-vert" /></defs>
      <rect x="14" y="16" width="78" height="66" rx="9" fill="#ffffff" stroke="#BFD3EE" strokeWidth="1.5" />
      <path d="M14 25 a9 9 0 0 1 9 -9 h60 a9 9 0 0 1 9 9 v9 h-78 z" fill="url(#ip-orange)" />
      <rect x="30" y="9" width="7" height="15" rx="3.5" fill="#123A7A" />
      <rect x="69" y="9" width="7" height="15" rx="3.5" fill="#123A7A" />
      {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => (
        <rect key={`${r}${c}`} x={22 + c * 17} y={41 + r * 13} width="12" height="8" rx="2"
          fill={r === 1 && c === 2 ? "#E97A28" : "#2E78D0"} opacity={r === 1 && c === 2 ? 1 : 0.75} />
      )))}
      <circle cx="96" cy="68" r="15" fill="url(#ip-vert)" stroke="#ffffff" strokeWidth="2.5" />
      <path d="M89 68 L94 73 L103 63" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

/** Pointage : horloge bleue et badge orange */
export function IllustrationPointage() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Bleu id="it-bleu" /><Orange id="it-orange" /></defs>
      <circle cx="46" cy="45" r="33" fill="url(#it-bleu)" />
      <circle cx="46" cy="45" r="26" fill="#ffffff" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
        <rect key={i} x="45" y="21" width="2" height={i % 3 === 0 ? 6 : 3} rx="1" fill="#123A7A" transform={`rotate(${i * 30} 46 45)`} />
      ))}
      <path d="M46 45 L46 30" stroke="#123A7A" strokeWidth="4" strokeLinecap="round" />
      <path d="M46 45 L58 52" stroke="#E97A28" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="46" cy="45" r="3.5" fill="#E97A28" />
      <rect x="80" y="42" width="32" height="42" rx="6" fill="url(#it-orange)" />
      <rect x="90" y="38" width="12" height="7" rx="3" fill="#123A7A" />
      <circle cx="96" cy="57" r="6" fill="#ffffff" />
      <rect x="86" y="67" width="20" height="4" rx="2" fill="#ffffff" />
      <rect x="89" y="74" width="14" height="3" rx="1.5" fill="#FFE2CC" />
    </svg>
  );
}

/** RH : deux personnes, bleue et orange */
export function IllustrationRh() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Bleu id="ir-bleu" /><Orange id="ir-orange" /><Vert id="ir-vert" /></defs>
      <circle cx="76" cy="26" r="13" fill="url(#ir-bleu)" />
      <path d="M52 80 C52 56 62 44 76 44 C90 44 100 56 100 80 Z" fill="url(#ir-bleu)" />
      <circle cx="44" cy="36" r="14" fill="url(#ir-orange)" />
      <path d="M16 86 C16 62 28 52 44 52 C60 52 72 62 72 86 Z" fill="url(#ir-orange)" />
      <circle cx="98" cy="70" r="12" fill="url(#ir-vert)" stroke="#ffffff" strokeWidth="2.5" />
      <path d="M98 64 v12 M92 70 h12" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/** Mon dossier RH : chemise jaune, document à lignes bleues */
export function IllustrationDossier() {
  return (
    <svg viewBox="0 0 120 90" className={CLASSE} aria-hidden>
      <defs><Or id="id-or" /><Bleu id="id-bleu" /></defs>
      <path d="M14 18 h28 l8 8 h50 a6 6 0 0 1 6 6 v46 a6 6 0 0 1 -6 6 h-86 a6 6 0 0 1 -6 -6 v-54 a6 6 0 0 1 6 -6 z" fill="#E59A12" />
      <g transform="rotate(-5 56 44)">
        <rect x="26" y="20" width="62" height="48" rx="4" fill="#ffffff" stroke="#BFD3EE" strokeWidth="1.2" />
        {[0, 1, 2, 3].map((i) => <rect key={i} x="34" y={30 + i * 8} width={i === 3 ? 26 : 46} height="3.5" rx="1.75" fill="#2E78D0" opacity="0.8" />)}
      </g>
      <path d="M10 46 a6 6 0 0 1 6 -6 h88 a6 6 0 0 1 6 6 l-4 32 a6 6 0 0 1 -6 6 h-82 a6 6 0 0 1 -6 -6 z" fill="url(#id-or)" />
      <circle cx="90" cy="64" r="11" fill="url(#id-bleu)" stroke="#ffffff" strokeWidth="2" />
      <circle cx="90" cy="61" r="3.5" fill="#ffffff" />
      <path d="M84 70 c1 -4 3 -5 6 -5 c3 0 5 1 6 5" fill="#ffffff" />
    </svg>
  );
}
