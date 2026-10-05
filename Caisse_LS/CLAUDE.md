# Caisse LS — spécification pour Claude Code

Application mobile (PWA) de **gestion de caisse** (demandes de dépenses avec circuit de validation, paiement, reçu) et de **stock de pneus** (réception par lot, transferts, montage, réforme) pour une entreprise de logistique en Côte d'Ivoire. Montants en FCFA, interface 100 % en français.

## Fichiers de référence (à mettre dans le repo)

- `caisse-ls-original.html` : prototype existant, une seule page HTML (~1370 lignes). **Source de vérité du comportement** : en cas de doute, lire ce fichier. Il tourne comme artifact Claude avec une base temps réel fournie par le runtime ; il faut le porter vers un vrai backend.
- `seed-config.json` : configuration par défaut (rôles, paliers, services, types de dépense, sites, catalogue de pièces, dimensions et marques de pneus, constantes).

## Mission

Reconstruire cette app en projet autonome, déployable et maintenable, **sans changer les règles métier** décrites ci-dessous. Améliorer la structure (modules, types, tests), pas le fonctionnement.

### Stack recommandée (modifiable)

- Front : PWA mobile-first, Vite + TypeScript. React ou vanilla au choix, à décider avant de coder. Thème clair/sombre automatique.
- Back : Supabase (Postgres, Auth, Storage, Realtime) avec RLS.
- Tests : Vitest sur toute la logique métier (circuits, contrôles, permissions, numérotation).
- Contraintes terrain : connexions mobiles lentes, usage sur téléphone d'entrée de gamme, photos lourdes. Penser hors-ligne partiel (brouillon local, reprise d'envoi).

## Rôles et identité

Rôles : `DG` (Directrice Générale), `RAF` (resp. administratif et financier), `TECH` (resp. technique / maintenance), `OPS` (resp. opérations), `CAISSE` (payeur), `SUP` (superviseur / demandeur).

- Une **équipe** (liste de membres `{k, nom, role, uid}`) est configurée dans les Paramètres.
- Un compte utilisateur est lié à un membre (`uid`). Au premier accès, une fenêtre « Qui êtes-vous ? » demande de choisir son nom dans l'équipe ; le choix est mémorisé côté serveur (`identites`) et en local.
- Le propriétaire de l'espace (admin) a **implicitement le rôle DG**.
- `dgPartout` (défaut `true`) : la DG peut valider n'importe quelle étape du circuit.

## Modèle de données

Tables (noms indicatifs, schéma Postgres à concevoir) :

- `settings` : une ligne de config (voir `seed-config.json` : `fraisPct`, `dgPartout`, `seuils`, `services`, `types`, `sites`, `modes`, `equipe`, `modeles`, `catalogue`, `depot`, `pneuDims`, `pneuMarques`).
- `demandes` : `num` (ex. `LS-2610-014`), `type`, `typeNom`, `poste`, `service`, `site`, `date`, `mois` (`YYYY-MM`, dérivé de `date`), `objet`, `camion`, `lignes[]`, `montant`, `frais`, `total`, `mode`, `benef`, `wave`, `executant`, `executantNom`, `demandeur {uid, membre, nom}`, `obs`, `modele`, `fournisseur`, `cause`, `devis`, `palier`, `circuit[]` (`{label, roles[], fait: {at, by, note} | null}`), `etape` (index courant), `statut` (`attente | valide | refuse | annule`), `refus {at, by, motif}`, `paiement {at, by, mode, ref, photo}`, `recu {at, by, photo, note}`, `annulation {at, by, motif}`, `photos[]`, `histo[]` (`{at, by, action, note}`), `createdAt`, `updatedAt`.
- `lignes[]` : ligne simple `{lib, mt}` ou ligne pièce `{lib, mt, piece: {fam, nom, pos, spec, ref, qual, qte, pu}}`.
- `compteurs` : un compteur par mois pour les demandes et un pour les lots de pneus. Incrément **atomique** (séquence ou fonction SQL). Ne jamais lire puis écrire côté client.
- `photos` : fichiers dans Storage ; la demande garde une référence `{id, label, at}`.
- `pneus` : un enregistrement par pneu, clé unique = numéro de série normalisé. Champs : `serial`, `marque`, `dim`, `qual`, `pu`, `statut` (`stock | site | monte | reforme`), `lieu`, `camion`, `pos`, `lot`, `fournisseur`, `fact`, `dateAchat`, `histo[]`, `createdAt`, `updatedAt`.
- `lots_pneus` : `num` (ex. `PN-2610-003`), `date`, `fournisseur`, `fact`, `marque`, `dim`, `qual`, `pu`, `qte`, `total`, `dem` (n° de demande liée), `note`, `photos[]`, `by`, `createdAt`.
- `identites` : lien compte utilisateur vers membre d'équipe.

