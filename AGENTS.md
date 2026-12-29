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

### Config `bo/add/:entity` — contrat du panel add/search (bo2)

Moteur : `vendor/bo2/client/public/js/core/engine.js` (`renderAddPanel`,
`addSearchFieldDefs`, `persistForm`, `persistMassAdd`).

**Pilotage des champs** : la section `layout` de la config pilote chaque champ
(attributs `multiple`, `required`, `type`…), avec `properties` en défaut pour la
compatibilité ascendante. Ex. `layout.module_id: { multiple: true }` rend un
multi-select sans toucher au `properties.js` partagé.

**Transmission à l'Ajouter** (`POST core/v1/:entity`) :

- **Tout attribut saisi non vide dans le panel est transmis automatiquement**,
  y compris hors `posts.add.body`.
- `posts.add.body` ne sert qu'aux **valeurs statiques** (ex. `status: "new"`),
  et seulement en **mass-add**. Les mappings naturels `key: "form"` (même nom de
  champ) sont **redondants** : ne pas les déclarer.
- **Single-add** (config sans `iterators`) : `posts.add.body` est **ignoré**
  (même les statiques ne sont pas appliquées) — tout le panel est posté tel quel.
- **Mass-add** (config avec `iterators`) : une ligne par combinaison du scope ;
  les valeurs d'itérateurs viennent des entrées de scope, pas du formulaire.
- Les **propriétés de liaison** (`linkEntity`, ex. `group_id`, `room_id`) ne sont
  jamais dans la ligne principale : elles sont insérées dans les tables de
  liaison après le POST principal.
- Les **valeurs vides** (`""` ou tableau vide) ne sont pas transmises en mass-add.
- Côté serveur (`vendor/flCore/server/model/dataToStore.js`), les clés hors
  modèle sont **ignorées silencieusement** ; le filtre ACL s'applique aussi.
- **Exception — PUT sync** (édition, `PUT core/v1/:id`) : `body.row:
  { dbCol: champ }` est *fully constructif* (seules les colonnes mappées sont
  envoyées) — c'est là que les mappings de renommage sont nécessaires.

## Skills disponibles

- `flower-bo2` — back-office SPA Vanilla JS (`vendor/bo2/`)
- `flower-core` — back-end core (`vendor/flCore/`, `core/`)
- `flower-data` — modèle de données standard (place, user, profile, tag, audit, document-binary)
- `mescours` — module métier PPIT éducation (`module/mesCours/`)

Charger les skills pertinents via l'outil `skill` ou `/nom-skill` selon le contexte.
