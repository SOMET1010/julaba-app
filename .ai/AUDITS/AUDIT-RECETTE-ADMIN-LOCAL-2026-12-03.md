# Audit BO local — 03/12/2026

## Environnement et garde-fous

- Front local : `http://localhost:5175/`; API locale : `http://localhost:3010/api/v1`.
- Base PostgreSQL Docker jetable : `julaba_test`, port hôte `55433`, sans volume persistant.
- Connexion faite avec un compte `super_admin` synthétique issu du harnais de tests. Aucun identifiant ou secret n'est consigné dans ce rapport.
- Aucun compte réel, API de preview, SMS/OTP, création métier, validation, suppression ou action financière n'a été utilisé.
- Les données déjà présentes dans cette base de test proviennent des suites d'invariants; les lectures SQL du rapport sont en lecture seule.

## Parcours administrateur

| Étapes testées | Attendu | Observé | Données et preuve |
|---|---|---|---|
| Connexion BO locale | Authentifier le compte synthétique et ouvrir le tableau de bord | Connexion réussie; tableau de bord rendu | Compte de test créé par le harnais BO/admin |
| Navigation des sections BO | Afficher les sections autorisées sans erreur bloquante | Consultation en lecture seule : tableau de bord, acteurs, enrôlement, supervision, zones, carte, modération, mutations, marketplace, livraison, communication, contenus, utilisateurs BO, institutions, configuration institution, audit/logs, monitoring, analytics, score financier, clés API, rapports, Academy, missions, tâches planifiées, notifications, support et paramètres | Journal du navigateur; aucune action d'écriture dans les formulaires |
| Institutions avec valeurs imprévues | Rendre une institution même si le type, les modules, le statut ou la date ne correspondent pas aux unions attendues | Avant correction, plantage `InstitutionCard` lors de la lecture de `.bg`; après correction, écran rendu et valeurs non reconnues présentées « À vérifier » | Correction dans `frontend/src/app/components/backoffice/BOInstitutions.tsx`; HMR validé; typecheck réussi |
| Mutations, filtre par défaut | Afficher les compteurs d'après l'API et les lignes en attente | Avec session valide : 2 approuvées, 1 rejetée et aucune en attente; la liste vide est correcte pour le filtre « En attente » | SQL lecture seule dans `julaba_test`; les 3 lignes restent en base |
| Expiration de session pendant la consultation | Montrer les données ou signaler explicitement l'indisponibilité | GET `/mutations` renvoie 401 après expiration; l'écran affiche cependant 0 compteur et « Aucune demande », sans signal d'erreur. Une réauthentification rétablit 2 approuvées et 1 rejetée | Réponse réseau observée dans le navigateur, comparée aux lignes PostgreSQL inchangées |
| Déconnexion | Révoquer/purger la session BO et revenir à l'entrée publique | La navigation reste momentanément sur la page BO, puis aboutit à `/`; le titre et l'entrée « Mon commerce » / « Écouter et entrer » sont affichés | Vérifié dans le navigateur intégré après attente de la réponse de logout |
| Retour depuis `/backoffice/login` avec session résiduelle | Ouvrir la connexion publique Marchand / Producteur et ne pas revenir au BO | Avant correction, l'accueil s'affichait puis l'entrée redirigeait au dashboard BO à cause du contexte authentifié en cache. Après correction, le bouton vide les deux contextes; l'écran « Ton numéro » reste affiché après 1,2 s | Reproduit puis vérifié dans le navigateur local; aucune écriture métier |

## Correction après l'audit

La page Mutations contournait le client BO et envoyait les lectures / décisions
sans son jeton `Authorization`. Le 401 était ensuite ignoré par le composant,
qui conservait la liste vide et affichait des compteurs à zéro. La page utilise
maintenant le client authentifié et affiche un état distinct pour l'expiration,
avec reconnexion; les compteurs et l'état « Aucune demande » restent cachés
tant qu'aucune réponse valide n'a été lue. La catégorie de notification n'est
marquée lue qu'après une réponse valide. Le bouton de reconnexion purge la
session BO et ouvre `/backoffice/login`. Les décisions utilisent également le
jeton BO.

