import React from "react";

// =====================================================================
// LOGO COMPONENT (inline SVG)
// =====================================================================
export default function Logo({ size = 40, withText = false, light = false }) {
  return (
    <svg viewBox="0 0 400 480" width={size} height={withText ? size * 1.2 : size}>
      {/* Orange chevron */}
      <path d="M 105 110 L 205 110 L 245 170 L 215 195 L 155 195 L 105 270 L 105 110 Z" fill="#B85A1F"/>
      <path d="M 105 110 L 205 110 L 240 165 L 145 165 L 105 215 L 105 110 Z" fill="#E97A28"/>
      {/* Blue chevron */}
      <path d="M 195 200 L 295 200 L 295 365 L 245 290 L 185 290 L 155 240 L 195 200 Z" fill={light ? "#1E4D8B" : "#1E4D8B"}/>
      <path d="M 195 200 L 295 200 L 295 320 L 255 265 L 165 265 L 155 240 L 195 200 Z" fill="#2E78D0"/>
      {withText && (
        <>
          <text x="200" y="410" fontFamily="Trebuchet MS, sans-serif"
                fontSize="58" fontWeight="800"
                fill={light ? "#FFFFFF" : "#2E78D0"}
                textAnchor="middle">LOGISTIC</text>
          <text x="200" y="460" fontFamily="Trebuchet MS, sans-serif"
                fontSize="38" fontWeight="800" fill="#E97A28"
                textAnchor="middle">&amp;TRANSPORT</text>
        </>
      )}
    </svg>
  );
}

