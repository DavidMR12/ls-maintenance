// Signature tracée au doigt (rapport d'évolution du 15/10/2026, réponse de David du 16/10/2026) :
// fermeture d'une intervention et mouvements de stock. L'image (PNG en data URL, quelques Ko) est gardée
// dans l'enregistrement lui-même : la signature fonctionne aussi sans réseau.
import React, { useEffect, useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";

const LARGEUR = 600;
const HAUTEUR = 200;

export default function SignaturePad({ value, onChange, label = "Signature", nom }) {
  const canvas = useRef(null);
  const trace = useRef(null);
  const [vide, setVide] = useState(!value);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c.getContext("2d");
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1E293B";
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, LARGEUR, HAUTEUR);
      img.src = value;
    }
    // Pas de défilement de la page pendant qu'on signe
    const bloquer = (e) => e.preventDefault();
    c.addEventListener("touchmove", bloquer, { passive: false });
    return () => c.removeEventListener("touchmove", bloquer);
  }, []);

  const point = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * LARGEUR, y: ((e.clientY - r.top) / r.height) * HAUTEUR };
  };
  const debut = (e) => {
    e.preventDefault();
    canvas.current.setPointerCapture?.(e.pointerId);
    trace.current = point(e);
    const ctx = canvas.current.getContext("2d");
    ctx.beginPath();
    ctx.arc(trace.current.x, trace.current.y, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = "#1E293B";
    ctx.fill();
  };
  const bouger = (e) => {
    if (!trace.current) return;
    const p = point(e);
    const ctx = canvas.current.getContext("2d");
    ctx.beginPath();
    ctx.moveTo(trace.current.x, trace.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    trace.current = p;
  };
  const fin = () => {
    if (!trace.current) return;
    trace.current = null;
    setVide(false);
    onChange(canvas.current.toDataURL("image/png"));
  };
  const effacer = () => {
    canvas.current.getContext("2d").clearRect(0, 0, LARGEUR, HAUTEUR);
    setVide(true);
    onChange("");
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
          <PenLine className="w-4 h-4" /> {label} <span className="text-red-600">*</span>
        </span>
        {!vide && (
          <button type="button" onClick={effacer} className="flex items-center gap-1 text-xs font-bold text-slate-600 px-2 py-1 rounded-lg bg-slate-100">
            <Eraser className="w-3.5 h-3.5" /> Effacer
          </button>
        )}
      </div>
      <div className={`relative rounded-xl border-2 bg-white ${vide ? "border-red-300" : "border-emerald-400"}`}>
        <canvas ref={canvas} width={LARGEUR} height={HAUTEUR}
          onPointerDown={debut} onPointerMove={bouger} onPointerUp={fin} onPointerLeave={fin} onPointerCancel={fin}
          className="w-full h-36 touch-none rounded-xl cursor-crosshair" />
        {vide && <span className="absolute inset-0 flex items-center justify-center text-sm text-slate-400 pointer-events-none">Signez ici avec le doigt</span>}
        <div className="absolute left-4 right-4 bottom-6 border-b border-dashed border-slate-300 pointer-events-none" />
      </div>
      {nom && <p className="text-[11px] text-slate-500">Signé par {nom}, date et heure enregistrées automatiquement.</p>}
    </div>
  );
}

/** Signature affichée (carte d'une saisie, fiche OT) */
export function SignatureAffichee({ s, titre = "Signé par" }) {
  if (!s?.image) return null;
  const quand = s.at ? new Date(s.at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div className="inline-flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1">
      <img src={s.image} alt="Signature" className="h-8 w-auto" />
      <span>{titre} <b>{String(s.nom || "").split(" (")[0]}</b>{quand ? ` · ${quand}` : ""}</span>
    </div>
  );
}