**Validation de cette correction** : `npm --prefix frontend run typecheck`
réussi et `npm --prefix frontend run test:base-api-temps-reel` réussi après
ajustement pour conserver le contrat vérifié de `boLire`. Après redémarrage des
services, le navigateur connecté a lu les compteurs attendus (2 approuvées,
1 rejetée). Un 401 a ensuite été simulé par interception locale de la requête :
la page affiche l'alerte de session expirée, sans compteurs ni « Aucune
demande »; le clic sur « Se reconnecter » ouvre `/backoffice/login`. Cette
simulation n'a effectué aucune écriture métier.

Lors d'une reprise ultérieure, la relance de ces deux commandes n'a pas démarré :
Bubblewrap ne peut créer son sandbox réseau, car `slirp4netns` est absent. Les
résultats réussis ci-dessus proviennent de l'exécution précédente et restent
les dernières validations effectives.

### Retour public depuis `/backoffice/login`

Le simple `navigate('/')` du bouton ne purgeait pas les sessions. `AppContext`
réhydrate `julaba_auth_user` depuis `localStorage`, puis `EntryGate` redirige tout
rôle BO vers `/backoffice/dashboard`; la page publique pouvait donc n'apparaître
qu'un instant. Le bouton appelle maintenant la déconnexion locale acteur sans
double révocation, puis le logout BO, avant la navigation. Rejeu navigateur :
`/backoffice/login` → bouton de retour → `/` / écran « Ton numéro »; le même
écran est encore présent 1,2 s plus tard. Le compte synthétique a été déconnecté;
aucune donnée métier n'a été créée ou modifiée.

### Tests automatisés PostgreSQL

- BO/admin/institution : **21 suites, 103 tests réussis**.
- Marchands/producteurs : **8 suites, 36 tests réussis** (résultat antérieur de la même session; couvre des invariants métier et SQL, pas un parcours navigateur exhaustif).
- TypeScript front : `npm --prefix frontend run typecheck` réussi après le correctif Institutions.
- `npm --prefix frontend run verify` : **160 verts / 11 rouges sur 171**, durée rapportée 389 s. Le maillon `test:base-api-temps-reel` était l'un des rouges à cause d'un changement intermédiaire de signature; il a été corrigé puis rejoué seul avec succès. Restent 9 rouges non liés à ce lot (`test:jargon`, `test:enum-check-phone`, `test:warn-dev`, `test:voix-trace`, `test:voix-trace-source`, `test:i18n-source`, `test:i18n-empreintes-argent`, `test:micro-niveau-parole`, `test:modules-pilote`) et le rouge connu `test:garde-argent`.
- `npm run check` n'a pas été exécuté dans cette étape.

### Vérifications SQL effectuées

- Compte de test `super_admin` présent et actif; ses traces de connexion/audit sont issues des tests et de la connexion synthétique.
- `mutations` : 2 lignes au statut approuvé et 1 au statut rejeté; aucune attente. Les compteurs concordent après réauthentification.
- `institutions` : 17 lignes au total; la page ne montre que 10 par défaut. Ce n'est pas une anomalie établie : `paginate()` limite par défaut à 10 lignes et renvoie des métadonnées de pagination.
- Institutions : 4 lignes de type `dge`, 13 de type nul. Le type nul et les configurations non reconnues ont révélé le plantage UI; aucune donnée n'a été normalisée ou modifiée.
- Les relations et timestamps n'ont pas fait l'objet d'un audit exhaustif transversal : seuls les champs directement vérifiés par les tests SQL sont couverts.

## Anomalies et gravité

