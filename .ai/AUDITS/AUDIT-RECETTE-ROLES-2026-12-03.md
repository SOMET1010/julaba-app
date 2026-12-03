# Audit des parcours par rôle — 03/12/2026

## Addendum — déconnexion BO et retour à l’entrée publique

Le défaut reproduit après une connexion BO provenait du handler de déconnexion
du profil : il vidait seulement l’état BO affiché et supprimait des clés
`localStorage` qui ne sont pas celles utilisées par la session BO. Il
n’appelait ni `BackOfficeContext.logout()` (jeton BO en `sessionStorage`), ni
`AppContext.logout()` (session partagée lue par `EntryGate`). Ainsi, après
navigation vers `/`, `EntryGate` voyait encore le compte BO authentifié et
redirigeait correctement vers `/backoffice/dashboard`.

Le handler appelle maintenant le nettoyage local d’`AppContext` sans seconde
révocation serveur, puis le logout BO officiel, qui révoque le jeton BO et
purge son stockage. Cela évite de doubler l’appel serveur et supprime la
session partagée sans attendre le réseau. Le retour à `/` est ensuite effectué.
Le lien « Retour à la connexion Marchand / Producteur » existait déjà sur
`/backoffice/login`; sa cible tactile est portée à 48 px. Une garde étendue de
`test:entree-unique` contrôle les deux sessions et la navigation de retour.
La validation d’exécution reste à confirmer dans `frontend` en raison de
l’indisponibilité du sandbox de commandes.

**Résultat comportemental visé** : après déconnexion BO, `/` ne doit plus
retrouver une session BO résiduelle et affiche l’entrée grand public. Tant
qu’un compte BO est encore authentifié, la redirection de `/` vers son
dashboard reste le comportement attendu, pas un moyen de changer de compte.

## Addendum — inspection de la preview fournie

URL inspectée le 03/12/2026 : `https://julaba-app.dev-dtdi.ansut.ci/`. La page
d'accueil et l'introduction sont accessibles. La connexion grand public demande
un numéro puis une validation ; aucun numéro n'a été soumis, aucun SMS/OTP
déclenché.

### Connexions et consultation BO

| Profil fourni (sans identifiant) | Étapes et résultat observé | Limites |
|---|---|---|
| Direction Générale | Connexion réussie à `/backoffice/login`, profil confirmé `admin_general`; consultation du tableau de bord, acteurs, supervision, support et profil; déconnexion réussie. | Aucune action de création, validation, gel, annulation ou suppression exécutée. |
| Gestionnaire de zone | Connexion réussie; profil « Gestionnaire de Zone »; accès au tableau de bord et à la liste Acteurs; liste limitée à 1 fiche, son propre profil. | Aucune opération métier ni comparaison SQL; le tableau indique « Vue nationale ». |
| Opérateur terrain | Connexion réussie; profil affiché « Analyste / Observateur » (consultation/analyse), et non « Opérateur Terrain »; la liste affiche les 8 acteurs disponibles, y compris d'autres rôles. | Portée d'accès à confirmer. Aucune ouverture/export de la liste complète, mutation, ni vérification API/SQL effectuée. |
| Admin Général (autre compte communiqué) | Une tentative unique a échoué : HTTP 401, message « Identifiant ou mot de passe incorrect », avertissement `[BOLogin] login failed`. | Pas de nouvel essai pour éviter un verrouillage. |

Les connexions BO ont modifié l'état de session et peuvent avoir généré des
traces d'authentification ; ces effets serveur n'ont pas été vérifiés. Aucune
création ou modification métier n'a été faite. Les sessions ont été déconnectées
et les identifiants préremplis effacés du navigateur.

### Données métier observées en lecture seule

- **Acteurs :** la fiche du compte explicitement fourni comme « en attente »
  apparaît **Actif** dans la liste et dans sa fiche, avec 0 transaction et un
  score de complétion de 33 %. Cela contredit l'état de test annoncé et bloque
  la validation du parcours DG. Aucun statut n'a été changé. Gravité **haute
  pour la recette** (cause/état source à confirmer en base).
- **Agrégats acteurs :** vue Direction affiche 8 acteurs, 8 actifs et 0 en
  attente ; catégories visibles : 1 marchand, 0 producteur, 0 coopérative,
  2 identificateurs, 1 institution, 4 admins. La liste de l'opérateur montre
  également 8 acteurs, alors que ses compteurs par catégorie sont tous à 0 et
  son aperçu indique 8 actifs. À vérifier par rôle et par SQL. Gravité
  **moyenne** (fiabilité du pilotage et portée de consultation).
