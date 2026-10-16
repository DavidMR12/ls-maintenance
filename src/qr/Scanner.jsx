// QR codes du stock (rapport d'évolution du 15/10/2026) : étiquettes collées sur les articles et sur les
// localisations (étagère, travée…), lues avec l'appareil photo du téléphone pour éviter la saisie.
// Lecture : détecteur intégré du navigateur (Android) s'il existe, sinon la bibliothèque jsQR (iPhone).
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Camera, Loader2 } from "lucide-react";

export { qrArticle, qrLocalisation, lireQr } from "./codes.js";

/** Fenêtre de lecture : renvoie le texte du premier QR code lu, puis se ferme */
export default function Scanner({ titre = "Scanner une étiquette", onResultat, onClose }) {
  const video = useRef(null);
  const [erreur, setErreur] = useState("");
  const [pret, setPret] = useState(false);

  useEffect(() => {
    let flux = null;
    let fini = false;
    let minuterie = null;
    const toile = document.createElement("canvas");
    const ctx = toile.getContext("2d", { willReadFrequently: true });
    (async () => {
      try {
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch {
        setErreur("Caméra indisponible : autorisez l'accès à l'appareil photo pour cette application, puis réessayez.");
        return;
      }
      if (fini) { flux.getTracks().forEach((t) => t.stop()); return; }
      video.current.srcObject = flux;
      await video.current.play().catch(() => {});
      setPret(true);
      const detecteur = "BarcodeDetector" in window
        ? await window.BarcodeDetector.getSupportedFormats?.().then((f) => (f.includes("qr_code") ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null)).catch(() => null)
        : null;
      const jsQR = detecteur ? null : (await import("jsqr")).default;
      const lire = async () => {
        if (fini) return;
        const v = video.current;
        if (v && v.readyState >= 2) {
          let texte = null;
          if (detecteur) {
            const codes = await detecteur.detect(v).catch(() => []);
            texte = codes[0]?.rawValue || null;
          } else {
            const l = Math.min(v.videoWidth, 640);
            const h = Math.round((v.videoHeight / v.videoWidth) * l) || 480;
            toile.width = l; toile.height = h;
            ctx.drawImage(v, 0, 0, l, h);
            const image = ctx.getImageData(0, 0, l, h);
            texte = jsQR(image.data, l, h, { inversionAttempts: "dontInvert" })?.data || null;
          }
          if (texte) { fini = true; navigator.vibrate?.(80); onResultat(texte); return; }
        }
        minuterie = setTimeout(lire, 200);
      };
      lire();
    })();
    return () => {
      fini = true;
      clearTimeout(minuterie);
      flux?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-black flex flex-col">
      <div className="flex items-center justify-between p-3 text-white">
        <span className="font-bold flex items-center gap-2"><Camera className="w-5 h-5" /> {titre}</span>
        <button onClick={onClose} aria-label="Fermer" className="p-2 rounded-full bg-white/20"><X className="w-6 h-6" /></button>
      </div>
      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        <video ref={video} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
        {pret && <div className="relative w-64 h-64 border-4 border-ls-orange-400 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />}
        {!pret && !erreur && <Loader2 className="w-8 h-8 text-white animate-spin relative" />}
        {erreur && <p className="relative mx-6 rounded-xl bg-white p-4 text-sm text-slate-800">{erreur}</p>}
      </div>
      <p className="p-4 text-center text-sm text-white/80">Placez l’étiquette QR dans le cadre.</p>
    </div>,
    document.body
  );
}