| Gravité | Constat | Impact | Recommandation | État |
|---|---|---|---|---|
| Haute | Une institution de type non reconnu faisait planter la page | Vue Institutions inaccessible pour certains enregistrements | Garder des fallbacks explicites et tester les valeurs inconnues | Corrigé; typecheck et navigateur validés |
| Moyenne | Une réponse 401 après expiration du jeton était transformée en liste/compteurs vides | Risque de faire croire que les demandes ont disparu ou que les volumes valent zéro | Client BO authentifié; afficher « Reconnecte-toi pour voir les demandes » et masquer les zéros tant que la lecture échoue | Corrigé; typecheck, garde API ciblée et rejeu visuel avec 401 contrôlé passés |
| Moyenne | Le lien « Retour Marchand / Producteur » naviguait sans purger les contextes; `EntryGate` renvoyait ensuite vers le dashboard BO | Impossible de rester sur l'entrée publique lorsque l'identité BO persistait dans le cache | Purger AppContext et BackOfficeContext avant le retour public | Corrigé; rejeu navigateur stable 1,2 s |
| Faible à moyenne | Avertissements navigateur : `<button>` imbriqués, clés React dupliquées pour des agents identificateurs, dimensions Recharts non calculables | Accessibilité/événements ou rendu de listes et graphiques potentiellement instables | Corriger les boutons imbriqués et les clés; donner une taille mesurable au conteneur du graphique | À qualifier/corriger |
| Moyenne (à confirmer) | Le résumé affiche « Évolution de tes ventes » avec des graduations négatives (−702 à −698) et « Tu vends bien ! », alors que les ventes brutes sont de 300 F et le net est −700 F | Peut donner une interprétation contradictoire des performances financières; la série pourrait représenter un autre agrégat | Vérifier le calcul et le libellé du graphique avec les données SQL et le composant source; présenter les indicateurs sans ambiguïté | Observé UI seulement, pas encore reproduit hors du compte test |
| Faible (cause inconnue) | La console signale deux ressources HTTP 403 pendant la vente et la dépense; URL absente des logs disponibles | Impact inconnu; les deux opérations ont néanmoins une confirmation UI et des historiques cohérents | Capturer la requête/réponse réseau avec URL et déterminer si la ressource refusée est fonctionnelle ou non critique | À diagnostiquer |
| Moyenne (à confirmer) | Après ajout/réapprovisionnement, la liste des mouvements consultée après une vente montre uniquement le mouvement `−1 kg` de la vente; prix d'achat reste à 0 malgré le coût total saisi | Historique de stock et coût d'achat possiblement incomplets ou séparés par conception | Comparer écritures/mouvements et champs du produit en PostgreSQL; clarifier le contrat attendu du réapprovisionnement | UI seulement; pas de preuve de perte en base |
| Information | 10 institutions visibles contre 17 lignes SQL | Pagination par défaut de 10; pas de perte de données démontrée | Vérifier les métadonnées de pagination dans l'interface si le total est affiché comme un total global | Expliqué par `paginate()` |

## Couverture par rôle dans l'environnement local