- **Supervision :** période « Aujourd'hui » = 0 transaction; « 7 derniers
  jours » = 4 ventes validées, total affiché 36 250 FCFA (cohérent avec les
  quatre montants listés). Pour les transactions consultées, la région est
  « Non renseignée »; le détail consulté indique aussi téléphone, canal,
  connexion et appareil non renseignés. Gravité **moyenne** pour la qualité
  des rapports et la traçabilité, à confirmer en base.
- **Support :** service actif, 3 contacts, 4 FAQ visibles, 0 ticket nouveau /
  en traitement. Consultation des onglets Tickets, Contacts et FAQ seulement;
  « Simuler », les bascules et contrôles d'édition n'ont pas été activés.

### Logs navigateur et limites de vérification

- La console signale plusieurs réponses HTTP **403** sur des ressources non
  identifiées. `[WalletContext] Erreur chargement keiwa: Accès refusé. Rôle
  requis: marchand, producteur, cooperateur` est compatible avec un refus pour
  un rôle BO; les autres 403 ne sont pas attribuables sans logs serveur.
- Sur la liste et la fiche acteur, erreur `TypeError: Failed to construct
  'URL': Invalid URL` dans le code des flags/fiche. Le contenu finit par
  s'afficher, mais une `pageError` est présente. Gravité **moyenne** (défaut
  non bloquant sur les vues consultées).
- Pas de journaux applicatifs/serveur, métriques HTTP, durées par requête ni
  accès PostgreSQL distant. Les contrôles de base, relations et timestamps
  demandés ne peuvent donc pas être affirmés pour cette preview.
- La base derrière la preview n'est pas confirmée comme jetable et isolée :
  aucune mutation métier, création de compte, action destructive ou émission
  SMS n'a été tentée. Il faut confirmer cette isolation et fournir les accès
  logs/DB avant d'exécuter les parcours avec écritures.

## Résultat et périmètre réellement exécuté

**Résultat automatisé : PASS — 79 suites, 402 tests réussis, 0 échec, 0 test en attente.**

La suite `backend` a été exécutée contre PostgreSQL `julaba_test` sur
`127.0.0.1:55432`. Le propriétaire a confirmé que cette base était jetable et
pouvait être supprimée/recréée. Le `globalSetup` l'a donc réinitialisée avant
chaque exécution complète. Aucun compte réel, aucune API de production et
aucune autre base n'ont été utilisés. Les acteurs sont des fixtures synthétiques
créées par les tests, par HTTP ou directement dans cette base.

Le rapport JSON Jest indique `success: true` et un code de retour Jest nul. Le
wrapper local qui a affiché ce rapport a ensuite renvoyé un code non nul à cause
d'une erreur dans son propre calcul de statut (`code || 1`) ; ce statut ne vient
pas de Jest.

La preuve automatisée porte sur les tests d'intégration NestJS/API et leurs
assertions SQL directes (`DataSource.query`). La preview a depuis été consultée
avec trois rôles BO, sans actions métier en écriture. **Ce n'est toujours pas
une recette exhaustive dans le navigateur** : les rôles marchands, producteurs,
coopératrice et identificateur ne sont pas connectés; les créations, transitions
et opérations d'argent n'ont pas été jouées. Les tests ne fournissent pas de
mesure de latence par requête.

| DoD | Résultat | Preuve |
|---|---|---|
| Exécuter tous les tests d'invariants sur PostgreSQL de test | ✅ | 79 suites / 402 tests ; sortie Jest JSON : 0 échec, 0 attente |
| Vérifier les réponses HTTP, les statuts et les invariants SQL prévus par les tests | ✅ | assertions Supertest et lectures SQL dans les suites citées ci-dessous |
| Créer de nouveaux comptes/acteurs sur la preview | Non fait | aucune création ; la base distante n'est pas confirmée jetable |
| Connexion et consultation navigateur | ✅ partiel | trois profils BO connectés; un autre compte BO communiqué a échoué HTTP 401; aucun rôle marchand/producteur connecté |
| Parcourir chaque écran et action de chaque rôle | Non terminé | vues BO en lecture seulement; parcours métier et rôles grand public non joués |
| Vérifier les temps de réponse par action | Non testé | aucune mesure/télémétrie de latence par route dans les tests exécutés |
| Audit global de toutes les lignes après exécution | Non fait | les vérifications SQL sont celles des scénarios ; aucun balayage global doublons/FK/timestamps n'est fourni par la suite |

