# Veille maisons Vannes

Tableau de bord privé des maisons à vendre à Vannes (Leboncoin), comparées aux ventes réelles (DVF).

- **Top annonces** : les maisons les plus en dessous du prix de référence de leur quartier, avec photo.
- **Dernières annonces** : les 12 publications les plus récentes, avec leurs photos.
- **Ventes autour d'une adresse** : les maisons vendues dans un rayon de 1 km (Vannes et communes voisines), sur 12, 24 ou 36 mois.
- **Toutes les annonces** : liste filtrable (verdict, état du bien, zone).

Le site peut être protégé par un identifiant et un mot de passe : il suffit de définir la variable `SITE_PASSWORD` dans Vercel. Sans elle, il est ouvert à tous.

## Comment ça marche

```
Chrome (ton Mac)  ──  collecteur  ──►  /api/ingest  ──►  stockage Blob (Vercel)  ──►  tableau de bord
  Leboncoin            chaque matin      analyse des annonces                          ton navigateur
```

- Leboncoin bloque les accès depuis un serveur : la collecte se fait dans ton Chrome, par la tâche planifiée de Claude
  (fichier `collector/collecteur.js`). Elle envoie les annonces au site, qui les analyse (`lib/analyse.ts`).
- Les photos restent hébergées chez Leboncoin : le site les affiche sans les copier.
- Les ventes DVF sont téléchargées depuis data.gouv.fr à chaque déploiement (`scripts/fetch-dvf.mjs`).

## Mise en ligne (une seule fois, environ 15 minutes)

1. **GitHub** : crée un compte sur github.com si besoin, puis un dépôt **privé** nommé `veille-maisons-vannes`.
   Sur la page du dépôt, clique sur *uploading an existing file* et glisse tout le contenu de ce dossier.
2. **Vercel** : crée un compte gratuit sur vercel.com avec ton compte GitHub, puis *Add New → Project* et importe le dépôt.
3. Avant de cliquer sur *Deploy*, ouvre *Environment Variables* et ajoute :
   - `SITE_USER` : l'identifiant de connexion (par exemple `vannes`)
   - `SITE_PASSWORD` : ton mot de passe
   - `INGEST_TOKEN` : une longue chaîne aléatoire (30 caractères ou plus), qui sert de clé à la veille du matin
4. Clique sur *Deploy*.
5. Dans le projet Vercel : onglet *Storage → Create → Blob*, choisis l'accès **Private**, puis *Connect* au projet.
   Vercel ajoute seul les variables du stockage (`BLOB_STORE_ID`, ou `BLOB_READ_WRITE_TOKEN` selon les comptes). Relance ensuite un déploiement (*Deployments → Redeploy*).
   (Si tu as créé un stockage *Public*, ajoute la variable `BLOB_ACCESS=public`.)
6. Envoie à Claude l'adresse du site (`https://….vercel.app`) et la valeur de `INGEST_TOKEN` : la tâche planifiée du matin
   sera branchée sur le site. La première collecte lit toutes les annonces (environ 5 minutes), les suivantes seulement
   les nouvelles ou les modifiées.

## Entretien

- **Ventes DVF** : elles sont publiées deux fois par an (avril et octobre environ). Un *Redeploy* dans Vercel les met à jour.
- **Prix de référence par section** : `lib/references.json` (médianes DVF 2021–2026 des maisons de 90 à 130 m²).
- **Coût des travaux** : `WORKS_PER_M2` dans `lib/analyse.ts` (1 500 €/m²). Seuil « bonne affaire » : `DEAL_THRESHOLD` (−15 %).

## En local (facultatif)

```
npm install
SITE_PASSWORD=test INGEST_TOKEN=test npm run dev
```

Sans stockage Blob connecté, les annonces sont gardées dans `data/store.local.json`.
