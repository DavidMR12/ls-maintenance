# Note technique — Application Maintenance LS Logistic

## Contexte

Application PWA de saisie de la maintenance d'une flotte de camions (44 véhicules).
Utilisée par les mécaniciens sur téléphone. Tout en français, devise FCFA.

## Stack technique

- **Frontend** : React 18 + Vite
- **PWA** : vite-plugin-pwa (Workbox) — installable sur téléphone, fonctionne hors-ligne
- **Base de données** : Firebase Firestore (mode natif)
- **Stockage photos** : Firebase Storage (plan Blaze)
- **Hébergement** : Vercel → https://ls-maintenance-firebase.vercel.app
- **Projet Firebase** : `lst-maintenance` (région nam5 / USA)

## Structure du projet

```
src/
  App.jsx                → toute l'UI + la logique (composant unique, ~2800 lignes)
  firebase.js            → config et initialisation Firebase
  firestore-service.js   → toutes les fonctions d'accès BDD (lecture/écriture)
  main.jsx               → point d'entrée React
  index.css              → styles Tailwind
vite.config.js           → config Vite + PWA (Workbox)
vercel.json              → config déploiement + headers anti-cache
firestore.rules          → règles de sécurité Firestore
storage.rules            → règles de sécurité Storage
tailwind.config.js       → thème (couleurs LS Logistic)
```

## LE PROBLÈME À RÉSOUDRE ⚠️

**Symptôme** : quand l'utilisateur clique « Enregistrer » sur une saisie, le bouton
reste bloqué indéfiniment sur « ENREGISTREMENT... » et **rien n'apparaît jamais
dans la base Firestore** (la base reste totalement vide, aucune collection créée).

**Observations clés** :
- Dans l'onglet **Network** du navigateur : les requêtes vers `firestore.googleapis.com`
  répondent en **status 200** (des `channel?VER=8&database=...` en boucle, type Listen/Write).
  Donc la connexion réseau à Firestore FONCTIONNE.
- Mais l'écriture (`setDoc`) ne se résout jamais — la promesse reste pending.
- L'app affiche « En ligne » (navigator.onLine = true).
- Testé depuis la Côte d'Ivoire (connexion internet locale).

## Ce qui a déjà été tenté (sans succès)

1. **Règles de sécurité** : corrigées et publiées en mode permissif total :
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} { allow read, write: if true; }
     }
   }
   ```
   → base toujours vide.

2. **Service Worker / Workbox** : retiré le runtimeCaching qui interceptait Firestore
   (NetworkFirst sur firestore.googleapis.com bloquait les écritures en les routant
   vers IndexedDB). → toujours bloqué.

3. **Écritures bloquantes** : passé les `saveEntryFS(...).catch()` (fire-and-forget)
   en `await saveEntryFS(...)` avec try/catch et alertes visibles. → ça tourne dans le vide,
   aucune erreur ne s'affiche.

4. **Valeurs undefined** : ajouté une fonction `cleanUndefined()` qui retire tous les
   champs undefined avant `setDoc` (Firestore les rejette). → toujours bloqué.

5. **Config Firebase** : vérifiée, correspond exactement au projet
   (apiKey, projectId "lst-maintenance", appId, etc.).

6. **Cache** : ajouté headers anti-cache dans vercel.json + badge de version visible
   pour confirmer que la bonne version est servie (actuellement VERSION 12 confirmée à l'écran).

## Pistes à explorer

1. **La base Firestore existe-t-elle vraiment ?**
   Dans la console Firebase, la base "default" apparaît mais reste vide.
   Vérifier qu'elle est bien initialisée en mode natif et pas en mode Datastore.

2. **Blocage réseau régional** : les serveurs Firestore US (nam5) sont-ils filtrés/lents
   depuis la Côte d'Ivoire ? Le canal `Listen` s'ouvre (200) mais l'écriture ne se termine pas.
   → Tester en changeant de réseau (4G vs wifi), ou envisager une région plus proche (europe-west).

3. **Le message d'erreur exact** : il faut absolument capturer ce que renvoie la console
   (F12 → Console) au moment du clic Enregistrer. Aucune erreur rouge n'a encore été lue
   clairement — c'est le point bloquant du diagnostic.

## Comment lancer le projet en local

```bash
npm install
npm run dev        # serveur de dev sur http://localhost:5173
npm run build      # build de production dans dist/
```

## Comment déployer

```bash
npx vercel@54.5.0 --prod
```

## Config Firebase (src/firebase.js)

Le projet utilise le SDK Firebase v10. La config est en clair dans firebase.js
(normal pour une app web Firebase — la sécurité passe par les règles Firestore).

---

Merci de votre aide ! L'objectif : que les saisies des mécaniciens arrivent bien
dans Firestore et soient visibles depuis tous les appareils.