Toute action métier ajoute une entrée d'historique `{at, by: {uid, membre, nom}, action, note}`. L'historique est append-only.

## Règles métier — demandes de dépenses

### Calcul du total

- `montant` = somme des `mt` des lignes (pour une ligne pièce : `round(qte × pu)`).
- `frais` : si le mode de paiement correspond à `/mobile|wave|orange|mtn|moov/i`, `frais = round(montant × fraisPct / 100)` (1 % par défaut), sinon 0.
- `total = montant + frais`.
- Format d'affichage : séparateur de milliers français, suffixe ` F` (ex. `150 000 F`).

### Circuit de validation

1. Si le **service** a `prealable: true` (Maintenance dans la config par défaut), première étape : « Accord {rôle du service} ({service}) » avec le rôle du service (`TECH`).
2. Puis le **palier** selon le total : premier palier dont `max` est `null` ou ≥ total.
   - Config par défaut : P1 ≤ 50 000 F, mode `un` ; P2 ≤ 300 000 F, mode `tous` ; P3 au-delà, mode `tous`, **photo obligatoire**.
   - Mode `un` : une seule étape « Validation financière » que l'un des rôles listés peut valider.
   - Mode `tous` : une étape par rôle, dans l'ordre (« Validation RAF », puis « Validation DG »).
3. Le circuit est **figé dans la demande à la création** (ou à la ré-soumission après refus).

### Statuts et transitions

- Création : `attente`, étape 0.
- Valider l'étape courante : on renseigne `fait`, on passe à l'étape suivante ; à la dernière étape, statut `valide`.
- Refuser : motif obligatoire (4 caractères min), statut `refuse`.
- Payer : uniquement si `valide` et non payée. Saisir mode, référence de transaction, photo de la preuve (facultative).
- Joindre le reçu : uniquement si `valide`, payée et sans reçu. Photo obligatoire, note facultative.
- Modifier : renvoie la demande en `attente` à l'étape 0, circuit recalculé, `paiement` et `recu` remis à `null`, historique « Modifiée et renvoyée en validation ». Les nouvelles photos s'ajoutent aux anciennes.
- Annuler : motif facultatif, statut `annule`.

### Permissions (à implémenter côté serveur ET côté UI)

- **Valider** : l'étape courante existe, et l'utilisateur a l'un des rôles de l'étape (ou est DG avec `dgPartout`).
- **Refuser** : demande en attente, et l'utilisateur peut valider, ou est DG ou RAF.
- **Payer** : demande validée non payée, rôle `CAISSE`, `RAF` ou `DG`.
- **Joindre le reçu** : demande validée et payée, sans reçu, rôle `CAISSE`, `RAF` ou `DG`, ou demandeur de la demande.
- **Modifier** : (`attente`, étape 0, demandeur ou DG) ou (`refuse`, demandeur ou DG).
- **Annuler** : (`attente`, demandeur ou DG ou RAF) ou (`valide` non payée, DG).
- Aucun droit d'écriture : l'utilisateur ne voit que des boutons absents, pas désactivés.

### Contrôles à la saisie

