# TEAM_STATUS.md — État de l'équipe multi-agents

> Mis à jour par chaque agent après son intervention. Dernière MAJ : 2026-12-08

## Répartition de l'équipe

### 🟢 BACKEND (Dev Backend)
- **Tâche** : Parcours grossiste livré
- **Fichiers** : `backend/` (342 fichiers TS, ~32 300 LOC)
- **Statut API** : 361 endpoints opérationnels (339 auth-required, 22 public)
- **Score santé backend** : 76/100
- **Prochaine action** : Remplacer les créations dynamiques `grossiste_besoins` et `semi_grossiste_besoins` par une migration versionnée lors de la convergence schéma

### 🔵 FRONTEND (Dev Frontend)
- **Tâche** : Parcours semi-grossiste/grossiste livré
- **Fichiers** : `frontend/` (95 routes, 24 contexts, 16 composants UI)
- **Statut UI** : React 18.3 + Vite 6.3 + Tailwind 4 + shadcn/Radix opérationnel
- **Score santé frontend** : 73/100
- **Prochaine action** : Recette navigateur et Maestro des comptes grossiste et semi-grossiste

### 🟣 DEVOPS / DATA (DevOps)
- **Tâche** : Audit initial terminé
- **Fichiers** : Docker, nginx, GitHub Actions (9 workflows), render.yaml, capacitor.config.ts
- **Statut CI/CD** : 9 workflows opérationnels, 3 cibles de déploiement (Render prod réelle)
- **Score santé DevOps** : 68/100
- **Prochaine action** : Trancher la cible de prod (Render vs OVH vs Azure)

### 🔒 SECURITY (Dev Sécurité)
- **Tâche** : Audit initial terminé
- **Fichiers audités** : backend (auth, wallets, caisse, partner), Android, CI/CD
- **Vulnérabilités** : 14 CVEs prod non patchées (multer, js-yaml, picomatch, qs, tmp)
- **Score sécurité** : 72/100
- **Prochaine action** : Patcher les 14 CVEs (P1)

### 📝 COMMIT (Agent Commit)
- **Tâche** : Aucun commit en cours
- **Derniers commits** : `0553c10` (22/09/2026, APK pilote GitHub Releases)
- **Convention** : Conventional Commits FR (`feat:`, `fix:`, `docs:`, etc.)
- **Atomicité** : Vérification par fichier (pas de `git add .`)

### 🔍 REVIEWER (Agent Reviewer)
- **Revues en cours** : Aucune
- **PR à reviewer** : Aucune
- **Gate TypeScript cliquet** : baseline 0 erreur (install propre)
- **Budget bundle** : 565/800 KB

### 📚 DOC (Agent Documentation)
- **Documentation** : Cartographie terminée
- **Fichiers à documenter** :
  - `README.md` racine — ABSENT (P0)
  - `LICENSE` — ABSENT (P0)
  - `backend/.env.example` — ABSENT (P0)
  - `docs/POLITIQUE-CONFIDENTIALITE.md` — ABSENT (P1)
  - `CHANGELOG.md` formel — ABSENT (P1)
- **Score documentation** : 82/100

### ♿ A11Y (Agent Accessibilité)
- **Audit a11y** : Initial terminé
- **Composants à valider** : Aucun (en attente feature)
- **Points faibles** :
  - Multiplicité des modales (7 systèmes parallèles)
  - Pas de test a11y automatisé (axe-core)
  - i18n absente (chaînes UI hardcoded FR)
- **Score a11y** : 75/100

### ⚡ PERF (Agent Performance)
- **Métriques** : Bundle 565/800 KB, lazy loading systématique, manual chunks
- **Optimisations** : Pré-cache SW, requestIdleCallback pour assets non critiques
- **Manques** :
  - Pas de Core Web Vitals mesurés en prod
  - Pas de metrics Prometheus
  - 878 `console.*` en prod
  - Pas de bundle analyzer
- **Score perf** : 73/100

