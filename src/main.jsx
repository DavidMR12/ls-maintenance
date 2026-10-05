import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

// Service worker : l'application installée sur un téléphone peut rester ouverte
// des jours. On vérifie régulièrement s'il existe une nouvelle version ; quand
// elle est prête, App affiche un bandeau « Mettre à jour » (pas de rechargement
// automatique, pour ne pas perdre une saisie en cours).
if ("serviceWorker" in navigator) {
  const avaitUneVersion = !!navigator.serviceWorker.controller;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
      setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    }).catch(() => {});
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!avaitUneVersion) return; // première installation : rien à signaler
    window.__lsMajDisponible = true;
    window.dispatchEvent(new Event("ls-maj-disponible"));
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
