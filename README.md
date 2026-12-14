# Sullias Bull Club (SBC)

Sullias Bull Club est une application web progressive (PWA) pensée pour Android et publiée sur [GitHub Pages](https://barbutix.github.io/SBC/). Elle met l’accent sur les tournois de fléchettes acier et soft-tip, les calendriers locaux, les annonces publiques de clubs et les sources d’actualités.

## Lancer en local

Ouvrir `site/index.html` dans un navigateur. L’installation PWA et le mode hors ligne nécessitent une origine HTTPS, comme GitHub Pages, ou un serveur local.

## Publication

Le dépôt [Barbutix/SBC](https://github.com/Barbutix/SBC) publie automatiquement le dossier `site` après chaque envoi sur `main`, avec le workflow `.github/workflows/pages.yml`.

Sur Android, ouvrir l’adresse Pages dans Chrome, puis choisir **Installer l’application** ou **Ajouter à l’écran d’accueil**. Le blason du club sert d’icône d’installation.

Les calendriers renvoient vers leurs sources d’origine. Une proposition de tournoi public peut être envoyée depuis l’application et sera vérifiée avant reprise. Les publications de groupes privés ne sont pas collectées. Voir [SOURCES.md](SOURCES.md) pour l’inventaire des sources.

## Localisation commune aux rubriques

Le service natif `site/geolocation.js` est partagé via `window.SBCLocation` : `subscribe`, `snapshot`, `request`, `disable`. Un clic sur « Utiliser ma position » demande la permission du navigateur. Les coordonnées restent en mémoire, les calculs se font sur l’appareil. Au retour, une autorisation déjà accordée et la préférence d’activation permettent de relire la position sans nouvelle demande. Un refus, une révocation ou une désactivation rétablissent Viglain pour les tournois et masquent le carrousel des lieux ; les recherches restent utilisables.

Après autorisation, jusqu’à dix lieux localisés sont classés par distance, avec défilement toutes les cinq secondes, navigation et pause. Les coordonnées des lieux sont approximatives (centres de communes). Le workflow `club-locations.yml` exécute `scripts/geocode_clubs.py` au changement du référentiel local et chaque mois, enregistre le relevé et republie le site. Les communes ambiguës/non reconnues ne sont pas classées par proximité.

Validation : `node --test tests/geolocation.test.mjs` et `python3 -m unittest discover -s tests -p 'test_*.py'`.