## Résultats par rôle

Le tableau ci-dessous décrit uniquement les assertions des tests backend
automatisés. La partie navigateur avec comptes fournis est documentée dans
l'addendum précédent. Aucun compte n'a été créé sur la preview.

| Rôle / parcours | Étapes et résultats attendus → observés | Comptes et données utilisés | Vérifications PostgreSQL et résultat |
|---|---|---|---|
| **Administrateur / back-office** | Création/activation de comptes BO et d'acteurs ; refus de connexion avant activation ; contrôle des permissions, escalade, suspension et suppression ; opérations wallet et journalisation ; groupes/territoires, analytics, audit institution, communications et tâches planifiées. Les routes autorisées/refusées renvoient les statuts attendus (notamment 200/201, 400, 401, 403 ou erreurs contrôlées) : assertions réussies. | Comptes synthétiques `super_admin`, `admin_general`, `admin_national`, `gestionnaire_zone`, `operateur_terrain`, institution et marchands ; dossiers, wallets, zones, marchés et permissions de test. | Statuts/roles relus après mutations ; permissions et isolation contrôlées ; auteurs, montants, motifs, soldes et timestamps des écritures wallet/audit vérifiés ; activation à usage unique et absence de secret dans les réponses vérifiées. Suites `p0-activation-backoffice`, `bo0-*`, `bo1-*`, `dge-*`, `argent-agregats-administrateur`, `blocage-wallet-admin`, `bo-communication-send-bulk`, `bo-cron-toggle-reel`. |
| **Agent terrain — identificateur** | Soumission/idempotence des dossiers, consultations/listes, transitions de statut, validation réservée aux rôles habilités, contrôle des zones et mutations. Les refus hors périmètre et transitions interdites sont attendus ; les validations autorisées sont acceptées : assertions réussies. | Utilisateurs/dossiers synthétiques ; zones A/B ; mocks d'envoi SMS dans les tests qui vérifient les notifications. | Statuts avant/après, propriétaire et zone du dossier, absence d'audit/SMS lors d'un refus et présence de l'audit lors d'une validation autorisée vérifiés. Suites `ident-01`, `ident-02`, `ident-05`, `ident-09`, `ident-10`, `ident-11`, `mutation-zone-reaffectation`. |
| **Autres rôles terrain** | Permissions et portée d'`operateur_terrain` et `gestionnaire_zone` vérifiées sur les actions administratives et dossiers ; accès hors zone refusé. Assertions réussies. | Fixtures synthétiques par rôle et zone. | Rôle/statut inchangés après refus ; les lectures/écritures scindées par zone et traces d'audit sont vérifiées par SQL dans les suites IDENT/DGE. | 
| **Marchand détaillant** | Vente, annulation/idempotence, stock, dépenses, clôture, dettes, alertes et fidélité couverts au niveau API/invariant. Les rejoués ne doivent pas doubler les écritures ; l'annulation doit rétablir le stock ; assertions réussies. | Comptes marchands de test, clients, produits, transactions, mouvements, crédits et événements de fidélité synthétiques. | Solde/stock/ledger, mouvements, montants et idempotence vérifiés par requêtes SQL. Suites `i1-i3-atomicite-stock`, `i2-idempotence-vente`, `annulation-remise-stock`, `cai-*`, `caisse-fond-declare`, `argent-*`, `dep-*`, `stk-*`, `fidelite-cycle`. |
| **Marchand grossiste** | Négociation, réservation de stock, commande et parcours de paiement Keiwa testés par API/intégration en utilisant des rôles marchands. Assertions réussies. | Marchands, vendeurs/acheteurs, publications et commandes synthétiques. | Liens commande-publication-acteurs, transitions et mouvements wallet/idempotence contrôlés dans les suites `commande-negociation-lien`, `negociation-reservation-stock`, `recouv-01-parcours-trois-marches`, `keiwa-paiement-commande`. |
| **Marchand semi-grossiste** | Les invariants marchands et plusieurs scénarios de marché/commande sont couverts au niveau API. **Aucune contre-recette UI distincte du sous-profil semi-grossiste n'a été jouée.** | Fixtures marchandes génériques ; aucun compte réel ni compte explicitement connecté à une session UI par sous-profil. | Assertions relationnelles et financières des scénarios correspondants réussies ; la différence détaillant/semi-grossiste n'est pas prouvée visuellement ni par un parcours de connexion séparé. |
| **Producteur** | Déclaration/états/quantités, conditions de vente, publication, revenus encaissés et suppression de données orphelines couverts par des tests d'intégration. Assertions réussies. | Producteurs, récoltes, publications, commandes et acheteurs synthétiques. | Auteur et relation de publication, quantités, statuts, revenus et suppressions attendues vérifiés en base. Suites `prod-02-03-etats-quantites`, `prod-05-revenus-encaisses`, `prod-06-conditions-vente`, `prod-09-publication-plafond-recolte`, `prod-12-revenus-orphelin-supprime`, `publication-authorship`. |

