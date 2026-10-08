# CLAUDE.md — LS Maintenance (carnet de bord flotte)

Application PWA de suivi de la maintenance de la flotte de **LS Logistique & Transport** (camions, sites miniers/industriels en Côte d'Ivoire). Utilisée sur téléphone par les maintenanciers. **Tout est en français, devise FCFA.**

## Contexte projet

- Propriétaire et développeuse de l'app : Léonie Soulama. David apporte le support technique. Garder les explications simples et concrètes.
- URL de production : https://ls-maintenance-firebase.vercel.app
- Dépôt GitHub : DavidMR12/ls-maintenance (privé)
- Projet Firebase : `lst-maintenance` — Firestore `(default)`, région eur3, édition **Standard**

## Stack

React 18 + Vite 5, Tailwind CSS 3, `lucide-react` (icônes), Firebase v10 (Firestore, Storage, Auth importé), `vite-plugin-pwa` (Workbox), Cloud Functions (dossier `functions/`), hébergement Vercel.

## Commandes

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # build de production dans dist/
npm run preview
```

Il n'y a ni tests ni linter : valider en lançant `npm run build` puis en testant à la main dans le navigateur.

**Déploiement** : `vercel --prod` depuis la **racine du projet** (jamais depuis `src/`). Pas d'intégration Git avec Vercel, donc aucun déploiement automatique au push. Vercel bloque le déploiement si l'e-mail de l'auteur du dernier commit n'est pas reconnu : les commits de ce dépôt doivent être signés `leonie.makosso@yahoo.fr` (réglé dans le `git config` local du dépôt). Cloud Functions : `firebase deploy --only functions`.

## Structure

```
src/App.jsx              Toute l'UI et la logique métier (~3000 lignes, composants dans un seul fichier)
src/firebase.js          Init Firebase (config, Firestore en long-polling forcé)
src/firestore-service.js Tout l'accès aux données (entries, stock, photos)
src/main.jsx, index.css  Point d'entrée, styles Tailwind
functions/index.js       Cloud Function onPanneCreated (alerte panne)
firestore.rules          Règles Firestore (à publier aussi dans la console)
storage.rules            Règles Storage
vite.config.js           Vite + PWA/Workbox
vercel.json              Build + headers anti-cache
```

### Constantes de configuration en haut de `src/App.jsx`

`FAMILLES`, `ENGINS`, `SITES`, `MAINTENANCIERS_GROUPES`, `EVENT_TYPES`, `STATUSES`, `COMMON_PARTS`, `PART_CATEGORIES`, `DAILY_CHECKLIST`, `VIDANGE_CHECKLIST`.

- **Parc** : `ENGINS` reprend le registre du parc (79 engins + attelages). `id` est la valeur stockée dans le champ `camion` ; `alias` regroupe plaques provisoires WW-CI et anciennes écritures. Toujours comparer les engins via `enginId()` / `getEngin()` (normalisation sans tirets ni espaces), jamais avec `===` sur `camion`. `compteur` vaut `km`, `h` ou `null` (attelage). Les engins sans plaque ont un code provisoire `LS-0NN` : à leur immatriculation, mettre la plaque en `id` et garder `LS-0NN` en `alias`.
- Écran **Parc** (`ParcView`) : dernier relevé et dernière vidange par engin, calculés depuis `entries` (type `releve_compteur` et compteurs des autres types). `INTERVALLE_VIDANGE` (10 000 km / 250 h) est une valeur par défaut à confirmer.
- **Pneus** (sous-onglet de Parc, `PneusView`) : suit le dossier technique « LS PneuSuivi · Positions » v1.0. Collections `pneus/{serial}` (un doc par pneu, `/` remplacé par `_` dans l'id) et `journal_pneus` (ajout seul). Les positions d'un engin se déduisent des pneus `location: "CAMION"` (pas de doc camion). Codes E1G… / R1GE… / RS / RSR ; configurations par famille dans `PNEU_CONFIG_PAR_FAMILLE`. Règles métier dans les fonctions `op*` (lèvent une Error), écriture atomique par `commitPneus` (writeBatch). Sous-traitants volontairement exclus.
- **Fiches & échéances** (sous-onglet de Parc, `FichesView`) : valeurs de départ dans `src/data/fiches-engins-initial.json` (VIN, site, VT, assurance, carte de transport, liens Drive). Une entrée `document_admin` (`doc_type` : vt / assurance / carte_transport, `date_expiration`, photo du justificatif) plus récente remplace la valeur de départ : pas de collection dédiée, l'historique reste dans `entries`.
- **Validation des achats** (Contrôle > Achats ; v40 : chaque achat affiche Quantité · Prix unitaire · Total ; `montant` d'un achat = **total**, prix unitaire = `prix_unitaire` enregistré (entrée en stock) sinon total ÷ quantité, via `prixUnitaireAchat` ; le formulaire indique « Montant total » et le prix par unité calculé) : `isAchat` = `achat` ou `piece_recue` avec montant ; champ `validation_achat` (en_attente / validee / rejetee), `achat_valide_par`, `achat_valide_le`, `achat_motif_refus`. La pièce achetée directement passe par la validation des sorties. Règle commune (`raisonRefusValidation`) : le validateur est `me` (nom choisi à la connexion, en mode admin) et ne peut être ni le demandeur ni `paye_par` ; justificatif photo exigé pour un achat. À la création : fournisseur obligatoire, engin ou « achat général » (`achat_general`), `mode_paiement`, `paye_par`.
- **Alertes** (cloche de l'en-tête, vue `alertes`) : `calculerAlertes()` dérive tout des données déjà chargées (pannes < 48 h, tâches ouvertes > 7 j, validations, achats sans justificatif, échéances VT/assurance/carte, vidanges, relevés, pneus < 3 mm, ruptures). Aucun envoi quand l'application est fermée. Notification locale (`showNotification` du service worker) à l'arrivée d'une nouvelle panne saisie par quelqu'un d'autre, si l'utilisateur l'a autorisée.
- **Rapport mensuel** (bouton dans la Synthèse, `RapportMensuel` / `calculerRapport`) : activité, disponibilité (immobilisation = pannes + réparations + attentes de pièces, intervalles fusionnés par engin), coûts imputés (achats directs, pièces du stock au prix unitaire, dépenses d'OT ; les entrées en stock ne sont pas imputées), coût par engin et par site, compteurs, vidanges, pneus, échéances, liste des pannes, cadres de signature. Impression via le même mécanisme que la fiche OT (portail + `ot-printing`).
- **Stock** : les quantités ne se modifient plus librement. Ajustement réservé au mode admin (quantité comptée + motif), tracé par une entrée `ajustement_stock` (type caché de la saisie, `cache: true`) visible dans « Entrées / sorties » ; la suppression d'un article est aussi tracée.
- **Photos de pneus** : photo facultative à chaque opération, rattachée au pneu (`photoURL`) et à la ligne de journal ; hors-ligne, mise en file (`queuePhoto("pneus", pneuDocId(serial))`) et rattachée au pneu seulement.
- Le personnel est dans `MAINTENANCIERS_GROUPES` (Direction, Superviseurs, Assistants superviseur, Service maintenance). `MAINTENANCIERS` est une **liste plate dérivée** via `flatMap`, utilisée par les filtres. Ne pas la redéfinir à la main.
- **Sites (v37)** : liste unique Maintenance / Caisse dans `functions/shared/sites.js` (`SITES`, 22 sites du tableau de bord transmis par la Direction le 08/10/2026). `siteActuel()` ramène à la lecture les anciennes écritures (Kasseré et Mine Tengrela → Tengréla, CML (Mine Lauzoua) → CML, Soubré → PFO Soubré, Bouaké / PFO Odienné / ORYX Gaz / En transit / Autre → Hors site, noms de la première config Caisse) : entrées et stock (`normaliserNoms`), demandes de la Caisse (`caisse-service.js`). Rien n'est réécrit en base ; un site inconnu reste tel quel pour l'historique. Les sites ne se modifient plus dans les Paramètres de la Caisse (`fusionnerConfig` / `validerConfig` imposent `SITES`).
- **Anciens noms** : `NOMS_ANCIENS` / `nomActuel()` (firestore-service.js) ramènent les anciennes écritures (« Koita sidi », « Boris (Resp. Maintenance) »…) au nom actuel **à la lecture** (entrées, stock, `localStorage["ls-me"]`). Rien n'est réécrit en base ; à compléter si un nom change encore.
- Le nom choisi à la connexion est stocké tel quel (chaîne complète, rôle entre parenthèses inclus) dans `localStorage["ls-me"]` et dans le champ `maintenancier` des entrées. **Renommer une personne casse la correspondance avec les anciennes entrées** dans les filtres et statistiques.

## Modèle de données (Firestore)

Collections : `entries` (enregistrements de maintenance) et `stock`. Les IDs viennent de `newId()`.

Champs principaux d'une entrée : `ts` (ouverture), `type`, `maintenancier`, `camion`, `site`, `piece`, `quantite`, `montant`, `duree_min`, `km`, `statut` (`en_cours` / `en_attente` / `termine`), `description`, `photoURL`, `closed_at`, `closed_by`, `resolution_note`, `duration_ms`, `validation`.

Champs ajoutés en v13 : `heures` (compteur horaire), `ot_numero`, `ot_nature`, `ot_priorite`, `ot_intervenants`, `ot_depenses` (`[{libelle, categorie, montant, par, date}]`), `provenance` (`stock` / `achat_direct`), `stockId`, `stock_site`, `emplacement`, `prix_unitaire`, `ancienne_piece` (`rebut` / `conservee`), `fournisseur`. Articles de `stock` : `emplacement`, `prix_unitaire`.

Types (`EVENT_TYPES`) : `panne`, `reparation`, `maintenance_journaliere`, `vidange`, `attente_piece`, `piece_changee`, `rebut`, `piece_recue`, `achat`.

- Les types avec `requiresClosure: true` (panne, réparation, attente de pièces) créent une **tâche ouverte** qu'il faut fermer avec une date. Durée = `closed_at − ts`.
- **Ordres de travail** : `OT_TYPES` (panne, réparation, vidange) reçoivent un `ot_numero` `OT-AAAA-NNNN` calculé dans `handleSave` (max de l'année + 1, côté client). Une `piece_changee` peut être rattachée à un OT via le même `ot_numero`. Fiche OT imprimable : composant `OtModal` (portail + styles `@media print` dans `index.css`).
- **Mouvements de stock** (`OUTFLOW_TYPES` = `piece_changee`, `rebut`) : doivent être validés par l'admin (`validation` : `validee` / `rejetee`). La validation décrémente l'article `stockId` (choisi dans n'importe quel magasin), sauf `provenance: "achat_direct"`. `piece_recue` incrémente le stock tout de suite (crée l'article si besoin). Une réception faite depuis l'onglet Stock écrit aussi une entrée `piece_recue` (`origine: "reception_stock"`) pour le journal des mouvements, sans re-modifier la quantité. L'onglet « Entrées / sorties » du Stock est calculé à partir de `entries`.
- Les anciennes entrées sans `stockId` retombent sur la correspondance site + nom de pièce (fragile : une faute de frappe empêche la décrémentation).
- Un maintenancier ne peut plus supprimer une entrée après 24 h (`DELETE_LOCK_MS`). L'admin n'a pas cette limite.
- L'accès admin passe par un code PIN (`ADMIN_PIN` dans `App.jsx`) : validation des sorties de pièces, suppression sans limite, contrôles.

## Pièges connus (à ne pas redécouvrir)

- **cleanUndefined** ne doit descendre que dans les objets simples : avant la v15 il transformait les Timestamp en maps `{seconds, nanoseconds}` et `serverTimestamp()` en `{_methodName}`. Les anciennes entrées ont donc un `ts` en map, d'où le tri des entrées côté client dans `subscribeEntries`.
- **Nouvelles collections** : `firestore.rules` bloque tout ce qui n'est pas listé ; toute nouvelle collection exige de republier les règles (console Firebase ou `firebase deploy --only firestore:rules`).

- **Dates** : toujours passer par `normalizeTs()` (dans `firestore-service.js`) avant `.slice()` ou tout traitement de chaîne. Les champs créés à la main dans la console Firebase peuvent avoir un format inattendu (`{seconds, nanoseconds}`) et provoquaient un écran blanc (`e.ts.slice is not a function`).
- **Édition Firestore** : la base doit être en **Standard**. En Enterprise, le SDK temps réel échoue silencieusement (404 + retries) et l'app met très longtemps à charger.
- **Hors-ligne (v20)** : cache Firestore persistant (`persistentLocalCache` dans `firebase.js`). Une écriture SDK ne se résout qu'à la confirmation serveur : toujours passer par `ecrire()` (firestore-service.js), qui rend la main après 2,5 s avec `"en_attente"` ; un refus tardif déclenche l'événement `ls-erreur-ecriture`. Pas de `runTransaction` (impossible hors-ligne) : le stock utilise `increment()`. Les entrées non envoyées portent `_enAttente` (jamais réenregistré). Les photos sans réseau passent par la file IndexedDB (`queuePhoto` / `flushPendingPhotos`). Le n° d'OT est calculé localement : deux téléphones hors-ligne peuvent produire le même numéro.
- **Réseau** : `experimentalForceLongPolling: true` est volontaire dans `firebase.js` (réseaux qui bloquent les WebSockets). Ne pas le retirer sans test sur le terrain.
- **Workbox** : ne jamais intercepter `firestore.googleapis.com` dans `runtimeCaching`, cela bloque les écritures.
- **Cache** : `vercel.json` force le no-cache sur `/`, `index.html`, `sw.js`, `registerSW.js`. Le badge « VERSION N — date » sur l'écran de connexion sert à confirmer quelle version est servie. Penser à l'incrémenter à chaque déploiement important.
- **Cloud Functions** : le déploiement exige des rôles IAM sur le compte de service de calcul (Cloud Build Service Account, Artifact Registry Writer, Logs Writer).
- **Compte de service des fonctions** (`303282700556-compute@developer.gserviceaccount.com`) : la politique de l'organisation bloque les droits automatiques, ses rôles sont posés à la main (IAM). C'est aussi le compte de construction des fonctions : sans le rôle Compte de service Cloud Build, le déploiement échoue (« missing permission on the build service account »). Il lui faut : Compte de service Cloud Build, Utilisateur Cloud Datastore (écrire dans Firestore, sinon `PERMISSION_DENIED` à la première écriture), Administrateur Firebase Authentication (comptes, claims), Demandeur Cloud Run (sinon Eventarc ne peut plus appeler les fonctions : « lacks run.routes.invoke »), Destinataire d'événements Eventarc, Rédacteur Artifact Registry, Rédacteur de journaux. Symptôme côté application : « Le serveur ne répond pas » (la fonction ne peut même pas écrire sa réponse d'erreur). Diagnostic : `firebase functions:log --only traiterCommande`. Les événements refusés sont représentés automatiquement (de plus en plus espacés) une fois le droit rétabli. Après un déploiement raté, le suivant peut afficher « Skipped (No changes detected) » alors que le nouveau code n'est pas en ligne : modifier le code des fonctions (même un commentaire) pour changer l'empreinte. Sous cmd, `set VAR=valeur && commande` ajoute un espace final à la valeur.

## Notifications push

`functions/index.js` : `onPanneCreated` (nouvelle panne → abonnés « pannes ») et `onValidationDemandee` (achat / sortie `en_attente` → abonnés « validations »), région europe-west1, envoi FCM en messages « data » à partir de la collection `push_tokens`. L'affichage est fait par `public/push-handler.js`, importé dans le service worker (`workbox.importScripts`). Le téléphone s'abonne depuis l'écran Alertes (`activerPush` dans App.jsx). Prérequis : offre Firebase **Blaze**, clé publique Web Push dans `VAPID_PUBLIC_KEY` (`src/firebase.js`), règles `push_tokens` publiées. Les jetons invalides sont supprimés à l'envoi.

**WhatsApp** : `onPanneWhatsApp` envoie le modèle approuvé `alerte_panne` (API Cloud de Meta, 4 paramètres : engin, site, description, auteur) aux numéros de `WHATSAPP_DESTINATAIRES`. Configuration dans `functions/.env` (non versionné : `WHATSAPP_PHONE_ID`, `WHATSAPP_DESTINATAIRES`, `WHATSAPP_MODELE`, `WHATSAPP_LANGUE`, `WHATSAPP_API_VERSION`) et jeton dans le secret Firebase `WHATSAPP_TOKEN` (doit exister avant tout `firebase deploy --only functions`). Sans `WHATSAPP_PHONE_ID`, la fonction n'envoie rien. L'ancienne version Twilio est dans l'historique Git (avant v22).

## Sécurité — points d'attention

- `firestore.rules` autorise actuellement lecture/écriture à tous sur `entries` et `stock` (pas d'authentification). À durcir si l'app sort du cadre interne.
- Le code PIN admin et les numéros des destinataires d'alerte sont en clair dans le code source.
- Ne jamais committer `.env*` ni coller de clés/tokens dans le code.

## Conventions

- Interface et messages en français ; garder le ton simple (utilisateurs sur téléphone, parfois peu à l'aise avec la technique).
- Mobile first : tester en viewport étroit.
- Styles : classes Tailwind, couleurs de marque `ls-orange` (#E97A28) et `ls-blue` (#2E78D0, foncé #1E4D8B) définies dans `tailwind.config.js`.
- Le logo est un composant SVG inline (`Logo` dans `App.jsx`).
- Les accès base passent uniquement par `firestore-service.js`, pas d'appel Firestore direct dans les composants.

## Documentation existante (en partie périmée)

- `README.md` : décrit la v2 et la procédure de déploiement initial (mentionne 9 maintenanciers et 5 types d'événements, c'est dépassé).
- `NOTE_POUR_DEVELOPPEUR.md` : décrit un ancien blocage des écritures Firestore, **aujourd'hui résolu**. Garder uniquement comme historique.

## Module Caisse (en construction)

Spécification : `Caisse_LS/CLAUDE.md` (règles métier, à respecter à la lettre), prototype de référence `Caisse_LS/caisse-ls-original.html`, configuration de départ `Caisse_LS/seed-config.json`.

Décisions prises (octobre 2026) :
- **Firebase** (pas Supabase) : même projet, même application, portail d'entrée selon le rôle.
- **Connexion individuelle obligatoire** (nom + code personnel), rôles Caisse : DG, RAF, TECH, OPS, CAISSE, SUP. Liste du personnel et rôles à recevoir (tableur).
- **Registre de pneus unique** (`pneus`, `journal_pneus`) : la Caisse crée les pneus (réception par lot : prix, lot, facture) et les envoie entre dépôt et sites ; la Maintenance monte, permute, répare, réforme. « Sur site » = `location: "STOCK"` avec `lieu` = le site ; dépôt = `lieu` = `depot` de la config.
- Toute action sur une demande passe par une **Cloud Function** (règles Firestore : pas d'écriture directe des demandes) ; numéros LS-AAMM-NNN / PN-AAMM-NNN par compteur transactionnel côté serveur.
- Pas de reprise de données (le prototype n'a jamais servi). Liste des sites à unifier (en attente).
- Charte visuelle : celle de l'application Maintenance (bleu / orange LS, Tailwind), pas celle du prototype.

Logique métier pure dans `functions/shared/caisse/` (aucune dépendance Firebase), importée par l'application et par les Cloud Functions : montants, circuit, permissions, contrôles de saisie, transitions, numérotation, pneus. Tests Vitest à côté (`npm test`, au moins un test par règle) ; exclus du déploiement des fonctions (`firebase.json`).

**Écrans (v27)** : `src/caisse/` — `CaisseApp.jsx` (en-tête, navigation basse Demandes / Nouvelle / Pneus / Paramètres, liste du mois avec tuiles, « À valider par vous », filtres, export CSV), `NouvelleDemande.jsx` (formulaire, contrôles en direct, circuit prévu, brouillon `caisse-draft`, photos réduites 1400 px / JPEG 0,78), `DetailDemande.jsx` (bandeau, boutons selon `permissions.js`, circuit, lignes, photos, historique, fenêtres valider / refuser / payer / reçu / annuler), `Parametres.jsx` (DG ; consultation pour les autres), `caisse-service.js` (abonnements, envoi des photos, commandes). L'utilisateur Caisse = `{ uid, nom, roles: [roleCaisse] }` ; exécutants = comptes CAISSE / RAF. Rations : champ `beneficiaires` (liste de noms cochés dans tout le personnel, plus des noms libres ; `nettoyerBeneficiaires` côté serveur, vide pour les autres types ; avertissement si aucun), affiché dans le détail et en dernière colonne de l'export CSV. **v43** : mode de paiement **Chèque** (ajouté par `fusionnerConfig` s'il manque) ; pièces **« Pour le stock du site »** (`POUR_STOCK`, à la place du camion : camion et modèle facultatifs) ; **sites ajoutés par l'administrateur** (DG ou support) dans Caisse > Paramètres > Sites : `config/sites { ajouts }` (lisible par tout compte actif, écrit par la commande `modifierSites`), fusionnés par `tousLesSites()` dans la Maintenance (`SITES` d'App.jsx recalculé à chaque rendu) et la Caisse ; **ajout rapide d'une personne** (chauffeur…) dans la carte Personnel. **v44** : justificatif photo **imposé pour les rations** (`fusionnerConfig` / `validerConfig` forcent `photo: true` sur le type `ration`) ; **photo des articles achetés** exigée avec le reçu pour les types `pieces`, `pneu`, `fourn` (`exigePhotoArticles`, `recu.photoArticles`). **Solde de la caisse (v41)** : visible seulement par la RAF, la DG et le support (`peutVoirSolde`, règles `voitSolde` sur `caisse_solde` / `caisse_mouvements`, écrits uniquement par les fonctions). `caisse_solde/actuel.montant` tenu par le serveur : `definirSoldeCaisse` (départ ou recomptage, écart tracé), `approvisionnerCaisse` (+), et `payerDemande` retire le total de la demande dans la MÊME transaction (tous modes de paiement) ; chaque mouvement dans `caisse_mouvements`. Alerte : bandeau rouge en haut de la Caisse (`AlerteSolde`) sous `config.seuilSolde` (1 500 000 F par défaut, modifiable dans Paramètres). Notification téléphone (FCM) à faire plus tard. Les paiements antérieurs à la v41 ne sont pas déduits : le solde de départ doit être compté le jour de la mise en service. **Fournisseur obligatoire (v39)** pour toute demande (contrôle bloquant `ko` dans `controlerDemande`, champ affiché pour tous les types avec suggestions des fournisseurs déjà utilisés) ; une demande envoyée sans fournisseur ne peut pas être validée (`fournisseurManquant`, refus dans `valider`, bouton masqué et bandeau rouge dans le détail) tant qu'elle n'est pas modifiée. **Listes de la demande (v35)** : camion / engin choisi dans le registre du parc partagé `src/data/parc.js` (`ENGINS`, `FAMILLES`, `getEngin`, `enginId`, extraits d'App.jsx ; recherche aussi par alias ; pour les pièces, la marque remplit « modèle » si vide ; saisie libre possible ; pour les rations seulement, groupe « Autres cas » : « Pas de camion » et « Malade » (`CAS_SANS_CAMION`, refusés par le contrôle pour les pièces) — v42). Bénéficiaire des fonds et bénéficiaires des rations choisis dans `caisse_config/personnel` (170 personnes de la paie de septembre 2026 : nom, poste, catégorie, site ; fichier source `functions/shared/personnel-initial.json`, **jamais importé côté application** car le code client est public) complétée par les comptes ; chargée puis modifiée par la DG dans Paramètres (commande `enregistrerPersonnel`, `validerPersonnel`). Le module Pneus de la caisse (réception, transferts) reste à faire.

**Serveur** : `functions/caisse.js` (`COMMANDES_CAISSE`, branchées dans le `traiterCommande` de comptes.js) : `creerDemande` (numéro LS-AAMM-NNN dans la même transaction que l'écriture, compteur `compteurs/LS-AAMM`), `validerDemande`, `refuserDemande`, `payerDemande`, `joindreRecuDemande`, `modifierDemande`, `annulerDemande`, `enregistrerConfigCaisse` (DG, `validerConfig`). Les rôles viennent du jeton (`getUser`), jamais de la commande. Photos dans Storage `photos/caisse/…` (seules références acceptées par le serveur). Dates des demandes en millisecondes. `firestore.rules` (transition) ouvre déjà la lecture de `demandes`, `lots_pneus`, `caisse_config` aux membres de la caisse.

À aligner : la clé des documents `pneus` est `cleSerie()` (caractères hors `A-Z0-9_.~:@+-` → « - ») alors que la Maintenance utilise encore `pneuDocId()` (seul « / » remplacé). Identiques pour les séries alphanumériques ; une seule série importée diffère (« PNEU DE SECOURS », donnée erronée de la source).

## Connexion individuelle et portail (v26)

- **Comptes** : Firebase Auth e-mail / mot de passe ; e-mail technique `slug-xxxx@comptes.lslogistic-transport.com`. **Mots de passe selon le rôle Caisse (v29)** : sans rôle Caisse (maintenanciers) → aucun mot de passe à saisir : le compte a un mot de passe aléatoire gardé par le serveur (`comptes_prives/{uid}`), renvoyé par la commande sans connexion `connexionSansMotDePasse` quand la personne touche son nom ; rôle Caisse RAF / TECH / OPS / CAISSE / SUP → **mot de passe commun alphanumérique** (8 caractères, lettres et chiffres), défini par le support ou la DG dans l'écran Comptes (`definirMotDePasseCaisse`, gardé dans `config_privee/caisse`, appliqué à tous ces comptes ; date visible dans `caisse_config/motDePasse`) ; DG → mot de passe personnel (premier lancement, puis « Changer mon mot de passe »). `annuaire.motDePasse` = `null` | `"commun"` | `"personnel"` pilote l'écran de connexion ; un changement de rôle qui change la sorte réapplique le bon mot de passe (`modifierCompte`). **Mots de passe personnels (v44)** : l'administrateur (DG ou support) définit dans Comptes le mot de passe personnel d'un compte (`definirMotDePasseCompte` : `utilisateurs.motDePassePersonnel = true`, `annuaire.motDePasse = "personnel"`, sessions révoquées) ; la personne peut ensuite le changer depuis son menu. Règle `sorteMotDePasse(profil)` : personnel (DG ou mot de passe personnel défini) > commun (rôle Caisse **ou catégorie ADMINISTRATION**, jamais sans mot de passe) > aucun. Tant que l'administrateur n'a pas défini son mot de passe, un membre de l'administratif reste sur le mot de passe commun (pas de blocage) ; un avertissement orange dans Comptes les liste. Limite connue et acceptée : avec le mot de passe commun, un membre de la caisse peut se connecter sous le nom d'un autre membre de la caisse (sauf la DG). `initialiserComptes` (premier lancement) crée la DG puis tout le personnel de la liste validée. Création, rôles, désactivation par `functions/comptes.js` (Admin SDK), réservés à la DG (claim `c == "DG"`) et au support. **Pas de fonctions « callables »** : la politique de l'organisation Google du projet interdit de les ouvrir à `allUsers` (« Failed to set invoker »). L'application dépose une commande `commandes/{id}` (`appeler()` dans `src/session.js`), la fonction déclenchée `traiterCommande` l'exécute et y écrit la réponse ; les règles imposent `par == uid` connecté, sauf `initialiserComptes` et `connexionSansMotDePasse` (lisibles une par une seulement, jamais en liste ; le serveur efface `data` des commandes qui contiennent un mot de passe dès le traitement). Rôles en custom claims : `m` (responsable / saisie / consultation), `c` (DG / RAF / TECH / OPS / CAISSE / SUP), `actif`, `t` (support). Liste validée du personnel : `functions/shared/comptes-initiaux.json` (36 comptes, tableur source `Caisse_LS/COMPTES_APPLICATION_LS_valide.xlsx`).
- **Support technique (David) — accès complet et invisible** : compte créé à la main dans la console Firebase (Authentication → Ajouter un utilisateur, e-mail `identifiant@comptes.lslogistic-transport.com`), uid listé dans `COMPTES_SUPPORT` de `functions/.env` (non versionné ; plusieurs uid séparés par des virgules). Connexion : 5 appuis sur le logo de l'écran de connexion → identifiant + mot de passe ; `activerSupport` pose `t: true`, Maintenance responsable, Caisse DG par défaut, nom « SUPPORT TECHNIQUE ». Jamais écrit dans `annuaire` ni `utilisateurs` (donc absent de toutes les listes, y compris l'écran Comptes) ; non modifiable par la DG. Change lui-même son rôle Caisse (`changerRoleTest`, DG compris). Ses saisies et validations portent le nom « SUPPORT TECHNIQUE ». Pour retirer l'accès : enlever l'uid de `COMPTES_SUPPORT` et redéployer, ou désactiver l'utilisateur dans la console.
- **Collections** : `annuaire/{uid}` (nom, catégorie, e-mail technique ; lisible sans connexion pour l'écran de connexion), `utilisateurs/{uid}` (profil complet), `config/comptes` (marqueur d'initialisation). Écrites uniquement par les fonctions.
- **Deux modes dans App.jsx** : tant que l'annuaire est vide (ou illisible), ancien fonctionnement (nom choisi + code admin `ADMIN_PIN`) avec un lien « Direction : activer la connexion par compte » (`initialiserComptes`, une seule fois). Dès qu'un compte existe, connexion obligatoire : `me` = nom du compte, `isAdmin` = rôle Maintenance « responsable », listes du personnel tirées de l'annuaire (`definirPersonnel`), portail Maintenance / Caisse selon les rôles, menu du compte (changer de module, Comptes pour la DG, changer mon code, déconnexion). Profil mémorisé localement pour le hors-ligne (`ls-session`). La session suit `onIdTokenChanged` (rôles relus au démarrage et à chaque renouvellement du jeton).
- **Règles** : `firestore.rules` = transition (données encore ouvertes + annuaire / utilisateurs). `firestore.rules.comptes` et `storage.rules.comptes` = règles verrouillées à publier à la bascule (compilées avec succès en dry-run) : tout exige un compte actif, validations réservées aux responsables et jamais sur leurs propres saisies, Caisse en lecture seule côté client.
- **Bascule** : 1) activer le fournisseur « E-mail/Mot de passe » dans Firebase Authentication ; 2) publier `firestore.rules` + déployer les fonctions ; 3) mettre l'application en ligne ; 4) la DG active la connexion (son mot de passe ; les comptes du personnel sont créés) ; 5) le support définit le mot de passe commun de la caisse (écran Comptes) et le communique en privé ; 6) publier les règles verrouillées.

## Environnements : production et test

- Deux projets Firebase : `lst-maintenance` (production, alias `default` / `production`) et `lst-maintenance-test` (données fictives, alias `test`) — voir `.firebaserc`.
- Application : `npm run dev` (production) / `npm run dev:test` (test, accessible depuis un téléphone du même réseau) ; `npm run build:test`. Sur Vercel, déploiement de test **sans** `--prod` : `vercel deploy --build-env VITE_ENV=test`. Configuration web et clé Web Push du test dans `CONFIGS.test` / `VAPID.test` (`src/firebase.js`). Un bandeau jaune « ENVIRONNEMENT DE TEST » s'affiche (main.jsx).
- Fonctions et règles : toujours préciser le projet (`--project test` ou `--project production`). `functions/.env.test` (non versionné) vide les destinataires WhatsApp pour le test.
