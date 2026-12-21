# FL-UI — guide d'intégration

Feuille de style et JS originaux, variante Material, classes compatibles Bootstrap, modes clair/sombre.

## Fichiers (ce zip = la référence)

| Fichier | Rôle |
|---|---|
| `css/fl-ui.css` | Feuille de style complète (light + dark) |
| `js/fl-ui.js` | Ripple, modales, datepicker, timepicker, multi-sélecteur, autocomplete, bascule de mode |
| `fl-ui-demo.html` | Page de démo des composants |
| `README-fl-ui.md` | Ce guide |

Ouvrez simplement `fl-ui-demo.html` dans un navigateur pour voir la démo.

## 1. Installation

```html
<html lang="fr" data-mode="light">
<head>
  <link rel="stylesheet" href="css/fl-ui.css?v=110">
</head>
<body>
  ...
  <script src="js/fl-ui.js?v=111"></script>
</body>
</html>
```

Le mode sombre s'active avec `<html data-mode="dark">`. Pour une bascule
utilisateur, appelez `flToggleMode()` (par exemple sur l'élément
`#flToggleTheme` de votre menu) et pensez à persister le choix (cookie ou
`localStorage`).

## 2. Police : Public Sans (domaine public)

Google Fonts livre une police variable (un fichier = toutes les graisses
100-900). Placez vos deux fichiers TTF dans `fonts/` (à côté du dossier `css/`) puis, si vous le voulez,
convertissez-les en WOFF2 (2 à 3 fois plus léger) :

- en ligne : fonts.google.com propose le téléchargement ; conversion avec
  [fonttools] : `fonttools ttLib.woff2 compress PublicSans-VariableFont_wght.ttf`
- après conversion, remplacez dans `fl-ui.css` :
  - le nom de fichier (`.woff2`) ;
  - `format("truetype-variations")` par `format("woff2-variations")`.

## 3. Personnalisation

Toutes les couleurs et géométries passent par des variables CSS dans `:root`
(primaire, succès, danger, warning, info, radius, vitesse d'animation…) et par
les jetons de surface (`--bg`, `--surface`, `--text`, `--border`, ombres) dans
les blocs `[data-mode]`. Modifiez ces valeurs, rien d'autre.

## 4. API JavaScript

```js
// Modale — HTML :
// <div class="modal-backdrop" id="editModal"><div class="modal">…</div></div>
flOpenModal('#editModal');
// ou <button data-fl-open="#editModal">
// fermeture : .btn-close / [data-close] / Échap / clic sur le fond
// (effet d'étirement automatique)

// Bascule clair/sombre
flToggleMode(); // -> 'light' | 'dark'

// Multi-sélecteur dropdown
flMultiSelect(document.getElementById('jours'), {
  items: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'],
  selected: ['Lundi'],
  placeholder: 'Choisir des jours...'
}).value; // -> ['Lundi']

// Timepicker — step en minutes (15, 30, 60…)
flTimepicker(document.getElementById('heure'), { value: '09:00', step: 30 }).value;

// Datepicker — localisable
flDatepicker(document.getElementById('date'), {
  value: '02/11/2026',
  locale: { months: ['janvier', …], days: ['Lu', 'Ma', …] }
}).value; // 'JJ/MM/AAAA'
```

## 5. Composants couverts

Navbar, boutons (6 couleurs + outline + btn-group, majuscules, coins .15rem),
champs form-outline à label flottant, selects natifs, multi-sélecteur dropdown,
datepicker, timepicker, tableaux à en-tête collant (hover, ligne active),
cards, badges, modales. Le ripple s'applique automatiquement à tout `.btn`.

[fonttools]: https://fonttools.readthedocs.io/en/latest/woff2.html