## Logs, statuts, intégrité et temps

- **Aucun test Jest en échec** dans le rapport final : 402/402. Ce résultat
  confirme les invariants exercés, pas l'absence de tout défaut non couvert.
- Le log de la suite finale, lancée avec `--silent`, contient **79 avertissements
  Node/`pg`** sur `client.query()` appelé pendant qu'un autre query est en
  cours. Aucun échec associé n'est constaté. Gravité **faible** ; rechercher
  l'origine dans le harnais et corriger l'ordonnancement/await pour éviter une
  incompatibilité avec `pg` 9.
- La capture exploratoire non silencieuse a montré des erreurs applicatives
  **déclenchées volontairement par des scénarios négatifs** : contrainte
  `force_fail_test` (`23514`) pendant les tests de rollback stock/wallet, et
  table `audit_logs` renommée temporairement (erreur `42P01`) afin de vérifier
  l'atomicité d'une opération wallet. Les tests correspondants passent et
  vérifient le rollback, le solde inchangé et l'absence d'écriture partielle :
  ce ne sont pas des anomalies de production.
- Des logs `Configuration ANSUT manquante` ont été observés dans la capture
  exploratoire. Aucun SMS réel n'a été envoyé ; les tests qui doivent vérifier
  le contenu/remise SMS utilisent des doubles/stubs. L'intégration opérateur
  SMS demeure non recettée.
- Le test `schema-ledger-sans-migration` passe dans la suite finale, y compris
  ses vérifications de schéma/ledger et sa détection des tables SQL requises.
- Les tests vérifient certains doublons/idempotences, clés d'auteur, statuts,
  relations, timestamps et écritures financières par scénario. Ils ne font
  **pas** un contrôle exhaustif de toutes les tables après la suite.
- Aucun temps de réponse HTTP par parcours n'est mesuré ; aucun seuil de
  performance ne peut donc être déclaré conforme ou non conforme.

## Anomalies et suites à donner

| Gravité | Constat / impact | Recommandation |
|---|---|---|
| Faible | 79 avertissements `pg` sur appels concurrents à `Client.query()` ; risque de compatibilité future du harnais. | Localiser l'appel non attendu et sérialiser/await les requêtes ; vérifier la disparition du warning lors d'une exécution ciblée. |
| Moyenne — couverture | SMS de production non testé : configuration ANSUT absente dans l'environnement local ; aucun SMS réel délivré. | Recetter contre un fournisseur/sandbox SMS contrôlé, avec comptes et numéros dédiés, sans divulguer le PIN hors canal autorisé. |
| Élevée — couverture | Aucun parcours navigateur/login réel pour administrateur, agent et acteurs ; le fallback synthétique n'établit que le comportement API/DB. | Fournir les URLs frontend/API de test et un jeu de comptes dédié, ou approuver une recette UI locale sur une base recette distincte et jetable. |
| Moyenne — couverture | Pas de mesure de latence HTTP ni de balayage global d'intégrité après scénario. | Ajouter à la recette runtime des mesures par action et des requêtes d'audit ciblées doublons/FK/statuts/timestamps ; définir les seuils attendus. |
| Moyenne — couverture | Les sous-profils grossiste et semi-grossiste ne sont pas recettés séparément dans l'UI. | Rejouer les mêmes étapes de marché/commande avec un compte marchand de chaque sous-profil et comparer les permissions/écrans. |

## Limites / prochaine étape

La procédure de recette UI du dépôt peut supprimer/recréer une autre base
(`julaba_recette`) ; cette base n'a pas été utilisée car l'autorisation portait
uniquement sur `julaba_test`. Pour terminer l'audit demandé, il faut une URL
frontend et API exclusivement de test, l'accès aux parcours par comptes de test
(secrets configurés localement, jamais dans le dépôt), et une confirmation
distincte pour la base jetable réellement ciblée par la recette runtime. Le
parcours vocal Sherpa/ONNX requiert en plus un appareil Android ; il n'est pas
couvert par les tests navigateur/API.
