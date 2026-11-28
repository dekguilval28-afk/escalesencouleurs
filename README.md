# Escales en couleurs — projet du site

Carnet de voyage en ligne (HTML, CSS, JavaScript) avec backend Supabase.

## Arborescence

```
escales-projet/
├── index.html        Page unique (structure HTML de tout le site)
├── css/
│   └── style.css     Tout le design (couleurs, polices, mise en page, responsive)
├── js/
│   ├── route.js      Détecte l'adresse (/voyage/…, /voyageur/…, /admin-stats) au chargement
│   └── app.js        Toute la logique : comptes, étapes, photos, partage, liste des pays visiteur
└── README.md         Ce fichier
```

Ordre de chargement (défini dans index.html) :
1. `js/route.js` : chargé en premier, dans le `<head>`, pour appliquer le bon mode d'affichage.
2. Bibliothèque `@supabase/supabase-js` (CDN jsDelivr), dans le `<head>`.
3. `/audience.js` : script de mesure d'audience (voir « Éléments manquants »).
4. `css/style.css` : dans le `<head>`.
5. `js/app.js` : en fin de `<body>`, quand toute la page existe.

Tous les chemins sont absolus (`/css/…`, `/js/…`) : indispensable, car les adresses comme `/voyage/TOKEN` ne fonctionneraient pas avec des chemins relatifs.

## Éléments manquants (non fournis dans ce projet)

Ces éléments existent côté serveur ou dans le tableau de bord Supabase. Ils ne sont pas dans le code du site, et je n'y ai pas accès.

### 1. Fichier `/audience.js`
Référencé dans `index.html`, mais absent. Sans lui, la page affiche une erreur 404 dans la console, sans bloquer le site. Il sert à la mesure d'audience. Le tableau de bord (`/admin-stats`) utilise la fonction `get_audience_events`.

### 2. Base de données Supabase (schéma SQL)
Tables utilisées par le code :
- `profiles` (profils, pseudos)
- `trips` (étapes : pays, ville, dates, récit, photos, likes, indicateur `findable`)
- `shares` (lien de partage : `user_id`, `token`, `enabled`)
- `share_requests` (demandes de partage entre membres)
- `messages` (messagerie privée)

Fonctions SQL (RPC) appelées :
- `get_shared_notebook(p_token)` : renvoie le carnet partagé par lien (ne renvoie que les étapes publiques)
- `find_traveler(p_pseudo)` : recherche un carnet par pseudo
- `pseudo_available(...)` : vérifie qu'un pseudo est libre
- `get_admin_stats()` et `get_audience_events(...)` : statistiques administrateur

Ces tables, colonnes, fonctions et règles de sécurité (RLS) doivent être recréées dans votre projet Supabase. Je ne peux pas les fournir sans accès à votre base. Pour les recréer, il faut exporter le schéma actuel (Supabase > SQL Editor, ou `supabase db dump`).

### 3. Fonctions serveur (Supabase Edge Functions)
- `list-members` : liste des membres (administrateur)
- `remove-member` : suppression d'un membre (administrateur)
- `delete-account` : suppression du compte
- `notify-contact` : envoi de notifications par e-mail

### 4. Stockage Supabase
- Bucket `trip-photos` (public en lecture) pour les photos.

### 5. Configuration de l'hébergement (réécriture des adresses)
Le site est une application d'une seule page. Le serveur doit renvoyer `index.html` pour ces adresses :
- `/voyage/…` (carnet partagé par lien)
- `/voyageur/…` (carnet d'un voyageur par pseudo)
- `/admin-stats` (statistiques, réservées à l'administrateur)

### 6. Pages légales (liens présents, pages absentes)
Le pied de page renvoie vers `/mentions-legales`, `/confidentialite`, `/conditions` et `/cookies`. Ces pages n'existent pas dans le projet. Il faut les créer (ou les fournir dans un fichier séparé).

### 7. Clés et adresse du site
- `SUPABASE_URL` et `SUPABASE_ANON_KEY` sont dans `js/app.js` (clé publique, sans danger dans le navigateur).
- Si le site est hébergé ailleurs que sur `escalesencouleurs.com`, l'adresse utilisée pour les liens partagés est `https://voyages.escalesencouleurs.com` (variable `SITE_URL` dans `js/app.js`).

## Mise en ligne

1. Copiez le dossier sur votre hébergeur (ou un hébergement statique : Netlify, Vercel, etc.).
2. Configurez la réécriture des adresses (point 5) : toutes les routes ci-dessus renvoient `index.html`.
3. Créez le schéma Supabase et les fonctions (points 2 à 4).
4. Ajoutez les pages légales (point 6) et `audience.js` (point 1).

## Vérifications effectuées

Test réalisé dans un navigateur Chromium sans accès à Internet :
- la page se charge, les fichiers CSS et JavaScript sont bien liés ;
- aucune erreur JavaScript à l'exécution ;
- vue visiteur (Supabase simulé avec des données de test) : liste déroulante « Choisir un ou plusieurs pays » (sélection, pastilles, recherche, filtrage, réinitialisation) ;
- le bouton « Copier le lien » a été retiré de la vue visiteur ;
- affichage identique à la version d'origine (même sections visibles, même mise en page).

Non vérifié (nécessite votre base Supabase et Internet) : inscription, connexion, ajout et modification d'étapes, envoi de photos, likes, messagerie, demandes de partage, statistiques administrateur, suppression de compte.