| Rôle | Parcours navigateur local | Tests API/PostgreSQL | Résultat et limite |
|---|---|---|---|
| Super Admin | Connexion et navigation lecture seule; déconnexion et retour public | Inclus dans les invariants BO/admin | Parcours de navigation réussi; aucune action d'écriture métier |
| Admin Général / Direction | Non rejoué dans cette session locale | Les 21 suites / 103 tests couvrent des scénarios BO, sécurité, institution et droits | Vérification automatisée seulement, pas une recette navigateur exhaustive par compte |
| Gestionnaire de zone / opérateur terrain | Non rejoué sur l'instance locale | Contrôles de rôles/isolation inclus dans certains invariants BO | Pas de vérification UI locale ni d'opérations métier |
| Identificateur / agent terrain | Non testé dans le navigateur local | Quelques invariants BO liés aux identifications et mutations | Pas de création/connectivité d'un compte de terrain dans cette passe |
| Marchand détaillant | Parcours navigateur partiel : connexion, changement obligatoire du code, accueil, stock, vente espèces, dépenses, historique, résumé, profil et historique de connexions | Connexion et changement de code réussis; produit test passé à 15 kg, puis vente de 1 kg à 300 F (stock UI 14 kg). Dépense Transports 1 000 F visible; résumé 300 F gagnés, 1 000 F dépensés, net/caisse −700 F. Profil affiche sous-profil Détaillant; historique de connexions affiche l'accès courant | Données synthétiques uniquement. Pas de vérification SQL directe ni des relations/timestamps persistés; profil éditable, suppression et autres options de paiement non testés |
| Grossiste / semi-grossiste | Non testé dans le navigateur local | Une partie des invariants marchand est couverte par 8 suites / 36 tests avec les producteurs | Sous-profils non créés ni parcourus séparément |
| Producteur | Partiel : connexion, accueil, plantation, tentative de récolte puis consultation de « Mes Récoltes » | Les invariants producteurs font partie des 8 suites / 36 tests; déclaration UI non validée en base | Le POST récolte a échoué au niveau réseau; l'écran montre ensuite 10 kg, ce qui ne permet pas de trancher entre cache local, file offline et persistance serveur |
| Coopératrice / coopérative | Non testé dans le navigateur local | Pas d'audit complet rôle par rôle établi ici | Pas de compte dédié créé ni de données métier touchées |

## Journaux et limites

- Après expiration, la requête GET `/mutations` a renvoyé **401**. Après reconnexion, les appels de lecture ont retrouvé les données attendues.
- Après correction, l'interception navigateur a renvoyé un 401 contrôlé; le log frontend `[BOMutations] load failed: 401` accompagne l'état d'erreur visible. Les compteurs et l'état vide n'apparaissent pas.
- À l'initialisation locale, push était désactivé faute de clés VAPID. Les logs des suites signalent des appels `client.query()` concurrents dépréciés dans `pg`. Un échec d'écriture d'audit est volontairement exercé par un test de rollback.
- Les durées de réponse n'ont pas été mesurées systématiquement; aucun accès à un collecteur de métriques ou aux logs serveur centralisés n'était disponible pour cette recette.
- Pour la connexion du compte marchand synthétique, les événements navigateur horodatés donnent environ 370 ms pour `POST /auth/check-phone` et 316 ms pour `POST /auth/login` (réponses HTTP 200). Les journaux du navigateur étiquettent les traces requête/réponse `[AUTH API]` comme `warning`; aucun statut HTTP d'erreur n'a été observé pour ces appels. Les durées des actions stock ne sont pas récupérables après la déconnexion du navigateur.
- Le journal applicatif copié après le parcours contient les événements de parole `TTS_DEMANDE` confirmant l'annonce de la vente à 300 F et de la dépense à 1 000 F, ainsi que des événements `ARGENT_ENONCE` cohérents avec ces montants. Il n'expose pas les réponses HTTP de ces écritures ni leurs temps de réponse.
- Vente caisse : succès UI à 300 F en espèces; l'historique « Ventes passées » affiche 1 vente aujourd'hui, `TEST AUDIT igname`, source `kassa`, 300 F, date affichée 03/12/2026 à 16:49. Après vente, l'écran stock affiche 14 kg et un mouvement `−1 kg`. Aucun doublon visible dans l'historique.
- Dépense : l'historique affiche `Transports`, −1 000 F, à 16:50; le détail confirme la date 03/12/2026 à 16:50, catégorie et montant. Le résumé affiche 300 F de ventes, 1 000 F de dépenses et −700 F net/caisse, arithmétiquement cohérent avec ces deux opérations.
- Profil / sécurité : le profil indique le sous-profil « Détaillant ». La page Paramètres s'ouvre et présente les rubriques d'usage, notifications, sécurité, accessibilité et compte; l'historique des connexions s'ouvre et marque la session locale courante comme « Actuelle ». Aucune préférence n'a été modifiée.
- Anomalie de présentation à confirmer : le résumé « Évolution de tes ventes » affiche des graduations négatives (−702 à −698) et le texte « Tu vends bien ! », alors que les ventes brutes indiquées sont 300 F et le même écran signale une perte nette de 700 F. Le graphique peut représenter un autre agrégat; sa source n'a pas été vérifiée.
- Après les écritures vente et dépense, la console navigateur a signalé dans chaque cas `Failed to load resource: 403 (Forbidden)` sans exposer l'URL de ressource. Les écritures ont néanmoins affiché leur succès et les montants correspondants sont visibles en lecture UI. Le journal applicatif copié ne contient pas d'erreur HTTP permettant d'identifier le 403; cause et impact non établis.
- Le stock a été créé via l'interface et l'état affiché a évolué de 0 à 1 produit, puis de 10 à 15 kg après réapprovisionnement; une notification « Stock mis à jour » a été affichée. Le prix d'achat reste affiché à 0 FCFA/kg après réapprovisionnement; après la vente, les mouvements UI n'affichent que `−1 kg` et ne montrent pas le réapprovisionnement. À vérifier en base et avec la sémantique métier; aucune conclusion de perte de données n'est établie.
- La navigation BO est couverte en lecture seule, pas une recette exhaustive de chaque bouton/formulaire. Vente, dépense et historique sont testés seulement pour un marchand détaillant synthétique. Les parcours grossiste, semi-grossiste, producteur, coopératrice, coopérative et identificateur ne sont pas validés en navigateur.
- La vérification SQL directe du compte et du produit n'a pas pu être faite dans cette reprise : l'exécution des outils de terminal/rg est bloquée avant démarrage par l'absence de `slirp4netns` dans le sandbox. Le navigateur a ensuite perdu son client connecté. Les valeurs d'interface confirment l'état rendu, pas l'intégrité relationnelle, les timestamps ni l'absence de doublons en base.
- Les scénarios automatisés et les valeurs de l'interface ne remplacent pas la vérification SQL demandée. Les lignes en base, clés étrangères, timestamps, unicité/idempotence et persistance après reconnexion n'ont pas été vérifiés. Les autres rôles, transitions d'état BO et suppressions restent hors de cette passe.

