# AUDIT COMPLET — JULABA — 10/12/2026

> **Lecture seule.** Aucun code corrigé, aucune PR ouverte, aucun déploiement.
> Périmètre : tout le dépôt (front, back, base, 3 rôles, voix, argent, stock,
> sécurité, tests, docs). Chaque affirmation porte sa preuve `fichier:ligne`
> et un statut : **PROUVÉ** (reproduit ou calcul déterministe), **CONSTATÉ**
> (lu dans le code), **SUSPECTÉ** (à confirmer sur base/appareil réel).
> Rapport précédent conservé : `audit-tantie-merchant.md` (score 52/100).

---

## 0. Résumé exécutif

**Ce qui tient.**
- `npm run check` : **6 verts / 0 rouge** (typecheck front, typecheck back,
  lint, knip, jscpd, jest unitaires). Exit 0.
- Secrets de production : fail-fast au boot (`backend/src/main.ts:120`).
- CORS en liste blanche, pas de `*` (`main.ts:179-185`, avec
  `Allow-Credentials: true`) ; commentaire du code : ce n'est pas une barrière
  de sécurité, la vraie barrière reste le JWT.
- Le PIN n'est jamais renvoyé par l'API (`auth.controller.ts`), y compris
  pour les réinitialisations.
- `POST /caisse/vente` : transaction SQL, idempotence, rattrapage `23505`,
  restitution de stock (`caisse-rest.controller.ts`). C'est bien le seul
  chemin de vente ; `POST /caisse/transactions` refuse `type=vente`.
- Wallets : verrous `pessimistic_write`, plafonds, transitions conditionnelles.

**Ce qui ne tient pas.**
1. **P0 — Le solde du wallet peut devenir `NaN`** avec un montant non
   numérique sur `retrait-mobile` / `recharge-mobile`.
2. **P0 — La vente vocale d'un produit inconnu ou créé à la voix est
   bloquée** : le client crée l'article à `stock: 0`, le serveur refuse toute
   quantité `> 0`. C'est le cœur de la promesse « marchande qui ne lit pas ».
3. **P0 — VOICE-01 est cassé** : `hooks/useVoiceCore.ts` (fichier figé),
   `services/audioManager.ts` et `contexts/AppContext.tsx` divergent de
   l'empreinte de référence `3917bb7`. Garde `test:voix-trace-source` rouge.
4. **P0 — `verify` n'est plus un filet fiable** : **27 rouges non déclarés**
   (145 verts / 28 rouges sur 173), dont `test:i18n-empreintes-argent`
   (« un comportement a changé ») et 5 gardes de la vente vocale.
5. **P0 — Le défaut signalé** (« 3 alertes stock, pas d'état sur les
   cartes ») : le compteur lit `/stocks` (produits supprimés inclus), les
   cartes lisent `/caisse/produits` (actifs seulement). Reproduit.
6. **P1** — idempotence de vente optionnelle ; mot de passe acteur `0000` ;
   republication qui réinitialise le stock ; `DbInit` qui avale les échecs
   des tables d'argent ; index `caisse_transactions` manquant.
7. **P2** — dette de charte (4 246 hex, +6), i18n (262 phrases en dur),
   doc de pilotage fausse (`frontend_src`, 132/173 maillons, 44/43 `test:ci`,
   3/1 rouges), timestamps de migration en doublon, 170 fichiers > 300 lignes.

---

## 1. Défaut signalé : « 3 alertes stock, pas d'état dans la carte »

### Symptôme
L'en-tête de « Mes produits » affiche « 3 alertes », mais aucune carte
produit ne porte d'état d'alerte correspondant.

### Cause racine n°1 (PROUVÉ) — deux sources pour la même table
Le compteur et les cartes ne lisent pas la même requête :

