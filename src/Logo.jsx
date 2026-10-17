import React from "react";

// =====================================================================
// LOGO LS LOGISTIC & TRANSPORT (SVG inline) — chevrons orange et bleu, d'après le logo officiel transmis
// par David le 17/10/2026 (public/logo.svg, favicon.svg et icônes PWA générés à partir des mêmes formes).
// =====================================================================
export default function Logo({ size = 40, withText = false, light = false }) {
  return (
    <svg viewBox={withText ? "31 41 960 1210" : "31 41 960 960"} width={size} height={withText ? size * 1.26 : size} role="img" aria-label="LS Logistic & Transport">
      <path d="M 608 68 L 826 68 L 312 487 L 95 487 Z" fill="#FF7F2B" />
      <path d="M 95 487 L 312 487 L 553 785 L 432 902 Z" fill="#B1561D" />
      <path d="M 720 296 L 926 296 L 683 503 L 467 503 Z" fill="#3871C8" />
      <path d="M 467 503 L 683 503 L 923 801 L 708 801 Z" fill="#234A85" />
      <path d="M 708 801 L 923 801 L 745 975 L 527 975 Z" fill="#3871C8" />
      {withText && (
        <>
          <text x="511" y="1130" fontFamily="Trebuchet MS, sans-serif" fontSize="150" fontWeight="800"
            fill={light ? "#FFFFFF" : "#2E78D0"} textAnchor="middle">LOGISTIC</text>
          <text x="511" y="1240" fontFamily="Trebuchet MS, sans-serif" fontSize="96" fontWeight="800"
            fill="#E97A28" textAnchor="middle">&amp;TRANSPORT</text>
        </>
      )}
    </svg>
  );
}