## Reprise du parcours Producteur — 03/12/2026

| Étapes testées | Attendu | Observé | Compte / preuve |
|---|---|---|---|
| Connexion du compte producteur synthétique | Session producteur et accès à `/producteur` | Connexion acceptée; accueil avec indicateurs initiaux à zéro et guide de score | Compte de test local déjà créé; aucun identifiant ni code d'accès reproduit ici |
| Création d'une plantation de tomates | Plantation visible dans la liste avec ses paramètres | Plantation de 0,1 ha créée, statut affiché actif, estimation 100 kg; date de plantation affichée au 03/12/2026 et récolte prévue au 03/02/2027 | Formulaire et carte de plantation dans le navigateur |
| Déclaration de récolte (10 kg, qualité « Bonne », 500 F/kg, lieu de test) | Enregistrement confirmé ou erreur explicite | La requête `POST /api/v1/recoltes` a échoué avec `ERR_CONNECTION_REFUSED`; retour à la liste sans alerte visible. Aucun succès serveur n'est établi | Événement réseau du navigateur; aucune nouvelle tentative d'écriture |
| Consultation de « Mes Récoltes » après l'échec | Afficher un état reconcilié, ou identifier clairement les données locales en attente | Écran affichant 10 kg récoltés, 10 kg disponibles, 0 kg vendus, 0 offre active et une carte « Tomate », 10 kg disponibles, 500 FCFA/kg | État UI observé après l'échec réseau; source (serveur, cache ou file offline) non déterminée |

### Logs, base et impact

Les appels suivants ont échoué après la perte de l'API sur `localhost:3010` :
`GET /cycles`, `GET /recoltes?limit=100`, `GET /publications?limit=50`,
`GET /wallets/me`, `GET /wallets/me/transactions`, `GET /caisse/credits`,
`GET /caisse/transactions?limit=1000&page=1`,
`GET /commandes?role=producteur` et `GET /producteur/stats`. Les logs frontend
associent des échecs de chargement à `ProducteurContext`, `WalletContext` et
`AppContext`; WebSocket déconnecté. Aucune durée de réponse métier n'est
disponible pour ces échecs. Le timestamp `1969-12-31` montré par le collecteur
sur les requêtes refusées est une valeur de log invalide, pas un timestamp
applicatif pouvant servir de preuve.

