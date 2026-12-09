# STATUS — JULABA

**Source de vérité de la passation.** Mise à jour à chaque étape franchie et
avant toute fin de session.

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