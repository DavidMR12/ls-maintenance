# LS Logistic Maintenance — Application terrain v2

Application web installable (PWA) pour le suivi de la maintenance de la flotte LS Logistic & Transport.

## ✨ Nouveautés version 2

- 🎨 **Identité visuelle LS** : logo intégré, couleurs orange & bleu de l'entreprise
- 🔒 **Fermeture obligatoire des tâches** : les pannes et réparations doivent être fermées avec une date précise pour mesurer la durée d'intervention
- ⏱️ **Compteur de temps en direct** : chaque tâche ouverte affiche depuis combien de temps elle est ouverte
- 📊 **Mesure du temps de résolution** : durée moyenne, plus longue tâche, tâches en cours
- 🚨 **Vue "Tâches à fermer"** dédiée avec tri par ancienneté
- 📅 **Date de fermeture saisissable** : permet d'enregistrer la fin réelle de l'intervention même après-coup

## 🔄 Workflow de fermeture des tâches

1. Un maintenancier saisit une **Panne** ou une **Réparation** → la tâche est créée et ouverte
2. La tâche apparaît sur la page d'accueil dans **"Vos tâches à fermer"** avec un compteur de durée
3. Quand le travail est terminé, le maintenancier (ou un autre membre de l'équipe) tape sur **"Fermer la tâche"**
4. Une modale demande :
   - **Date et heure de fermeture** (par défaut maintenant, modifiable pour rattraper le retard)
   - **Note de résolution** : ce qui a été fait, pièces remplacées
5. L'application calcule automatiquement la **durée totale** = date de fermeture − date d'ouverture
6. La tâche passe au statut "Terminé" et la durée est consultable dans l'historique et les statistiques

## ✨ Fonctionnalités complètes

- 📝 5 types : pannes, réparations, pièces changées, pièces reçues, achats
- 📸 Prise de photo intégrée
- 🚛 44 immatriculations pré-chargées
- 👥 9 maintenanciers pré-configurés
- 🌐 Synchronisation temps réel (Firebase Firestore)
- 📶 Mode hors-ligne avec synchronisation auto au retour du réseau
- ⏱️ Mesure du temps d'intervention
- 🔒 Fermeture obligatoire des pannes et réparations
- 📊 Tableau de bord et statistiques
- 🔍 Historique avec filtres et recherche
- ⬇️ Export CSV avec durées d'intervention
- 📱 Installation comme une vraie application (PWA)

## 🚀 Déploiement complet (45 min)

### 1. Créer un projet Firebase (10 min)

1. Allez sur **https://console.firebase.google.com**
2. Cliquez sur **"Ajouter un projet"**
3. Nom : `ls-maintenance` (ou autre)
4. Désactivez Google Analytics → **Continuer**
5. Attendez la création → **Continuer**

### 2. Activer Firestore Database (5 min)

1. Menu → **Build** → **Firestore Database**
2. **"Créer une base de données"** en mode production
3. Région : **eur3 (europe-west)** (plus proche de la Côte d'Ivoire)
4. **Activer**
5. Onglet **Règles** → coller le contenu de `firestore.rules` → **Publier**

### 3. Activer Firebase Storage (5 min)

1. Menu → **Build** → **Storage** → **Commencer**
2. Mode production, région par défaut → **Terminer**
3. Onglet **Règles** → coller le contenu de `storage.rules` → **Publier**

### 4. Récupérer les identifiants (5 min)

1. ⚙️ **Paramètres du projet**
2. Section **"Vos applications"** → icône **`</>`** (Web)
3. Surnom : `LS Maintenance Web` → **Enregistrer**
4. Copier le bloc `firebaseConfig`

### 5. Configurer le code (5 min)

Ouvrir `src/firebase.js` et remplacer le bloc `firebaseConfig` par celui copié depuis Firebase Console.

### 6. Tester en local (5 min)

Pré-requis : **Node.js** version 18+ installé.

```bash
npm install
npm run dev
```

→ Ouvrir `http://localhost:5173`. Tester : créer un compte maintenancier, saisir une panne, fermer la tâche, vérifier la durée.

### 7. Déployer en ligne (10 min)

**Option A — Vercel (recommandé)** :
```bash
npx vercel
```
Suivre les questions, valider les valeurs par défaut. Vercel retourne une URL `https://....vercel.app`.

**Option B — Firebase Hosting** :
```bash
npm install -g firebase-tools
firebase login
firebase init hosting
# Public directory: dist
# Single-page app: Yes

npm run build
firebase deploy --only hosting
```

### 8. Installer sur les téléphones (2 min/téléphone)

- **Android (Chrome)** : Menu → "Installer l'application" / "Ajouter à l'écran d'accueil"
- **iPhone (Safari)** : Bouton de partage → "Sur l'écran d'accueil"

## 📊 Champs enregistrés par entrée

| Champ | Description |
|---|---|
| ts | Date d'ouverture (timestamp ISO) |
| type | panne / reparation / piece_changee / piece_recue / achat |
| maintenancier | Nom de la personne qui a ouvert la tâche |
| camion | Immatriculation |
| site | Lieu (CML, Odienné, etc.) |
| piece | Pièce concernée (si applicable) |
| quantite | Quantité de pièces |
| montant | Montant FCFA (achats) |
| duree_min | Durée estimée en minutes (réparations) |
| km | Kilométrage |
| statut | en_cours / en_attente / termine |
| description | Texte libre |
| photoURL | URL de la photo |
| **closed_at** | **Date de fermeture** (nouveau) |
| **closed_by** | **Personne qui a fermé** (nouveau) |
| **resolution_note** | **Note de résolution** (nouveau) |
| **duration_ms** | **Durée totale en ms = closed_at − ts** (nouveau) |

## 🔒 Sécurité pour la production

La configuration actuelle est ouverte (utile pour tester). Pour la production, ajoutez l'authentification :

1. Firebase Console → **Authentication** → **Commencer**
2. Activer **E-mail/Mot de passe**
3. Créer un compte pour chaque maintenancier dans l'onglet **Users**
4. Modifier `firestore.rules` et `storage.rules` :
   ```
   allow read, write: if request.auth != null;
   ```

## 💰 Coût Firebase

Plan gratuit **Spark** largement suffisant pour 8 maintenanciers / 30 entrées/jour :
- Firestore : 50 000 lectures, 20 000 écritures/jour
- Storage : 5 Go stockés, 1 Go DL/jour
- Hosting : 10 Go stockés, 360 Mo/jour

## 🛠️ Personnalisation

Pour ajouter/modifier camions, sites ou maintenanciers : éditer les constantes en haut de `src/App.jsx` :
- `TRUCKS` — liste des 44 camions
- `SITES` — liste des sites
- `MAINTENANCIERS` — liste des maintenanciers
- `COMMON_PARTS` — pièces courantes proposées dans le menu déroulant

## 🎨 Identité visuelle

Les couleurs sont définies dans `tailwind.config.js` :
- `ls-orange` : palette orange LS (#E97A28)
- `ls-blue` : palette bleu LS (#2E78D0 / #1E4D8B foncé)

Le logo est intégré comme composant SVG inline dans `App.jsx` (composant `Logo`).
"# ls-maintenance" 
