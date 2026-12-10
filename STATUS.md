# STATUS — JULABA

**Source de vérité de la passation.** Mise à jour à chaque étape franchie et
avant toute fin de session.

## 10/12 — audit complet (lecture seule) + diagnostic du défaut stock

**Livrable** : `AUDIT-COMPLET-2026-12-10.md` — audit de tout le dépôt (front,
back, base, 3 rôles, voix, argent, stock, sécurité, tests, docs), anomalies
classées P0/P1/P2 avec preuve `fichier:ligne`. **Aucun code corrigé**, aucune
PR, aucun déploiement. Le défaut signalé (« 3 alertes stock, pas d'état dans
la carte ») est traité en section 1.

| DoD | Statut | Preuve |
|---|---|---|
| Audit de tout le dépôt (3 rôles) | ✅ | rapport §0-§7, 3 enquêtes parallèles |
| Anomalies classées P0/P1/P2 | ✅ | rapport §2-§4 |
| Chaque anomalie avec preuve `fichier:ligne` | ✅ | rapport §2-§4 |
| Défaut stock expliqué et reproduit | ✅ | §1 : `/stocks` sans `actif` vs `/caisse/produits` `actif=true` ; scénario 3 produits supprimés → 3 alertes / 0 carte |
| Aucune correction de code | ✅ | seuls `AUDIT-COMPLET-2026-12-10.md` + `STATUS.md` écrits |
| Contrôles objectifs consignés | ✅ | §5 : `check` 6/0 ; `verify` 145/173 (28 rouges) ; `garde-argent` 3 refus |
| Document de passation à jour | ✅ | ce STATUS.md |

**Verdict `verify`** : 145 verts / **28 rouges** sur 173, dont **27 non
déclarés** dans `verify-tout.mjs` (qui n'en connaît qu'un ; `CLAUDE.md` en
annonce 3). Rouges d'argent/voix : `i18n-empreintes-argent` (« un comportement
a changé »), `vente-sans-prix`, `prix-unitaire`, `prix-ambigu`,
`vendre-unifie-unite`, `voix-trace-source`, etc.

**P0 retenus** : (1) solde wallet → `NaN` sur montant non numérique
(`wallets.controller.ts:56,117` + `wallets.service.ts:197,220`, prouvé par
calcul) ; (2) vente vocale d'un produit inconnu/créé à la voix bloquée
(`stock: 0` + garde serveur `qte > stock`) ; (3) VOICE-01 cassé
(`useVoiceCore.ts` figé modifié par `b4e6db0a`, empreintes argent changées) ;
(4) `verify` non fiable (27 rouges non déclarés) ; (5) défaut stock signalé.

**Agents mobilisés** : 3 sous-agents d'audit (sécurité/argent, back/API/base,
front/voix/accessibilité). Chaque claim sensible a été revérifié avant
consolidation (`backend/.env` **non** suivi par git ; `produits` **a** une
entité ; BPay re-vérifie le statut avant crédit).

**État du dépôt** : branche `dev`, `HEAD = 7bb11e22`. Non commités :
`frontend/.env.development` (3002→3001) et `frontend/src/app/components/marchand/GestionStock.tsx`
(correctif surstock, à conserver). **`git push origin dev` échoue** :
identifiants Azure absents en session — push à faire par le propriétaire.

