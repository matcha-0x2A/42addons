# 42addons - Userscripts Tampermonkey pour `intra.42.tech`

Collection de userscripts Tampermonkey pour `https://intra.42.tech` :

- **`tardis-occupancy.user.js`** : occupation des clusters en temps réel via Tardis (compteurs par cluster, grille par rangée `c{cluster}r{rang}s{siege}`, couleurs libre / occupé, et recherche d'un étudiant).
  - Installation en 1 clic : [`tardis-occupancy.user.js`](https://raw.githubusercontent.com/matcha-0x2A/42addons/main/tardis-occupancy.user.js)
- **`subject-dl.user.js`** : boutons **Voir le sujet (PDF)** et **Télécharger le PDF** directement sur les pages projet de `intra.42.tech` (même verrouillé), via `/adventure/projects/{id}/versions/{v}/subject/{lang}` avec sélecteur `EN` / `FR`.
  - Installation en 1 clic : [`subject-dl.user.js`](https://raw.githubusercontent.com/matcha-0x2A/42addons/main/subject-dl.user.js)

## Prérequis (Chrome / Chromium)

Sur les versions récentes de Chrome, l'exécution des userscripts doit être autorisée explicitement :

1. Installer l'extension **Tampermonkey** depuis le Chrome Web Store.
2. Ouvrir `chrome://extensions/`.
3. Cliquer sur **Détails** sur la carte **Tampermonkey**.
4. Activer **Autoriser les scripts utilisateur** (*Allow User Scripts*) - ou activer le **Mode développeur** en haut à droite de `chrome://extensions/`.

## Installation manuelle (copier-coller)

1. Cliquer sur l'icône **Tampermonkey** -> **Créer un nouveau script** (`+`).
2. Remplacer tout le contenu par celui de `tardis-occupancy.user.js`.
3. Sauvegarder (`Ctrl+S`).
4. Ouvrir ou recharger `https://intra.42.tech` (`F5`).

## Installation distante en 1 clic (GitHub / GitLab)

C'est la méthode la plus simple pour partager le script avec d'autres étudiants sans copier-coller.

### 1. Côté publication (une seule fois)
1. Créer un dépôt public (ex. sur GitHub : `https://github.com/matcha-0x2A/42addons`).
2. Y pousser `tardis-occupancy.user.js` et `README.md` :
   ```bash
   cd /goinfre/mchambon/42addons
   git init
   git add tardis-occupancy.user.js README.md
   git commit -m "feat: tardis cluster occupancy userscript"
   git branch -M main
   git remote add origin https://github.com/matcha-0x2A/42addons.git
   git push -u origin main
   ```
3. Récupérer l'URL **Raw** du script :
   `https://raw.githubusercontent.com/matcha-0x2A/42addons/main/tardis-occupancy.user.js`
   *(Sur GitLab : `https://gitlab.com/matcha-0x2A/42addons/-/raw/main/tardis-occupancy.user.js`.)*
4. Ajouter `@downloadURL` et `@updateURL` dans l'en-tête `==UserScript==` de `tardis-occupancy.user.js` avec cette URL Raw, puis incrémenter `@version` à chaque mise à jour.

### 2. Côté étudiant (installation en 1 clic)
1. Avoir **Tampermonkey** installé et activé (cf. section Prérequis ci-dessus).
2. Cliquer simplement sur le lien Raw :
   `https://raw.githubusercontent.com/matcha-0x2A/42addons/main/tardis-occupancy.user.js`
3. Tampermonkey intercepte le `.user.js` et ouvre automatiquement son écran d'installation -> cliquer sur **Installer**.
4. Ouvrir ou recharger `https://intra.42.tech` (`F5`).

Les mises à jour futures seront ensuite téléchargées automatiquement par Tampermonkey.

## Installation locale en 1 clic (sans dépôt)

Si tu ne veux pas passer par GitHub/GitLab :

```bash
python3 -m http.server 8765
```

Puis ouvrir `http://localhost:8765/tardis-occupancy.user.js` dans Chrome : Tampermonkey ouvre directement la page d'installation (un seul clic sur **Installer**).

## Mises à jour automatiques

Pour que Tampermonkey mette à jour le script tout seul après chaque `git push`, il suffit d'ajouter ces deux lignes dans l'en-tête `==UserScript==` de `tardis-occupancy.user.js` (en remplaçant l'URL par ton dépôt) et d'incrémenter `@version` à chaque modification :

```js
// @downloadURL  https://raw.githubusercontent.com/matcha-0x2A/42addons/main/tardis-occupancy.user.js
// @updateURL    https://raw.githubusercontent.com/matcha-0x2A/42addons/main/tardis-occupancy.user.js
```

## Utilisation

- Un bouton flottant apparaît en bas à droite de `intra.42.tech` (`Postes : X/Y libres (Z%)`).
- Cliquer dessus ouvre le panneau :
  - **Cartes par cluster** (`C1`, `C2`, ...) : places libres, occupées et taux de remplissage.
  - **Clic sur un cluster** : affiche la grille par rangée (`r1`..`r20`, `s1`..`s5`) avec les couleurs temps réel (**vert** = libre, **rouge** = occupé avec login au survol, **orange** = résultat de recherche).
  - **Bouton `[]`** : agrandit ou réduit le panneau.
  - **Champ `Chercher un login...`** : localise un étudiant et surligne son poste.
  - **Champ campus** : `marseille` par défaut, modifiable et sauvegardé dans `localStorage`.
