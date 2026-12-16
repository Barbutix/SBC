# Sullias Bull Club — Sources de veille

Inventaire initial du 9 novembre 2026 pour les fléchettes acier et soft-tip, en France et à l’international. Documentation des modules automatiques et du suivi des matchs mise à jour le 29 novembre 2026.

## Matchs en direct et statistiques

| Source / service | Usage dans SBC |
| --- | --- |
| [Darts Explorer](https://dartsexplorer.com/en/) | Rencontres d’aujourd’hui et de demain, horaires, scores en sets ou en legs, statistiques et liens vers les pages de match |
| Relais technique SBC sur Cloudflare | Transmission et cache des données Darts Explorer pour leur affichage dans le navigateur ; Darts Explorer reste la source des scores et statistiques |

Les données utilisées, lorsqu’elles sont fournies, comprennent la moyenne à 3 fléchettes, les 180, le pourcentage de doubles réussis, le meilleur finish, les scores de 140+ et 100+, les finishes de 100+, les points restants dans le leg et le joueur au lancer. Les horaires utilisent le fuseau `Europe/Paris`, avec prise en compte des changements d’heure. Chaque rencontre conserve son lien vers Darts Explorer.

Le module demande un relevé toutes les 15 secondes lorsqu’il est visible. Les appels périodiques s’interrompent quand l’onglet est masqué ou le module hors écran, puis reprennent au retour. Les relevés ne constituent pas un historique fléchette par fléchette.

Le relais utilise les réponses JSON de l’interface interne du site Darts Explorer : `/api/day/{date}`, `/api/live` et `/api/match/{id}`. Cette interface n’est pas une API officielle documentée. La réponse globale est mise en cache 5 secondes ; le complément statistique est demandé uniquement pour les six premiers matchs actifs, avec un cache partagé de 15 secondes et un délai maximal de 3 secondes par complément. Les rencontres terminées ou à venir ne déclenchent pas cette collecte détaillée.

Les données de démonstration sont refusées. Un champ absent ne devient pas un zéro. Une statistique mise en cache ne remplace jamais le score courant par un ancien score. L’indisponibilité des seuls détails conserve les scores disponibles ; une panne du relevé principal est signalée avec l’heure du dernier relevé reçu. La disponibilité et le contenu des données dépendent de Darts Explorer.

Les fiches joueurs utilisent aussi `/api/player/{id}`. Le collecteur `scripts/refresh_player_profiles.py` vérifie l’identité et le marqueur `mock: false`, puis reproduit les agrégats du profil public : jusqu’aux 10 derniers matchs renseignés pour moyennes, scores et finishes, jusqu’à 30 matchs terminés pour les résultats, uniquement les rencontres au format legs pour les legs gagnés/perdus. Les valeurs absentes sont ignorées et la couverture partielle est indiquée. La tendance va de l’ancien au récent, la forme du récent à l’ancien. Les profils des joueurs d’aujourd’hui et demain sont relevés par `player-profiles.yml` toutes les 30 minutes (cadence GitHub Actions, susceptible de délai), enregistrés dans `site/player-profiles.json` puis publiés. Le survol, le clavier et le toucher ouvrent une fiche indépendante des rafraîchissements du live. Une panne conserve le dernier relevé avec sa date ; aucun zéro n’est inventé.

## Compétitions et actualités

| Discipline / zone | Source | Usage |
| --- | --- | --- |
| Acier — France | [Fédération Française de Darts](https://www.ffdarts.fr/) | Actualités, calendrier, résultats et classements nationaux |
| Acier — calendrier fédéral | [DartsHub](https://compet.dartshub.fr/) | Opens de la Fédération, des ligues et des comités avec clubs et villes hôtes |
| Acier — international | [PDC](https://www.pdc.tv/) | Actualités, calendrier, résultats et classements du circuit professionnel |
| Acier — WDF | [World Darts Federation](https://dartswdf.com/) | Calendrier, résultats et classements WDF |
| Soft-tip — international | [International Dart Federation](https://www.idfdarts.org/) | Actualités, calendrier, événements IDF et classements |
| Soft-tip — France | [Phoenix France Compétition](https://phoenixfrancecompetition.fr/calendriers/) | Calendriers, classements et résultats par ligue, division et poule |
| Soft-tip — DARTSLIVE | [DARTSLIVE OPEN](https://www.dartslive-open.jp/) et [THE WORLD](https://www.darts-theworld.com/) | Étapes, inscriptions, tableaux et résultats |
| Live score / événements | [DartConnect TV](https://tv.dartconnect.com/) | Tableaux, résultats et statistiques des événements qui utilisent DartConnect |
| Presse spécialisée | [DartsNews](https://dartsnews.com/) | Veille éditoriale complémentaire, notamment PDC et WDF |
| Presse francophone | [Darts Nerd](https://www.darts-nerd.com/fr) | Actualités et résultats PDC/WDF en français |

Les sept sources de la rubrique Actualités & résultats disposent chacune d’un carrousel, jusqu’à 10 publications ou pages de résultats. `scripts/refresh_news.py` collecte seulement les titres, liens, dates et images depuis les index publics, flux RSS/Atom découverts et métadonnées ; les textes complets restent chez les éditeurs. Le plan de site public PDC est consulté si son index n’est pas exploitable. Lorsque la page PDC ne fournit pas son titre, le texte du lien est présenté comme un intitulé abrégé, sans inventer de date. Le workflow `news-refresh.yml` prévoit un relevé toutes les 30 minutes puis publie `site/news.json`. Les carrousels réutilisent le contrôleur du matériel (5 s, pause au survol, au clavier, hors écran et en arrière-plan). Un clic sur un lien suspend le carrousel concerné. Les filtres Acier/Soft-tip/Médias sont conservés. Une erreur laisse le dernier relevé daté disponible ; la date de collecte ne remplace jamais une date de publication inconnue.

## Tournois locaux, départements et annonces sociales

| Source | Couverture et intérêt |
| --- | --- |
| [DartsMap](https://dartsmap.fr/) | Carte collaborative des tournois, clubs et bars; recherche par région et date; les organisateurs peuvent ajouter leurs événements |
| [DartsHub](https://compet.dartshub.fr/) | Calendrier officiel fédéral, régional et départemental; la page consultée présente des opens à venir et les clubs organisateurs |
| [Ti an Darts — tournois électroniques](https://tiandarts.fr/tournois-flechettes-electros/) | Affiches par mois et département; la page indique être alimentée régulièrement par les relais Univers Darts |
| [Univers Darts sur Facebook](https://www.facebook.com/groups/869524631311158/) et [Instagram](https://www.instagram.com/universdarts/) | Relais sociaux d’affiches soft-tip, repris dans le calendrier Ti an Darts |
| [Calendrier°](https://calendrier.tournois-apps.com/) | Filtres par discipline, dates et département; ajout d’événements par les organisateurs |
| [Dartzen — tournois à venir](https://dartzen.com/tournois-flechettes-a-venir-france/) | Calendrier fédéral et formulaire gratuit de proposition de tournois de clubs |
| [Ti an Darts — compétitions](https://tiandarts.fr/competitions-de-flechettes/) | Repères sur les échelons départemental, régional et national |
| [HelloAsso](https://www.helloasso.com/) | Inscriptions et annonces publiées par les associations organisatrices |

### Comment vérifier une annonce

Les résultats de recherche sur Facebook et Instagram sont incomplets : certains posts sont privés, non indexés ou réservés aux membres. Pour la veille locale, le meilleur point d’entrée repéré est le calendrier Ti an Darts, qui republie des affiches des réseaux Univers Darts et les classe par mois et département. DartsMap et DartsHub complètent cette couverture avec des calendriers consultables par zone.

Une publication sociale doit rester « à vérifier » jusqu’à confirmation par l’organisateur ou par un lien d’inscription. Pour chaque tournoi importé, conserver la discipline, la date, la ville, le département, l’organisateur, le lien d’origine et la date de dernière vérification.

## Promotions des boutiques

| Boutique | Page officielle |
| --- | --- |
| Olie’s Darts | [Promotions](https://www.olies-darts.com/promotions) |
| Pleine Bull | [Bons plans et codes promo](https://pleinebull.fr/fr-be/pages/codes-promo-bons-de-reduction-pleine-bull) |
| Dartshopper | [Vente](https://www.dartshopper.fr/vente/) |

Les prix, stocks et codes changent. Toute offre importée devrait garder la page source et l’heure de vérification.

## Automatisation

SBC combine plusieurs modes d’accès :

- **Tournois par rayon** : collecte d’annonces publiques, puis filtrage autour de la position acceptée par le visiteur, sinon Viglain, de 50 à 500 km ou sur la France entière, toutes disciplines confondues. Les liens vers les organisateurs sont conservés.
- **Matériel** : collecte du catalogue marchand toutes les 30 minutes via GitHub Actions ; relecture à l’ouverture du site et toutes les 30 minutes. Jusqu’à dix articles par famille et par vendeur : CIBLE, FLÉCHETTES, PACK, PROMO. Défilement toutes les cinq secondes, prix TTC relevés avec leur date, sous réserve des conditions et disponibilités du vendeur.
- **Matchs et statistiques** : relevés Darts Explorer relayés par Cloudflare, selon les modalités de la section dédiée ci-dessus.
- **Recherche Facebook et Web** : préparation de liens de recherche ouverts sur les services d’origine. Les résultats Facebook et les publications privées ne sont pas importés automatiquement dans SBC.

Les sources peuvent évoluer ou limiter temporairement la collecte. Les propositions de tournois sont à confirmer auprès de l’organisateur ; les prix et stocks sont à confirmer chez le vendeur.

## Géolocalisation et lieux où jouer

L’API native Geolocation du navigateur alimente un service partagé par les rubriques de proximité, après activation par le visiteur. Les coordonnées du visiteur restent en mémoire locale ; seul son choix d’activation est mémorisé. Aucune requête de géocodage du visiteur n’est effectuée.

Les communes de l’annuaire public sont localisées en amont via l’[API Découpage administratif](https://geo.api.gouv.fr/decoupage-administratif/communes), référentiel sous Licence Ouverte. L’association se fait par nom normalisé et département ; les communes ambiguës sont exclues. Le carrousel propose jusqu’à dix lieux localisés, classés par distance approximative au centre de leur commune. Le relevé est actualisé mensuellement et après modification de l’annuaire. Une erreur de collecte conserve le dernier fichier publié.
