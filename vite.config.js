import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // Enregistrement fait à la main dans src/main.jsx (vérification régulière + bandeau de mise à jour)
      injectRegister: false,
      includeAssets: ["favicon.svg", "logo.svg", "camion-entete.jpg"],
      manifest: {
        name: "LS Logistic Maintenance",
        short_name: "LS Maint.",
        description:
          "Application de suivi maintenance flotte LS Logistic & Transport",
        theme_color: "#1E4D8B",
        background_color: "#FFFFFF",
        display: "standalone",
        orientation: "portrait",
        lang: "fr-FR",
        start_url: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icon-512-maskable.png", sizes: "512x512", type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff,woff2}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api/, /firestore\.googleapis\.com/, /firebase/],
        cleanupOutdatedCaches: true,
        // Le paquet principal dépasse 2 Mo (29/10/2026) : il doit rester en cache pour le hors-ligne
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Réception des notifications « push » (voir public/push-handler.js)
        importScripts: ["push-handler.js"],
        clientsClaim: true,
        skipWaiting: true,
        // ⚠️ NE PAS intercepter Firestore : il a son propre système offline
        // via persistentLocalCache dans firebase.js. L'intercepter avec workbox
        // bloque les écritures vers le serveur (les écritures restent en cache local).
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.origin === "https://firebasestorage.googleapis.com",
            // Copie locale affichée tout de suite, puis remplacée par la version du serveur :
            // une réponse ratée gardée en cache ne bloque plus une photo indéfiniment.
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "firebase-storage-cache-v2",
              expiration: { maxEntries: 200, maxAgeSeconds: 90 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
