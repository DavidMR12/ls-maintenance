import React from "react";
import { Camera, Image as ImageIcon } from "lucide-react";

/** Photo du pointage : appareil photo ou galerie (demande de David du 04/11/2026) ; l'origine est gardée et signalée au responsable */
export default function BoutonsPhoto({ photo, galerie, onChoix, avis = "Photo de la galerie : votre responsable verra qu'elle a été importée." }) {
  const cls = `h-full min-h-[64px] flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-2xl border-2 border-dashed font-bold text-[13px] sm:text-sm text-center leading-tight cursor-pointer ${photo ? "border-emerald-400 text-emerald-700 bg-emerald-50" : "border-red-300 text-red-700 bg-red-50"}`;
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-2 auto-rows-fr gap-2">
        <label className={cls}>
          <Camera className="w-5 h-5" /> {photo && !galerie ? "Reprendre" : "Prendre une photo"}
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onChoix(e.target.files?.[0], false); e.target.value = ""; }} />
        </label>
        <label className={cls}>
          <ImageIcon className="w-5 h-5" /> {photo && galerie ? "Changer" : "Galerie"}
          <input type="file" accept="image/*" hidden onChange={(e) => { onChoix(e.target.files?.[0], true); e.target.value = ""; }} />
        </label>
      </div>
      {photo && galerie && avis && <p className="text-[11px] text-amber-800">{avis}</p>}
    </div>
  );
}
