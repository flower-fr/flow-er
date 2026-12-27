# Flow-ER — Framework

Instructions pour les sessions travaillant dans le repo `flow-er`.

## Structure du repo

- `vendor/` — modules du framework (bo2, flCore, user, api, auth, etc.). Seuls
  certains sous-dossiers de `vendor/` sont trackés dans ce repo (voir `.gitignore`).
- `module/` — **gitignored**. Chaque sous-dossier est un repo git séparé
  (ex. `module/mesCours`). Ne pas modifier le `.gitignore` pour les tracker ici.
- `core/` — noyau back-end.
- `public/` — fichiers statiques exposés.
- `config/` — configuration (gitignored, voir `etc/settings.json`).

## Conventions

<!-- Ajouter ici les conventions de code du framework : naming, structure
des fichiers, patterns obligatoires, tests, etc. -->

## Skills disponibles

- `flower-bo2` — back-office SPA Vanilla JS (`vendor/bo2/`)
- `flower-core` — back-end core (`vendor/flCore/`, `core/`)
- `flower-data` — modèle de données standard (place, user, profile, tag, audit, document-binary)
- `mescours` — module métier PPIT éducation (`module/mesCours/`)

Charger les skills pertinents via l'outil `skill` ou `/nom-skill` selon le contexte.