| Élément | Source | Filtre `actif` |
|---|---|---|
| Compteur `alertesTotal` | `GET /stocks` → `stockCtx.stock` | **AUCUN** (`stocks-rest.controller.ts:94`) |
| Cartes (`stocks`) | `GET /caisse/produits` → `products` | **`actif = true`** (`caisse-rest.controller.ts:1026`) |

`DELETE /caisse/produits/:id` ne supprime pas : il pose `actif = false`
(`caisse-rest.controller.ts:1106-1113`). Le produit disparaît donc des cartes,
mais **reste** dans `/stocks`, donc dans `construireAlertesStock` :

- `GestionStock.tsx:295-317` : les cartes viennent de `products`.
- `GestionStock.tsx:464` : `construireAlertesStock(stockCtx.stock)`.
- `StockContext.tsx:64-90` : `normalize()` ne filtre pas `actif`.

**Reproduction déterministe** (3 produits supprimés encore renvoyés par
`/stocks` : 1 à 0, 1 à 3, 1 à 40, seuil 10) :

```
rupture-a (rupture) · stock-bas-b (stock-bas) · surstock (global)
total = 3
```

→ **3 alertes au compteur, 0 carte.** C'est exactement le symptôme.

### Cause racine n°2 (CONSTATÉ) — des alertes sans état de carte possible
Même sans produit supprimé, `construireAlertesStock` produit des alertes qui
n'ont **aucun** équivalent visuel sur une carte :

- `peremption` (`alertesStock.utils.ts:129-137`) : la carte `SwipeableCard`
  ne reçoit pas `datePeremption` (l'interface `Stock` de `GestionStock.tsx`
  ne le porte pas). Une date proche incrémente le compteur, aucune carte ne
  l'affiche.
- `valeur-elevee` (`:139-151`) : alerte **globale** (valeur totale du stock),
  pas rattachée à un produit.
- `surstock` (`:158-170`) : alerte **globale** (`nbProduits`), alors que la
  carte n'a reçu un état « ↑ Surstock » que par un correctif **non commité**
  (voir ci-dessous).

### Cause racine n°3 (CONSTATÉ) — seuils et bornes incohérents
- Seuil par défaut : `SEUIL_DEFAUT_ALERTE = 5` (`alertesStock.utils.ts:74`),
  carte `|| 5` (`GestionStock.tsx:303`), **backend `/stocks` `|| 10`**
  (`stocks-rest.controller.ts` mapping). Un produit à seuil 0/absent peut donc
  être « alerte » côté compteur et « en stock » côté carte.
- Borne : les alertes testent `q <= seuil` (`alertesStock.utils.ts:107`) ;
  le KPI et le filtre testent `q < seuil` (`GestionStock.tsx:440,456`). Un
  produit **exactement au seuil** est en alerte mais pas « Stock faible ».
- Le filtre « Stock faible » (`activeKPI === 'alerts'` → `q < threshold`)
  **exclut le surstock** et ne vérifie pas `stockTracked`.

### État du correctif en cours
Un correctif **non commité** existe dans `GestionStock.tsx` (état
« ↑ Surstock », bordure/pulse orange, `isLow` corrigé en `q > 0 && q <= seuil`).
Il ne peut pas suffire : il ne règle pas la source (`/stocks` vs
`/caisse/produits`) ni les alertes `peremption` / `valeur-elevee`.

### Correctif recommandé (à arbitrer, non appliqué)
1. **Une seule liste pour compter et afficher.** Compter les alertes sur les
   `stocks` affichés (issus de `products`, actifs), pas sur `stockCtx.stock`.
2. **Filtrer `actif = true`** dans `GET /stocks` (branche marchand), pour que
   la page Alertes et le réapprovisionnement ne voient pas des produits
   supprimés.
3. **Décider** : soit la carte expose `peremption` (lui passer la date), soit
   le compteur « Mes produits » ne compte que les états de carte
   (`rupture` + `stock-bas` + `surstock`), et `peremption`/`valeur-elevee`
   restent sur la page Alertes.