### 🎨 UX/UI (Agent UX/UI Designer)
- **Design** : Cartographie DS terminée
- **Wireframes en cours** : Aucun
- **Design system** : 2 systèmes parallèles (shadcn local + Universal*BO) — dette
- **3 confits visuels** (normal/soleil/sombre) — inclusif remarquable
- **Voice-first** : Tata Nanti Lou (137 clips pré-cachés)

### 🕵️ AUDIT (Agent Audit Global)
- **Dernier audit** : Audit UX rôles (2026-10-06) — revue effectuée, 3 P1 + 1 P2 ouverts
- **Prochain audit prévu** : À déclencher après 5 features terminées OU hebdomadaire
- **Dette technique** : 48 items OUVERTS (0 P0, 3 P1, reste P2-P3) — registre révision 20
- **Conformité** : 78/100

### 🔴 QA (Agent 2 — Chef de Projet Technique / QA)
- **Tâche** : Recette des lots UX en attente
- **Scénarios** : Plan de test E2E initial rédigé
- **Tests existants** :
  - Backend : 78 specs (27 unit + 48 invariants + 3 controller)
  - Frontend : 74 tests `.test.mts` via tsx (pas de framework standard)
  - E2E : 7 scripts Playwright `.mjs`
  - Maestro : 5 flux écrits, **jamais exécutés**
- **Score tests** : 75/100

### Dernière livraison — 2026-12-04
- Fonctionnalités vérifiées par compilation : `frontend npm run typecheck`,
  `backend npm run build`, `git diff --check`.
- Parcours ajouté : consolidation grossiste, besoins propres persistés,
  consolidation serveur et accès au marché fournisseur.
- Reste à exécuter : recette navigateur avec comptes grossiste et
  semi-grossiste, puis vérification PostgreSQL des relations et timestamps.

## Progression globale (HONNÊTE)

- **Terminées** : 1 lot UX (UX-1)
- **En cours** : 5 lots UX partiels (UX-2 à UX-6)
- **Bloquées** : 0
- **Bugs** : 7 enregistrés, dont 4 résolus et 3 P1 ouverts (voir `BUGS.md`)
- **Vulnérabilités** : 14 CVEs prod + 10 CVEs dev (voir `SEC_BUGS.md`)
- **Problèmes a11y** : 7 points faibles (voir `A11Y_BUGS.md`)
- **Problèmes perf** : 7 manques (voir `PERF_ISSUES.md`)
- **Incidents intégrité** : 0
- **Commits rejetés** : 0
- **Revues bloquantes** : 0
- **Score santé projet** : 73/100
- **Dette technique** : 48 items OUVERTS (registre existant)

## Prochaine action par agent

### Lot courant — Identificateur

- Parcours enrôlement, séparation DGE et accès KEIWA/cotisations implémentés.
- Validations locales : frontend typecheck, backend build, `test:modules-pilote`.
- Reste à exécuter sur environnement équipé : invariants HTTP avec PostgreSQL
  et recette navigateur du wallet/protection sociale.

### Lot courant — Institution DGE

- Enrôlements, décisions DGE, listes par coopérative/zone/marché et ventes
  agrégées sont implémentés sous `/institution`.
- Création institutionnelle d'identificateur contrôlée par `zoneId` et
  `marcheId` côté serveur.
- Invariants DGE ciblés : verts ; une recette navigateur reste à effectuer.

- **Back** : En attente feature
- **Front** : Corriger BUG-005/006/007 des lots UX
- **DevOps** : Trancher cible de prod (Render vs OVH vs Azure)
- **Security** : Patcher 14 CVEs prod (P1)
- **Commit** : Standby
- **Reviewer** : Standby
- **Doc** : Créer README.md racine + LICENSE + .env.example (P0)
- **a11y** : Standby (en attente feature frontend)
- **Perf** : Mettre en place Core Web Vitals + metrics Prometheus (P1)
- **UX/UI** : Standby (en attente feature)
- **Audit** : Prochain audit après 5 features OU hebdo
- **QA** : Recetter les parcours producteur hors ligne, annulation et revenus