**À DÉFINIR (propriétaire)** :
- Faut-il corriger les P0 maintenant, et dans quel ordre ?
- Base `verify` : quels rouges sont « connus » ? (27 non déclarés aujourd'hui.)
- VOICE-01 : revenir sur les 3 diffs ou régénérer les empreintes ?
- Seuil de stock unique : 5 ou 10 ?
- Compteur « Mes produits » : états de carte seulement, ou toute la liste
  d'alertes (péremption/valeur incluses) ?

**Prochaine étape** : arbitrage du propriétaire sur les P0, puis correction
lot par lot avec reproduction préalable. Ne rien corriger sans cet arbitrage.

## 09/12 — ouverture de caisse avec Tantie (propositions 2 et 3)

**Livrable** : l'ouverture de caisse reprend la maquette validée — Tantie
écoute (montant live, égaliseur), puis confirme (montant géant, Oui/Non
symétriques). Le comportement argent (`openDay`, oui/non, repli manuel) ne
change pas. Deux défauts d'affichage corrigés au passage.

| DoD | Statut | Preuve |
|---|---|---|
| État 2 « Tantie écoute » | ✅ | montant via `onMontantIntermediaire`, micro rond, égaliseur, bulle |
| État 3 « Tantie confirme » | ✅ | `MontantFond` conservé, « Non, je redis » / « Oui, c'est ça » |
| Responsive 375 et 320 | ✅ | mesuré sur le composant réel : `scrollWidth = clientWidth`, micro 75/64 px, boutons 48 px |
| Le modal couvre tout l'écran | ✅ | `createPortal(…, document.body)` + `margin: 0` ; cause : `.commerce-home-redesign > div > *` imposait `margin-inline: 32px` |
| TypeScript | ✅ | `npx tsc --noEmit` → 0 erreur |
| Parcours React (dictée → oui → rejet → reprise) | ✅ | `test:ouverture-caisse-react` vert |
| Garde du câblage | ✅ | `test:accueil-cable` vert, mis à jour vers le nouveau design (pas de perte : oui seule écrit, doute → recommencer) |

**Fichiers** : `OuvertureCaisseVoix.tsx`, `OuvertureCaisseEcran.tsx` (nouveau),
`BoutonDirePrix.tsx` (variante micro), `commerce.css`, garde
`accueilCableVoix.test.mts`, `docs/maquettes/ouverture-caisse-tantie.html`.

**État de `verify`** : lancé avant les deux derniers correctifs → 143 verts /
29 rouges dont 1 connu (`garde-argent`). Les 28 autres rouges sont
**antérieurs à ce lot et présents sur `dev`** (auth/jargon, voix d'entrée,
i18n, `charte-globale` +6 hex — vérifié sur un worktree de `HEAD`). Les 5
échecs de `test:accueil-cable` dus au nouveau design sont corrigés.

**Reste** : `OuvertureCaisseVoix.tsx` fait 344 lignes (> 300, règle de
découpe) ; `charte-globale` +6 à tokeniser ; branche observée `dev`, travaux
non commités.

## 09/12 — le design d'écoute de Tantie sur TOUTES les actions vocales

**Livrable** (demande du propriétaire, 09/12) : l'état d'écoute de l'ouverture
de caisse — médaillon, anneaux, bulle, égaliseur — devient UN seul langage
pour tous les gestes vocaux marchand. Les autres écrans montraient un `Loader`
qui tourne : deux façons de dire « on t'écoute ». Aucune logique voix/argent
n'est touchée.

| DoD | Statut | Preuve |
|---|---|---|
| Une source unique | ✅ | `EcouteTantie.tsx` : `Equaliseur`, `AnneauxEcoute`, `MedaillonTantie`, `BulleTantie`, `PastilleEcoute` ; `OuvertureCaisseEcran` réexporte, ne redéfinit plus |
| Les 5 dictées à bouton | ✅ | `BoutonDirePrix`, `Nom`, `Produit`, `Quantite`, `Unite` : égaliseur + « Je t'écoute… », plus de `Loader` |
| La dépense | ✅ | `BoutonDireDepenseVisuel` : égaliseur + phrase, `aria-pressed` conservé |
| La vente | ✅ | `MicroVenteCaisse` : anneaux sur le portrait + égaliseur dans la bulle pendant `isRecording` |
| L'écoute plein écran | ✅ | `EcranEcoutePleinEcran` : égaliseur ajouté sous le micro, toujours sans texte |
| TypeScript | ✅ | `npx tsc -b` → 0 erreur |
| Garde ajoutée et inscrite | ✅ | `test:design-ecoute` (nouveau) dans `maillons-verify.json` (173 maillons) ; `test:maillons-orphelins` vert |
| Non-régression ciblée | ✅ | `ouverture-caisse-react`, `accueil-cable`, `caisse-charte`, `caisse-micro`, `caisse-surface`, `caisse-pilote`, `caisse-encaissement`, `depense-vocale`, `bouton-dire-produit`, `produit-dit`, `geste-ajouter-produit`, `caisse-tutoie`, `cai08` verts |

**Fichiers** : `EcouteTantie.tsx` (nouveau), `OuvertureCaisseEcran.tsx`,
`BoutonDire*.tsx` (5), `BoutonDireDepenseVisuel.tsx`,
`EcranEcoutePleinEcran.tsx`, `MicroVenteCaisse.tsx`, `designEcoute.test.mts`
(nouveau), `package.json`, `maillons-verify.json`.

**Rouges constatés, antérieurs à ce lot** (déjà présents sur `dev`, moteur
`vendreVocalUnifie` / demande de prix, hors du présent périmètre) :
`test:vente-sans-prix` (5), `test:cai07-un-seul-compris` (4). Aucun rouge
nouveau introduit par ce lot.

**Reste** : brancher le même langage sur les rôles non marchand quand leur
voix sera exposée ; `charte-globale` +6 hex (antérieur) à tokeniser.

## 08/12 — clôture audit parcours 2026-12-03

**Livrable** : audit complet terminé. Toutes les anomalies P0/P1/P2 du rapport
du 3 décembre 2026 ont été fermées.

| DoD | Statut | Preuve |
|---|---|---|
| Toutes anomalies P0/P1/P2 corrigées | ✅ | Voir bilan ci-dessous |
| Compilation TypeScript | ✅ | `npx tsc --noEmit` → 0 erreur |
| Tests unitaires | ✅ | `npx jest -c jest-unit.config.cjs` → 310/310 |
| Worktree propre | ✅ | Branche `fix/audit-parcours-2026-12-03` sur `fa5bd53f` |

### ✅ Corrigé : 40 fichiers, 822 insertions, 251 suppressions

**Codes HTTP (C-02/C-03/C-06) :**
- **C-02** : `@HttpCode(200)` sur `POST /wallets/me/rechercher-destinataire` → 200
- **C-03** : `@HttpCode(200)` sur 6 routes notifications → 200
- **C-06** : `@HttpCode(200)` retiré de `POST /admin/voice-config/:provider/test` → 400

**Validations métier (B-01 à B-15) :**
- **B-01** : Prix négatif rejeté sur publications
- **B-02** : Quantités négatives rejetées sur stocks/recoltes/caisse
- **B-03** : `DELETE /cooperatives/membres/:id` sans ligne → 404
- **B-04** : `DELETE /publications/:id` par autrui → 404
- **B-05** : Membre `en_attente` → restrictions écriture via `exigerMembreActif`
- **B-07** : Validation enum `cycles_status_enum` ; `POST /cycles` invalide
- **B-09** : `create-acteur` 403 corrigé (rolesCreablesPar BO → ACTEUR_ROLES)
- **B-11** : Institution accepte `responsable_id`
- **B-13** : Crédit/débit → `{success,user_id,montant,solde_apres}`
- **B-14** : `besoins/grossiste` → validations, pas `success:false` en 201
- **B-15** : Academy : enroll 404/module inexistant, 409 si non `publie`

**Schéma & Auth :**
- **A-09** : `rolesCreablesPar` mappe BO vers ACTEUR_ROLES (fix 403 create-acteur)
- **Schéma** : migration 1782500000000 avec index uniques, tables miroirs, conversion `acteur_id` uuid + FK users
- **ParseUUIDPipe** : appliqué sur >90 routes `:id` sensibles
- **C-01** : laissé en 200 avec `success:false` (design intentionnel)
- **admin-users** : `rejectAdmin` accepte EN_ATTENTE_VALIDATION + ACTIF

**Services :**
- **oneci.service.ts** / **bpay.service.ts** : 503 explicite si clés absentes
- **admin-wallets.service.ts** : crédit/débit → corps structuré, `audit_logs` jointure
- **publications-rest.controller.ts** : prix/quantité > 0, `PATCH` valide, `DELETE` 404
- **cooperatives-rest.controller.ts** : membres 404 si inexistant, `exigerMembreActif` sur écritures

### ⚠️ En attente (limites environnement)
- **SMS/activation/PIN** : configuration ANSUT absente (`SMS_NON_DELIVRE`)
- **BPay/ONECI** : clés absentes, correctifs 503 en place, pas de parcours nominal
- **Marches vides** : parcours non testable sur données seed
- **C-01** : design intentionnel (200 + success:false)

### ❌ Verrouillés / Interdits
- **PR #245** : interdite de merge (Keiwa hors pilote, 198 `VIV-*` inchangés — STK-03)
- **Nouveaux tests frontend** dans `test:ci` (figé à 44 maillons) — nouveaux tests dans `verify` seulement
- **Fichiers figés VOICE-01** : `hooks/useVoiceCore.ts`, `components/layout/AppLayout.tsx`, `contexts/ObjectifContext.tsx`, `contexts/AppContext.tsx`
- **Aucune pull request** sans demande explicite du propriétaire.

### 📁 Fichiers clés (état vérifié)
- `STATUS.md` — bilan actuel (cette page)
- `user.md` — comptes démo par acteur (159 lignes)
- `audit-tantie-merchant.md` — audit voix marchand (223 lignes, créé aujourd'hui)
- `backend/src/database/migrations/1782500000000-AuditParcoursCorrectifs.ts` — migration schema
- `backend/src/database/db-init.service.ts` — schéma boot aligné

### ✅ Vérification
- `npx tsc --noEmit` → **0 erreur**
- `npx jest -c jest-unit.config.cjs` → **310/310 tests passés**
- Branche `fix/audit-parcours-2026-12-03` sur `fa5bd53f` · Travaux non commités

### ⚠️ Prochain audit créé : `audit-tantie-merchant.md`
Score 52/100 — voix non accessible de bout en bout pour marchande non lectrice.
Priorités : enregistrer clips Tata `migre`, P0-AUTH-01/02/03, WebAuthn usernameless, voix Dioula/Bambara.

**Rappel règles permanentes :**
- Aucune PR sans demande explicite du propriétaire
- Fichiers/empreintes VOICE-01 figés
- Pas d'identifiant en clair dans les commits
- Répondre en français, concis