**Vérification PostgreSQL** : impossible pendant cette reprise, puisque l'API
était refusée et le terminal ne démarrait pas dans le sandbox (Bubblewrap sans
`slirp4netns`). Aucune requête SQL n'a été exécutée; présence/absence de la
récolte, file offline, clés étrangères, statuts, timestamps et doublons restent
inconnus. La plantation et la récolte ne sont donc pas déclarées persistées.

| Gravité | Constat | Impact | Recommandation | État |
|---|---|---|---|---|
| Moyenne | Après le POST refusé, l'UI montrait 10 kg disponibles sans distinguer l'outbox de la confirmation serveur | Risque de faire croire à une confirmation serveur | Le formulaire annonce séparément la mise en file locale; chaque carte en attente affiche un repère distinct, également annoncé à l'écoute | Corrigé dans le code; rejeu visuel non vérifié car les modules lazy Vite échouent à charger; état PostgreSQL toujours inconnu |
| Moyenne | Une récolte mise en file hors ligne était annoncée « C'est enregistré ! » comme une écriture serveur réussie | Fausse confirmation à une personne qui ne lit pas | Le message de succès serveur n'est plus utilisé pour le résultat hors ligne; toast et voix disent que la récolte est gardée localement et pas encore confirmée | Corrigé dans le code; test navigateur en attente |
| Limitation | L'API locale est indisponible; aucun SQL ni log backend consultable | L'intégrité de la donnée et le statut réel de la récolte ne peuvent être audités | Rétablir l'API, contrôler en lecture seule compte/plantation/récolte avant toute nouvelle écriture, puis auditer la synchronisation | Bloquant |

## Incident de chargement dynamique — 03/12/2026

Le navigateur signalait `Failed to fetch dynamically imported module` pour
`/src/app/pages/NotFound.tsx`. Contrôle HTTP sur `localhost:5175` : les URLs
`/src/main.tsx`, `/@vite/client`, `NotFound.tsx` et `MesRecoltesPage.tsx`
renvoyaient toutes la page d'accueil HTML en `text/html`, et le WebSocket HMR
échouait. Le serveur sur 5175 n'était donc pas le serveur Vite du dépôt; cette
réponse HTML provoquait l'erreur MIME des imports.

La configuration Vite du dépôt utilise le port 3000, mais celui-ci hébergeait
une autre application (KAZIYA), ce qui empêchait Vite de démarrer. Sans changer
la configuration applicative, Vite a été lancé sur 5176. Vérification :
`NotFound.tsx` et `MesRecoltesPage.tsx` sont servis en JavaScript, et la
navigation vers une route inconnue affiche « Page introuvable ». L'API répond
sur `localhost:3001/api/v1/health`; un 401 sur `auth/me` sans session locale
est attendu.

**État** : l'erreur d'import est résolue en utilisant
`http://localhost:5176/` (tâche VS Code « JULABA - Vite local 5176 »). Aucun
changement métier ni écriture de données n'a été effectué. La recette
fonctionnelle des corrections récolte/graphique, la validation PostgreSQL et
les autres rôles restent à faire.

Les logs fournis par l'utilisateur montrent en plus que l'ancien SW de JULABA
interceptait les ressources et pouvait répondre avec `index.html` après un
échec réseau, y compris pour des modules. Le mode développement ne l'enregistre
plus et désenregistre l'ancien worker `sw.js` de JULABA lorsqu'il en trouve un.
En production, le repli `index.html` est désormais réservé aux navigations;
les autres ressources utilisent leur cache exact ou échouent comme ressource,
sans réponse HTML qui ressemble à un module.