4. **Un seul seuil par défaut** (5 ou 10, pas les deux) et **une seule borne**
   (`<=` partout).

---

## 2. P0 — à corriger avant tout nouveau lot

### P0-1. Le solde du wallet peut devenir `NaN` (argent faux) — PROUVÉ
- `wallets.controller.ts:56-57` (`recharge-mobile`) et `:117-118`
  (`retrait-mobile`) : `const montantInt = Math.round(body.montant);`
  puis `if (montantInt < 200) throw`.
- `wallets.service.ts:197` : `if (montant <= 0) throw`.
- `wallets.service.ts:220` : `wallet.solde = Number(wallet.solde) - Number(montant);`

Calcul déterministe (exécuté) :

```
montant = undefined -> Math.round = NaN | NaN < 200 = false | NaN <= 0 = false
                     | 100000 < NaN = false | solde 1000 - NaN = NaN
montant = "abc"     -> idem NaN
```

Toutes les gardes sont fausses pour `NaN` ; `debitWallet` est bien appelé
(`wallets.controller.ts:133-137`) ; le `NaN` est persisté dans une colonne
`numeric` (Postgres l'accepte). **Tout le portefeuille devient illisible.**

*Limite* : non exécuté contre une base (lecture seule). La logique JS, elle,
est prouvée. Aucun test ne couvre `retraitMobile`/`rechargeMobile`.
**Correctif en une phrase** : `if (!Number.isFinite(montantInt) || montantInt < 200) throw`,
et la même garde dans `debitWallet` / `creditWallet`.

### P0-2. La vente vocale d'un produit inconnu ou créé à la voix est bloquée — CONSTATÉ + gardes rouges
Le parcours « je dis un produit, Tantie le crée, je vends » ne peut pas
aboutir :
- `vendreVocalUnifie.ts:215-220` : produit inconnu → `notifierAjoutPanier`
  + `speak` + **`return`** (aucune ligne de panier).
- `MicroVenteCaisse.tsx:917` : `addProduct({ …, stock: 0 })`.
- `POSCaisse.tsx:361,427` : création / adoption à `stock: 0`.
- `CaisseContext.tsx:980` : `product.stock === null ? null : (product.stock || 0)`
  → un `0` explicite reste `0` (stock **suivi** à zéro, pas « inconnu »).
- `caisse-rest.controller.ts:895-898` : `l.qte > stock` → `ConflictException`
  « Stock insuffisant… ».

Conséquence : la marchande a la marchandise en main, l'application lui
répond qu'elle n'en a pas, **au moment d'encaisser**. Les gardes
`test:vendre-unifie-unite` (« une ligne libre attendue 1, obtenue 0 »),
`test:vente-sans-prix`, `test:prix-unitaire` et `test:prix-ambigu` sont rouges.

**Correctif en une phrase** : créer/adopter à `stock: null` (« non suivi »)
au lieu de `0`, ou demander la quantité en une question ; et réconcilier la
garde serveur « hors stock » (commit `5f7592fa`) avec ce parcours.

### P0-3. VOICE-01 cassé : fichiers figés modifiés, empreintes argent changées — PROUVÉ
- `test:voix-trace-source` rouge : `hooks/useVoiceCore.ts`,
  `services/audioManager.ts` et `contexts/AppContext.tsx` diffèrent de la
  référence `3917bb7` (« sans ses lignes de journal, identique à 3917bb7 »).
- `useVoiceCore.ts` est l'un des 4 fichiers **figés VOICE-01** ; il a été
  modifié par le commit `b4e6db0a` (« ajouter un repli vocal Piper et
  navigateur ») sans régénération d'empreinte — geste réservé au propriétaire.
- `test:i18n-empreintes-argent` rouge : `intentLocal` et `vendreVocal`
  ont une empreinte différente de la base — « **un comportement a changé** ».

**Impact** : la garantie « ces fichiers ne bougent pas » est tombée, et un
changement de comportement d'argent a été détecté sans être traité.
**Correctif en une phrase** : arbitrer — soit revenir sur les 3 diffs, soit
régénérer les empreintes (action propriétaire) en documentant le changement.

### P0-4. `verify` n'est plus un filet fiable : 27 rouges non déclarés — PROUVÉ
- `npm run verify` → **145 verts / 28 rouges / 173**, exit 1.
- `verify-tout.mjs:65` ne connaît **qu'un** rouge (`test:garde-argent`).
- `CLAUDE.md` en annonce **3** ; c'est déjà faux.
- Les 27 non déclarés incluent des gardes d'argent et de voix :
  `i18n-empreintes-argent`, `voix-trace`, `voix-trace-source`,
  `voix-connexion-lot-a`, `vente-sans-prix`, `vente-sans-silence`,
  `prix-unitaire`, `prix-ambigu`, `vendre-unifie-unite`,
  `vente-hors-ligne-statut`, `cai07-un-seul-compris`, `jargon`,
  `auth-charte`, `charte-globale`, `i18n-source`, `i18n-locales`,
  `accueil-une-sortie`, `entree-unique`, `entree-numero-voix`,
  `parole-entree`, `micro-niveau-parole`, `verrou-connexion`,
  `enum-check-phone`, `warn-dev`, `fusion-panier`, `preselection-vente`,
  `prix-catalogue`.
- Au moins deux sont **antérieurs au dernier commit** (confirmés sur `HEAD~1` :
  `vente-sans-prix`, `cai07-un-seul-compris`) ; d'autres sont liés aux commits
  voix récents (`voix-trace-source`, `i18n-empreintes-argent`).

**Correctif en une phrase** : rétablir une base honnête (lister les rouges
réellement connus), puis traiter en priorité argent + voix ; ne pas laisser
27 rouges dormir sous un « 3 connus ».

### P0-5. Le défaut stock signalé
Voir section 1. Cause prouvée, correctif non appliqué.

---

## 3. P1 — risque réel

### P1-1. Idempotence de vente optionnelle — CONSTATÉ
`caisse-rest.controller.ts:735` : `const idemKey = body.idempotency_key || null;`
`transactionExistante(null)` renvoie `null` (`:659-661`) → aucune
déduplication. Le front envoie toujours une clé, mais **le contrat serveur ne
l'exige pas**, contrairement à `POST /caisse/transactions` (`:287`).
Un client qui omet la clé et rejoue hors-ligne = **vente comptée deux fois**
et **stock décrémenté deux fois**.
**Correctif** : exiger la clé (400 si absente), comme `/transactions`.

### P1-2. Mot de passe acteur par défaut `0000` (BO `123456`) — CONSTATÉ
`auth.service.ts:42-43` ; appliqué à l'inscription (`auth.controller.ts:76`)
et à une seconde route (`:790`). Quiconque connaît le numéro peut se connecter
avec `0000` avant que la marchande ne change son mot de passe, puis le changer.
Les tests s'appuient sur ce `0000` (`i2-idempotence-vente.spec.ts:54-58`).
**Correctif** : mot de passe aléatoire remis par SMS/canal sûr, ou activation
par code ; ne jamais émettre un secret connu.

### P1-3. Republication = stock réinitialisé — CONSTATÉ
`publications-rest.controller.ts:168-183` :
`ON CONFLICT … DO UPDATE SET quantite_disponible = EXCLUDED.quantite_disponible`.
Une productrice qui republie « Riz » avec 50 alors qu'il restait 12 voit son
stock passer à **50** → sur-vente, commandes non honorables.
**Correctif** : sommer le restant, ou refuser la republication et proposer
une mise à jour explicite.

### P1-4. `DbInit` avale les échecs des tables d'argent — CONSTATÉ
`db-init.service.ts` : `try/catch → logger.warn` autour de
`caisse_sessions`/`produits` (`:215`), `bpay_transactions` (`:725`),
`stock_mouvements` (`:421`), etc. Si une table d'argent ne se crée pas,
**le serveur démarre quand même**, et la vente/le retrait répond 500.
**Correctif** : `throw` (fail-fast) pour les tables d'argent, `warn` pour le reste.

### P1-5. `caisse_transactions` sans index `(marchand_id, created_at)` — CONSTATÉ
Seul index : `ux_caisse_tx_idempotency_key` (`BaselineSchema.ts:1090`).
La clôture filtre par `created_at::date` (`caisse-rest.controller.ts:541`),
ce qui empêche même un futur index d'être utilisé. 19 requêtes scannent la
table qui grossit chaque jour.
**Correctif** : index `(marchand_id, created_at)` + prédicat
`created_at >= $2::date AND created_at < $2::date + 1`.

### P1-6. Index d'idempotence global au lieu de `(user_id, idempotency_key)` — CONSTATÉ
`BaselineSchema.ts:1090` / `db-init.service.ts:282-284` :
`UNIQUE (idempotency_key)` seule. La doctrine IDEM-01/02 impose
`(user_id, idempotency_key)`. Risque faible avec des UUID, réel avec des clés
horodatées (`reglement-${id}`, `acompte-${id}`) : le rattrapage `23505`
cherche par `user_id` et peut relancer en 500.
**Correctif** : créer `(user_id, idempotency_key)` **avant** de supprimer
l'ancien index.

### P1-7. `|| 0` sur des montants d'affichage — CONSTATÉ
`MarchandAccueilVoice.tsx:514,528,558` (`stats?.ventes || 0`),
`MarchandModals.tsx:752` (`fondInitial || 0`), `POSCaisse.tsx:1437`
(`p.stock || 0`), `:2013`. Un zéro parfait s'affiche quand la donnée est
inconnue : c'est ACC-03. Le back valide la plupart des montants avant `|| 0`
(`caisse-rest.controller.ts:253-256, 741-754`), mais l'affichage, lui, ment.
**Correctif** : propager `null` et dire « je ne sais pas ».

### P1-8. Le résumé du jour et la clôture sont muets — CONSTATÉ
`MarchandModals.tsx:1087-1200` (`ResumeModal`) : aucun `speak`, marge /
cahier / caisse théorique en `text-xs`, écart en `text-xs` (`:758-762`),
succès/échec de clôture en `toast` (`:601/605`). C'est l'écran où l'argent se
constate, et il est **textuel seulement**.
**Correctif** : bouton « Écouter mon résumé » + lecture auto à l'ouverture,
et parler succès/échec de clôture.

### P1-9. « Stock bas » a deux seuils selon l'écran — CONSTATÉ
`POSCaisse.tsx:815` (`stock < 10`) vs `alertesStock.utils.ts:74` (défaut **5**)
vs `GestionStock.tsx:56` (surstock `> threshold*3`). Un produit à 7 unités
est rouge en caisse et absent des alertes. Deux sens pour la même donnée.
**Correctif** : faire lire le badge caisse par `construireAlertesStock`.

### P1-10. Modales inaccessibles et destructives — CONSTATÉ
`MarchandModals.tsx:54-88` : `BaseModal` sans `role="dialog"`, `aria-modal`,
`aria-labelledby`, sans `Escape`, sans piège de focus ; le backdrop appelle
`onClose` (`:69`) → un tap à côté **jette la saisie**. Idem
`ModalPortal.tsx:32-40` et la confirmation de suppression
(`GestionStock.tsx:1472-1478`, texte seul, sans voix).
**Correctif** : une modale accessible unique (rôle, focus, Échap, backdrop
non destructif) ; confirmation parlée pour les gestes irréversibles.

### P1-11. Contrastes insuffisants sur les surfaces d'argent — SUSPECTÉ
`--caisse-alerte: #D95C4F` (`commerce.css:328`) + texte blanc 12 px
(`POSCaisse.tsx:817,1439`) ≈ 3,7:1 (AA exige 4,5) ; micro blanc sur
`#F68A1F` (`MicroVenteCaisse.tsx:1075`) ≈ 2,4:1 (non-texte exige 3:1).
Ratios **calculés**, non mesurés sur appareil ; aucune garde ne les mesure.
**Correctif** : assombrir les fonds porteurs de texte blanc + garde de ratio.

---

## 4. P2 — dette

| # | Constat | Preuve | Correctif |
|---|---|---|---|
| P2-1 | Charte : 4 246 hex en dur, **+6** vs base | `test:charte-globale` rouge ; `charte-globale` | tokeniser les 6 nouveaux |
| P2-2 | i18n : 262 phrases en dur dans 58 fichiers ; 10 absentes du catalogue ; inventaire 470 vs 466 | `test:i18n-source` rouge | `npm run i18n:inventaire` puis migrer |
| P2-3 | Doc de pilotage fausse : `frontend_src/` (réel `frontend/`), 132 maillons (réel **173**), `test:ci` 44 (réel **43**), 3 rouges connus (réel **1**) | `CLAUDE.md` vs `maillons-verify.json` / `verify-tout.mjs:65` / `package.json` | corriger la doc |
| P2-4 | `garde-argent` compare à `frontend_src/package.json` à `f0c965c` | `ci/garde-argent.mjs:687` ; `PERIMETRE-ARGENT.json` `chaineTestCiGelee.ref=f0c965c` | re-figer (propriétaire) après renommage |
| P2-5 | 3 refus `garde-argent` : périmètre bougé (7/55), `test:ci` diffère, 140 assertions perdues | exécution du 10/12 | arbitrage propriétaire |
| P2-6 | Timestamps de migration en doublon : `1780500000000`, `1780900000000`, `1781100000000`, `1781300000000` | `ls migrations` | renommer (inerte tant que `migrationsRun` OFF) |
| P2-7 | 170 fichiers front > 300 lignes (POSCaisse 2018, GestionStock 1485, MicroVenteCaisse 1255…) | `wc -l` | découper |
| P2-8 | 88 / 171 tests front lisent le source, très peu rendent un composant | `grep readFileSync` | budget vers le comportemental |
| P2-9 | Routes `/marchand`, `/producteur`, `/cooperative` sans garde de rôle front (seul `/backoffice/*` a `ExigerRoleBO`) | `routes.tsx:47-59,111+` | s'appuyer sur l'API (déjà le cas) ; ajouter une garde UX |
| P2-10 | `ValidationPipe` global `forbidNonWhitelisted: false` | `main.ts:280-284` | durcir sur auth/caisse |
| P2-11 | BPay : `BPAY_WEBHOOK_LEGACY` défaut **true** ; `/wallets/public/pay-callback` traite sans secret si `BPAY_WEBHOOK_SECRET` absent (mais re-check `verifierStatut` avant crédit) | `bpay-webhook.securite.ts:206-218,245-256` ; `wallets-public.controller.ts:97-99` | `LEGACY=false` en prod, exiger le secret |
| P2-12 | `mockUsers.ts` dev-only (gardé par `import.meta.env.DEV` via `ProfileSwitcher`) ; pas de fuite prod | `ProfileSwitcher.tsx:72` ; `MenuRolesTest.tsx:57` | RAS |
| P2-13 | `DELETE /produits/:id` renvoie `{success:true}` même si 0 ligne | `caisse-rest.controller.ts:1110-1113` | 404 si `rowCount=0` |
| P2-14 | `datePeremption` absent de la carte `Stock` ; `editForm.datePeremption` remis à `''` à l'ouverture | `GestionStock.tsx` `Stock`/`SwipeableCard` | passer la date, ne pas l'effacer |

---

## 5. Contrôles objectifs (preuves du 10/12/2026)

| Commande | Résultat |
|---|---|
| `npm run check` | **6 verts / 0 rouge / 0 absent**, exit 0 ; `garde-argent` seul informatif rouge |
| `typecheck · frontend` (`tsc -b`) | vert (via `check`) |
| `typecheck · backend` | vert (via `check`) |
| `jest -c jest-unit.config.cjs` | vert (via `check`) — **39** fichiers de spec |
| `npm run verify` | **145 / 173 verts, 28 rouges** (1 connu + **27 non déclarés**), exit 1, 302 s |
| `node ci/garde-argent.mjs` | **3 refus** (périmètre 7 entrés / 55 sortis / 1 reclassé ; `test:ci` ≠ `f0c965c` ; 140 assertions perdues) |
| `jest -c jest-invariants.config.cjs` | **non lancé** (exige un Postgres de test ; règle : pas deux suites en parallèle) — **79** specs existantes |
| `node ci/check-nest-versions.mjs` | vert (`@nestjs` major 11 cohérent) |

Rouges `verify` non déclarés (27) :
`accueil-une-sortie`, `auth-charte`, `cai07-un-seul-compris`, `charte-globale`,
`entree-numero-voix`, `entree-unique`, `enum-check-phone`, `fusion-panier`,
`i18n-empreintes-argent`, `i18n-locales`, `i18n-source`, `jargon`,
`micro-niveau-parole`, `parole-entree`, `preselection-vente`, `prix-ambigu`,
`prix-catalogue`, `prix-unitaire`, `vendre-unifie-unite`,
`vente-hors-ligne-statut`, `vente-sans-prix`, `vente-sans-silence`,
`verrou-connexion`, `voix-connexion-lot-a`, `voix-trace`,
`voix-trace-source`, `warn-dev`.

---

## 6. Ce que je n'ai pas pu vérifier

- **Base réelle de la marchande** : la base locale `julaba_dev` ne contient que
  la table `migrations` ; les données terrain ne sont pas accessibles. Le
  défaut stock est prouvé par le code + un scénario déterministe, pas sur ses
  vraies données.
- **`NaN` persisté en base** : logique JS prouvée, écriture Postgres non
  exécutée (lecture seule).
- **Suites d'invariants** : non lancées (Postgres partagé, règle maison).
- **APK réel** : TTS natif Sherpa, micro, vibrations, contraste au soleil.
- **Ratios de contraste** : calculés, non mesurés sur appareil.
- **Uploads / WebSockets** : surface non auditée en détail.
- **Les 29 identifiants en clair (ALERTE-SEC-01)** : rappelés par `CLAUDE.md`,
  non localisés ici ; `backend/.env` local est **bien ignoré** par git
  (vérifié : `git check-ignore` → `.gitignore:10`), donc pas une fuite de dépôt.

---

## 7. Ordre d'action recommandé

1. **P0-1** wallet `NaN` (deux lignes, argent).
2. **P0-2** vente vocale bloquée (cœur produit) — réconcilier `stock: 0` et la
   garde serveur.
3. **P0-3 / P0-4** rétablir la base `verify` (VOICE-01 + empreintes argent),
   puis traiter les 27 rouges par ordre argent → voix.
4. **P0-5** défaut stock signalé : une seule liste, filtre `actif`, un seuil.
5. **P1** : idempotence exigée, mot de passe `0000`, republication, `DbInit`
   fail-fast, index `caisse_transactions`.
6. **P2** : doc de pilotage, charte/i18n, timestamps, découpage.

> Rappel : les quatre refigeages (`test-voix-trace-source --regenerer`,
> `empreintesArgent --calculer`, `garde-argent --figer-perimetre`,
> `--figer-gardes`) sont **réservés au propriétaire**. Aucun correctif de ce
> rapport ne les déclenche sans son arbitrage.
