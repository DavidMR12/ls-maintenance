// v364 (demande de David du 23/11/2026) : petit pingouin pour Wave, à la place du téléphone.
// Dessin simple (pas le fichier officiel de la marque), au format des icônes lucide-react :
// le corps prend la couleur du texte (currentColor), ventre et yeux évidés laissent voir le fond de la pastille,
// bec et pattes orange. Centré dans le carré 24 × 24.
import React from "react";

export default function IconeWave({ className = "w-4 h-4", ...p }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false" {...p}>
      <path fill="currentColor" fillRule="evenodd"
        d="M12 1.6C8.3 1.6 6.4 4.5 6.4 8.1c0 1.6-.3 3-1.1 4.6-1 2-.8 5.2 1.2 6.7 1.4 1 3.4 1.3 5.5 1.3s4.1-.3 5.5-1.3c2-1.5 2.2-4.7 1.2-6.7-.8-1.6-1.1-3-1.1-4.6 0-3.6-1.9-6.5-5.6-6.5Z
           M12 9.2c-2.1 0-3.6 2.2-3.6 5.1 0 2.8 1.5 4.9 3.6 4.9s3.6-2.1 3.6-4.9c0-2.9-1.5-5.1-3.6-5.1Z
           M10.2 5.6a.95.95 0 1 0 0 1.9.95.95 0 0 0 0-1.9Z
           M13.8 5.6a.95.95 0 1 0 0 1.9.95.95 0 0 0 0-1.9Z" />
      <path fill="#F7A21B" d="M10.9 7.9h2.2L12 9.3Z" />
      <ellipse fill="#F7A21B" cx="9.6" cy="21.4" rx="1.6" ry=".75" />
      <ellipse fill="#F7A21B" cx="14.4" cy="21.4" rx="1.6" ry=".75" />
    </svg>
  );
}