**Validation de la correction SW** : typecheck réussi; `test:sw-dev-fallback`,
`test:precache-doctrine` et `test:maillons-orphelins` réussis. Dans le
navigateur sur `5176`, `navigator.serviceWorker.controller` est absent, aucune
registration n'est active, l'import `NotFound.tsx` renvoie `200
text/javascript` et la page 404 s'affiche. L'ancien port `5175` n'a pas été
modifié ni repris car il sert une autre application. Aucun changement de
données. `npm --prefix frontend run build` réussit (32,29 s); il conserve les
avertissements existants sur les imports statiques/dynamiques mixtes et un
chunk principal de 898,76 Ko dépassant l'avertissement de 600 Ko. Le rejeu
complet des parcours reste à faire.

## Vérification du parcours Marchand détaillant — 04/12/2026

Contrôle statique des routes, composants et gardes de pilote, selon les 11
étapes précisées pour une marchande détaillante. Une session authentifiée du
compte de test fourni a ensuite été ouverte; les pages ont été consultées en
lecture seule. Aucune vente, ouverture/clôture de caisse, recharge, cotisation
ou autre action métier n'a été déclenchée et aucune donnée métier n'a été
modifiée. Aucun contrôle SQL n'a été possible; les observations d'interface ne
prouvent donc pas la persistance ni l'intégrité en base.

| # | Besoin détaillant | Constat dans l'application | Statut |
|---|---|---|---|
| 1 | Connexion à l'espace personnel | Connexion du compte de test marchand réussie; les contrôles du numéro et de connexion ont répondu HTTP 200. | Rejoué; succès observé |
| 2 | Ouverture de caisse avec les informations requises | Accueil consulté; aucune ouverture ni validation de fond de caisse effectuée. | Non testé fonctionnellement |
| 3 | Vérifier le stock; approvisionnement hors plateforme, déclaration après coup si besoin | Écran Stock consulté : 5 produits, 3 alertes, KPI « Stock faible » à 0. Pas de flux d'achat intégré attendu; le marché virtuel est masqué hors pilote. La divergence alertes/KPI peut relever de seuils différents; sans règles métier et SQL, elle reste à reproduire/qualifier. | Lecture seule; écart à investiguer |
| 4 | Enregistrer les ventes | Caisse `/marchand/caisse` disponible dans le code; aucune vente saisie. Parcours pilote limité aux espèces. | Non testé fonctionnellement |
| 5 | Consulter l'historique des ventes | Écran consulté : 2 ventes, total affiché 2 500 F, datées du 13 octobre 2026. Aucune ligne ni relation PostgreSQL contrôlée. | Lecture seule; cohérence UI visible seulement |
| 6 | Clôturer la caisse et consulter le récapitulatif | Résumé consulté sur 30 jours : 0 F; les ventes visibles datent d'octobre et sont hors période au 4 décembre. Aucune clôture effectuée. | Lecture seule; résultat compatible avec la période |
| 7 | Payer CNPS/CNAM via KEIWA | Non disponible en pilote : l'accès direct à `/marchand/keiwa` revient à `/marchand`. Aucun paiement n'a été tenté. | Bloqué par règle pilote; attendu |
| 8 | Suivre les cotisations sociales via KEIWA | Écran Protection sociale consulté : CNPS/CNAM « Non enrôlé », 0 FCFA et historique vide; bandeau indiquant l'absence de synchronisation officielle. Ce rendu ne prouve pas l'absence de lignes en base. | Lecture seule; pas de suivi officiel ni via KEIWA |
| 9 | Alimenter KEIWA avec Wave, Orange, Moov, MTN | L'accès à KEIWA revient à l'accueil comme attendu par le verrou pilote; aucune recharge tentée. | Non accessible en pilote |
| 10 | Accéder au financement via IMF, Celpaid, Orange Bank, UNACOOPEC selon éligibilité | Page de banque présente Celpaid, Orange Bank et UNACOOPEC comme « bientôt »; pas d'IMF ni de demande/éligibilité. Les boutons « M'avertir » utilisent seulement un état React local, non persisté. | Absent comme financement; vitrine incomplète |
| 11 | Se former via JULABA ACADEMY | Page consultée : score 0/100, 0 leçon terminée, bouton « JOUER ! ». Aucun cours lancé et aucune progression modifiée. | Lecture seule; suivi de leçon non testé |

