# Back-Office — Front-end JS Vanilla

Application back-office complète construite en **JavaScript vanilla (ES modules)**, sans framework ni dépendance externe.

## Démarrage rapide

```bash
# Depuis la racine du projet
python3 -m http.server 8080
# puis ouvrir http://localhost:8080
```

> Un serveur HTTP est nécessaire car l'app utilise des ES modules (`<script type="module">`).

**Identifiants de démo** : `admin@demo.fr` / `admin123`

## Architecture

```
backoffice/
├── index.html              # Point d'entrée HTML
├── css/
│   └── styles.css          # Design system complet (variables CSS, composants)
└── js/
    ├── main.js             # Bootstrap : routes + garde auth + démarrage
    ├── core/
    │   ├── router.js       # Router hash-based avec paramètres (:id) et gardes
    │   ├── store.js        # State management (subscribe/notify) + session
    │   ├── api.js          # Client fetch avec token JWT et gestion d'erreurs
    │   └── dom.js          # Helpers DOM (h(), escapeHtml, formatters)
    ├── components/
    │   ├── layout.js       # Layout sidebar + topbar
    │   ├── dataTable.js    # Tableau avec recherche, tri, pagination, actions
    │   ├── modal.js        # Modales + confirmDialog (promesse)
    │   ├── form.js         # Générateur de formulaires
    │   └── toast.js        # Notifications temporaires
    ├── services/
    │   └── mockData.js     # API mock (remplace le backend en dev)
    └── views/
        ├── login.js        # Page de connexion
        ├── dashboard.js    # Stats + graphique en barres
        ├── users.js        # CRUD utilisateurs
        ├── products.js     # CRUD produits
        ├── orders.js       # Liste des commandes
        └── settings.js     # Paramètres généraux
```

## Fonctionnalités

| Fonctionnalité | Description |
|---|---|
| **Routing SPA** | Navigation sans rechargement (hash-based), routes avec paramètres, page 404 |
| **Authentification** | Login/logout, token en localStorage, garde de route globale |
| **CRUD complet** | Utilisateurs et Produits : créer, lire, modifier, supprimer (avec modales) |
| **Tableau de données** | Recherche en temps réel, tri par colonne, pagination, actions par ligne |
| **Dashboard** | Cartes de statistiques, graphique en barres (CSS pur) |
| **Notifications** | Toasts animés (success, error, warning, info) |
| **Formulaires** | Génération déclarative, validation HTML5, états de chargement |
| **Design responsive** | Sidebar fixe, adaptation mobile, design tokens CSS |

## Concepts clés

### Router (`core/router.js`)
```js
route('/users/:id', (params) => { /* params.id */ });
beforeEach((path) => isAuthenticated ? true : '/login');
```

### Store (`core/store.js`)
```js
setState({ user: {...} });
subscribe((state) => console.log(state));
```

### Composants réutilisables
```js
// Tableau
const table = createDataTable({ columns, data, actions, pageSize });

// Modale
const modal = openModal({ title, body, actions });

// Formulaire
const form = createForm({ fields, onSubmit });
```

## Passer à une vraie API

Remplacer `mockData.js` par des appels à `core/api.js` :

```js
import { apiGet, apiPost, apiDelete } from '../core/api.js';
const users = await apiGet('/users');
await apiPost('/users', { name: '...' });
```