Chaque contrôle est `ok`, `warn` (non bloquant) ou `ko` (bloque l'envoi). Affichage en liste de vérification en direct sous le formulaire.

Bloquants :
- site renseigné ; objet ≥ 8 caractères ; au moins une ligne avec montant > 0 ; chaque montant a un libellé ;
- bénéficiaire ≥ 3 caractères ; exécutant du paiement désigné ; demandeur ≥ 3 caractères ; date présente ;
- paiement mobile money : numéro de **10 chiffres** (ou 13 chiffres commençant par `225`) ;
- photo requise si le palier l'exige (`photo: true`) ou si le type de dépense l'exige (`carburant`, `pieces`, `loyer` dans la config) ;
- type pièces / pneu : camion ou engin, modèle de véhicule, fournisseur, cause du remplacement ; pour chaque pièce : famille, pièce exacte, quantité > 0, prix unitaire > 0, plus selon la famille (voir `famHint` dans l'original) : précision obligatoire, position obligatoire, référence ou photo de l'ancienne pièce.

Avertissements :
- date dans le futur ; aucune photo jointe ; immatriculation recommandée pour les types « camion » ; ration > 10 000 F sur une ligne (barème 5 000 / 2 500 / 1 000 F) ;
- pièce d'occasion ; même pièce déjà demandée pour le même camion (cite le n° et la date) ; prix unitaire > +25 % par rapport à une demande précédente de la même pièce ; un seul devis hors palier 1 ; photo de l'ancienne pièce recommandée ;
- **doublon possible** : même bénéficiaire, même total, date à ±3 jours d'une demande non annulée et non refusée.

### Numérotation

`LS-{YYMM}-{NNN}` : compteur par mois, 3 chiffres, atomique (ex. `LS-2610-014`). Le mois est celui de la **date de la dépense**. En cas d'échec du compteur, repli sur un suffixe aléatoire (à éviter avec une séquence SQL).

### Photos

- Compression côté client avant envoi : côté max 1400 px, JPEG qualité 0.78.
- Envoi en Storage ; progression affichée (« Envoi de la photo 2/3… »).
- Visionneuse plein écran au toucher.
- Libellés de photo : `Justificatif`, `Ancienne pièce / référence`, `Preuve de paiement`, `Reçu`, `Facture / BL`.

## Règles métier — stock de pneus

### Statuts

`stock` (au dépôt, `depot` = « Stock Abidjan »), `site` (envoyé vers un site), `monte` (monté sur un camion à une position), `reforme`.

### Réception d'un lot

Formulaire : date, fournisseur, n° facture / BL, marque, dimension, état (qualité), prix unitaire, quantité, demande liée (facultatif), note, photos de facture, liste des numéros de série (un par ligne, ou séparés par `;` `,` tabulation).

- **Générateur de séries** : préfixe + début + fin + nombre de chiffres ; 500 numéros maximum à la fois.
- Série normalisée : majuscules, espaces simplifiés. Clé technique : caractères hors `A-Z0-9_.~:@+-` remplacés par `-`, 190 caractères max.
- Contrôles bloquants : date, fournisseur (≥ 2 car.), facture (≥ 2 car.), marque, dimension, prix unitaire > 0, quantité > 0, **nombre de séries = quantité**, aucune série en double dans la liste, aucune série déjà en stock, longueur de série ≥ 4. Avertissements : photo de facture absente, date future, demande liée introuvable / non validée / montant différent de `pu × qte`.
- Numéro de lot : `PN-{YYMM}-{NNN}`.
- Enregistrement **reprenable** : écriture des pneus en parallèle (4 en même temps, 3 essais chacun), mémorisation des séries déjà écrites ; en cas d'échec partiel, un nouvel appui n'envoie que les manquants. Le lot est finalisé seulement quand tous les pneus sont écrits. En SQL, une transaction unique rend ceci inutile, mais l'UX de progression reste utile.

### Mouvements

- **Transfert vers un site** (un ou plusieurs pneus, statut `stock` ou `site`) : site destination obligatoire, « remis à » (≥ 3 car.) obligatoire, camion de transport facultatif.
- **Montage** (statut `stock` ou `site`) : camion (≥ 3 car.) et position obligatoires, kilométrage facultatif. **Refuser** si la position est déjà occupée sur ce camion par un autre pneu monté.
- **Retour au dépôt** (depuis `site` ou `monte`) : motif facultatif.
- **Réforme** (tout statut sauf `reforme`) : motif obligatoire (Usé, Éclaté / déchiré, Coupure flanc, Perdu / volé, Autre).
- Chaque mouvement alimente l'historique du pneu.

### Écran Pneus

Filtres par statut, par site, par recherche texte, par modèle (marque + dimension) ; pagination par 150 ; mode sélection multiple (tout sélectionner / rien) pour transférer en lot ; fiche détail par pneu avec historique ; export CSV du stock.

## Écrans (navigation basse à 4 onglets)

1. **Demandes** : sélecteur de mois (précédent / suivant), trois tuiles de totaux cliquables (En attente, Validées, Refusées) avec nombre et montant, filtres (statut, site, recherche), liste de cartes, export CSV du mois. Les demandes en attente de tous les mois sont toujours visibles.
2. **Pneus** : voir ci-dessus, avec accès à la réception.
3. **Nouvelle** (bouton principal mis en avant) : formulaire plein écran. Choix du type par pastilles ; le service se remplit selon le type. Brouillon sauvegardé en local à chaque modification (`caisse-draft`), supprimé après envoi. Liste de contrôles en direct, bouton d'envoi désactivé tant qu'un contrôle est `ko`. Prévisualisation du circuit qui sera appliqué.
4. **Paramètres** : édition de toute la config (frais, paliers, services, types, sites, modes, équipe, catalogue, modèles, dimensions, marques) ; réservé à l'admin / DG.

**Détail d'une demande** : bandeau de statut coloré, boutons d'action selon les permissions, circuit en étapes (fait / en cours / refusé), tableau des lignes avec frais et total, informations clés, photos, historique.

### Direction visuelle

Couleurs : primaire `#1F3864` (bleu nuit), accent `#BF8F00` (or) ; statuts : attente orange, validé vert, refusé rouge, annulé gris. Police Manrope. Cartes arrondies (14 px), ombres légères. Variantes sombres définies dans l'original (variables CSS en tête du `<style>`). Barre haute fixe avec nom de l'utilisateur, barre basse fixe. Zones tactiles ≥ 38 px. Toasts pour les confirmations.

## Exports CSV

- Séparateur `;`, BOM UTF-8 en tête, guillemets doublés, fins de ligne CRLF.
- **Mois** (`caisse_LS_{YYYY-MM}.csv`) : N°, Date, Statut, Nature, Service, Site, Poste, Libellé / Motif, Camion, Bénéficiaire, N° Wave, Montant, Frais, Total, Mode paiement, Référence paiement, Justificatif (Oui/Non), Payeur, Validé par (noms séparés par « + »), Palier, Demandeur, Date paiement, Fournisseur, Modèle véhicule, Cause, Observations (+ motif de refus).
- **Stock pneus** (`stock_pneus_{date}.csv`) : N° de série, Marque, Dimension, État, Prix unitaire, Statut, Lieu / camion, Position, Lot, Fournisseur, Facture / BL, Date d'achat.

## Écarts à traiter lors du portage

- Le prototype fait toute l'autorisation **côté navigateur**. Dans la version réelle, chaque règle de permission et de transition doit être **imposée par le serveur** (RLS + fonctions Postgres), sinon n'importe quel utilisateur peut falsifier une validation.
- Remplacer l'objet `window.claude` (db, user, assets, downloads) par Supabase : abonnement temps réel sur `demandes` (mois courant + toutes les « en attente »), `pneus`, `settings`.
- Remplacer les verrous de compteur par des séquences ou fonctions SQL atomiques.
- Les photos du prototype ont un repli en base (≤ 190 Ko) : inutile avec Storage.
- Ajouter ce qui manque : sauvegarde / export complet, journal d'audit non modifiable, pagination des demandes d'un mois chargé, gestion de la perte de réseau.

## Plan de travail suggéré

1. Lire `caisse-ls-original.html` en entier, puis proposer une architecture et le schéma SQL. **S'arrêter pour validation** avant de coder.
2. Mettre en place le projet, le schéma, le seed (`seed-config.json`) et l'authentification avec le lien compte → membre d'équipe.
3. Implémenter et tester la logique pure : circuits, totaux et frais, contrôles de saisie, permissions, numérotation.
4. Écrans Demandes, Nouvelle, Détail avec actions et historique.
5. Photos : compression, envoi, visionneuse.
6. Module Pneus : réception, transferts, montage, retour, réforme, export.
7. Paramètres, exports CSV, thème sombre, PWA (installation, cache).
8. Durcissement : RLS, tests de bout en bout du circuit complet (création, validation, paiement, reçu), revue de sécurité.

## Conventions

- Code, noms de variables et commits en anglais ; **textes d'interface en français**, centralisés pour pouvoir les modifier.
- Ne jamais coder en dur les paliers, rôles, sites, types ou listes : tout vient de la config.
- Argent en entiers (FCFA, pas de décimales).
- Chaque règle métier listée plus haut doit avoir au moins un test.