### Journaux et limites de cette reprise authentifiée

Les contrôles du numéro et la connexion ont répondu HTTP 200; les vues
marchandes ont été rendues. Les réponses détaillées des écrans d'historique,
stock, caisse, Academy et protection sociale n'ont pas été recopiées depuis les
journaux réseau. Après la navigation vers KEIWA, le navigateur n'a plus fourni
de snapshot exploitable. L'exécution locale de commandes de diagnostic a aussi
été bloquée par le sandbox (Bubblewrap sans `slirp4netns`); aucun log serveur ni
requête SQL n'a donc pu être consulté dans cette reprise. Les latences 370 ms
(contrôle du numéro) et 316 ms (connexion) proviennent de la reprise précédente,
pas d'une mesure des chargements d'écrans de cette session.

| Gravité | Constat | Impact | Recommandation | État |
|---|---|---|---|---|
| À qualifier | 3 alertes de stock alors que le KPI « Stock faible » indique 0 | Indicateurs potentiellement contradictoires pour la marchande; pas de preuve que les alertes et le KPI représentent la même condition | Comparer les seuils employés par les deux indicateurs puis vérifier en lecture seule les quantités et seuils PostgreSQL; reproduire avant de corriger | Ouvert; non reproduit |
| Limitation | Pas d'accès aux logs réseau/serveur détaillés ni à PostgreSQL pendant cette reprise | Pas de vérification des relations, statuts, timestamps, doublons ou temps d'écran | Reprendre avec navigateur opérationnel et connexion en lecture seule à la base de test avant toute écriture | Bloquant pour l'audit d'intégrité |

### Conclusion pour la marchande détaillante

Les étapes cœur de caisse (1–6) et Academy (11) ont un support applicatif
visible dans les routes et écrans; l'approvisionnement externe est cohérent
avec l'absence de flux d'achat à l'intérieur de la plateforme. Cela ne vaut
pas validation de bout en bout sur sa session.

La liste n'est **pas entièrement disponible** dans le pilote actuel : le
paiement social par KEIWA (7), l'accès KEIWA et sa recharge (9), et les demandes
de financement avec vérification d'éligibilité (10) ne sont pas actifs. Le
suivi social (8) est un journal Jùlaba/personnel, pas une confirmation de
paiement ni une consultation officielle CNPS/CNAM. Les restrictions KEIWA sont
intentionnelles et doivent rester en place; aucune bascule de pilote n'a été
faite. L'alerte financement actuellement locale et éphémère ne garantit pas
réellement une notification ultérieure.

## Conclusion

Le parcours BO avait déjà été vérifié en partie dans le navigateur et par tests PostgreSQL automatisés; le marchand détaillant et le producteur avaient également des parcours UI partiels, sans vérification complète des écritures en base. Les défauts de récolte offline, du graphique et du Service Worker ont des corrections dans le code; le typecheck, les gardes ciblées et le build passent, et l'import dynamique est vérifié sur Vite `5176`. Le 04/12, la liste détaillant a été comparée au code puis les pages du compte marchand authentifié ont été consultées en lecture seule. La connexion a réussi; stock, historique, résumé de caisse, protection sociale, Academy et retour KEIWA ont été observés, mais aucune action métier ni requête SQL n'a été effectuée. L'écart entre alertes de stock et KPI reste à qualifier. Paiement social KEIWA et recharge KEIWA restent masqués par le verrou pilote; le suivi social n'est pas officiel; le financement reste une vitrine non persistée et sans décision d'éligibilité. La base n'a pas été auditée en SQL dans cette reprise. Les anomalies console et les autres rôles restent à vérifier.
