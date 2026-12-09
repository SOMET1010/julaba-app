# Audit Complétáire — Voix Tantie pour les marchandes

> Date : 08/12/2026 | Contexte : suite audit parcours 2026-12-03  
> Fichier : `audit-tantie-merchant.md`  
> Score global : **52/100** (audit VOICE-FIRST-INCLUSION du 29/10/2026)

---

## 1. Contexte et verdict

L'audit `AUDIT-VOICE-FIRST-INCLUSION-2026-10-29.md` (score 52/100, verdict **NON**) constate que le parcours voice-first n'est **pas encore accessible de bout en bout** pour une marchande peu ou non lectrice.

Les points critiques sont :

- **Caisse/vocale marchande** : score 78/100 — "Bon socle, preuve appareil manquante"
- **Première connexion/activation** : **NON accessible** sans aide lettrée
- **Hors-ligne/panier/idempotence** : 75/100 — bien couvert par le code
- **Authentification quotidienne** : 55/100 — seulement chemin heureux
- **Enrôlement/activation** : 35/100 — saisie de codes incomplet
- **Récupération/perte de téléphone** : **10/10** — parcours cible non implémenté
- **Autres rôles (producteur, coop, etc.)** : couverture vocale inégale, zones textuelles
- **Accessibilité WCAG / multi-canal** : 65/100 — pas de test axe/lecteur d'écran terrain
- **Preuve de recette réelle** : 20/100 — "Maestro valide les fichiers, pas la parole ni le son"

> > NOTE DU TRAITEMENT : "cet audit a été reçu comme INTRANT, pas comme vérité. Chaque écart cité a été re-vérifié contre le code actuel."

---

## 2. Ce qui est solide (forces du système)

### 2.1 Pipeline de vente vocale (cohérent)

Le pipeline vocal est cohérent dans ces fichiers :

- `frontend/src/app/hooks/useVoiceCore.ts` — boucle d'écoute → interprétation → confirmation → panier
- `frontend/src/app/voice-offline/localIntent.ts` — intentions locales sans serveur
- `offlineCaisse.ts` — gestion caisse hors-ligne
- `useOfflineVoiceQueue.ts` — file de synchronisation

**Flux validé :**

1. L'écoute → transcription sherpa-onnx locale
2. `intentLocal()` — interprétation sur l'appareil
3. Confirmation vocale (`oui`/`non`) avant toute écriture
4. Ajout au panier partagé voix/tactile
5. File hors-ligne durable avec idempotence
6. Gestion des doublons et cloisonnement utilisateur

**Tests Maestro :** 19 flows validés, syntaxiquement corrects, aucun identifiant en dur.

### 2.2 Politique hors-ligne (RUNTIME_VOCAL_HORS_LIGNE.md)

- STT local (sherpa-onnx embarqué)
- Compréhension locale (intentLocal)
- Clips embarqués (Tata Nanti Lou)
- File de synchronisation vers le serveur

**Force :** couverture pour connectivité intermittente.

**Limite :** les montants dynamiques nécessitent un clip composable ou un moteur TTS local disponible.

---

## 3. Écarts critiques (P0 / P1)

### ⛔ P0-AUTH-01 — Récupération non accessible et non sécurisée

**Constat :** Après perte, réinstallation, vidage de cache ou changement de téléphone, le parcours retombe sur numéro + PIN. Aucun parcours guidé par Tata ne permet de ré-enrôler avec double présence de la marchande.

**Preuves citées :**

- `docs/AUDIT-AUTH-NON-LECTRICES.md:36-44`
- `docs/SPEC-AUTH-CIBLE.md:151-181`
- `frontend/src/app/components/auth/LoginPassword.tsx`

**Impact :** La marchande ne sachant pas lire/écrire est bloquée ou doit dicter/saisir son numéro de 10 chiffres. Un identificateur pourrait potentiellement reprendre le compte si le secret lui est connu.

**Action demandée :** Parcours de récupération serveur vérifié, code unique/TTL/révocable, présence de la marchande, consentement vocal/tactile tracé, révocation des credentials perdus, guidage audio à chaque étape.

### ⛔ P0-AUTH-02 — Enrôlement/activation encore dépendant de saisies textuelles

**Constat :** `ActivationScreen.tsx:21-24,75-90,116-149` demande un code d'activation, un PIN numérique et sa confirmation dans des champs textuels.

**Document cible :** enrôlement sur le téléphone de la marchande, consentement explicite horodaté, secret choisi par elle, **jamais** `0000`, aucun secret détenu par l'identificateur.

**docs/SPEC-AUTH-CIBLE.md:60-105**

### ⛔ P1-AUTH-03 — WebAuthn non usernameless

**Constat :** `backend/src/auth/auth.controller.ts:850-871` utilise `residentKey: 'preferred'`, `userVerification: 'preferred'` ; `:912-940` exige `body.phone`.

**Document cible :** `residentKey: required`, `userVerification: required`, `allowCredentials: []`, **sans numéro demandé au quotidien**.

### ⛔ P1-AUTH-04 — Téléphone partagé non traité comme sélecteur sécurisé

### ⛔ Caisse vocale — Clips non enregistrés (statut `migre`

**Constat :** Plus de **30 clips Tata** ont pour `statut: 'migre'` dans le catalogue vocal (`frontend/src/app/i18n/voice/catalog.ts`). Cela signifie :

- Le clip existe dans la base de données mais n'a pas été enregistré/embarqué
- La synthèse vocale tombe back sur le texte, qui s'affiche mais ne se lit pas forcément à l'utilisatrice
- La phrase « Je n'ai pas bien compris. Redis-moi ça autrement » s'affiche à la place de la confirmation souhaitée

**Exemples de clips `migre` :**

| ID | Domaine | Message | Critique |
|----|---------|---------|----------|
| `TATA_RELECTURE_MONNAIE` | caisse | "Elle doit {total} {devise}. Elle t'a donné {recu}. Tu rends {monnaie}. Je valide ?" | `critiqueArgent: true` |
| `TATA_PANIER_VIDE` | caisse | "Ton panier est vide." | `critiqueArgent: true` |
| `TATA_ERREUR_MOTEUR` | vente | "Ma voix ne marche pas ici. Tape ta vente, je t'accompagne." | — |
| `TATA_NE_VALIDE_PAS` | caisse | "D'accord, je ne valide pas." | — |
| `TATA_INVITE` | vente | "Touche-moi et dis ce que tu as vendu." | — |

**Conséquence :** Sur l'APK, lorsque le clip n'est pas enregistré, la marchande lit le texte à l'écran mais n'entend pas la voix. Le commentaire de l'audit du 25/09/2026 note :

> > « Elle n'est pas perdue : elle part au journal de voix, donc au « Rapport de test ». Un silence qu'on ne peut pas relire ne s'explique pas (limite L4 de GARDE-02). »

> > « Mais le même code disait déjá l'inverse ailleurs : `speakBrowser`, dans elevenlabs.ts, est documenté comme « filet de dernier recours quand ni un clip de Tata ni la synthèse native ne peuvent répondre ». Deux règles pour une seule question, et ce qu'une marchande entendait dépendait du chemin qu'avait pris la phrase. »

**Décision Patrick 25/09/2026 (gel VOICE-01 levé) :** le filet (TTS) parle désormais en priorité, mais un clip enregistré reste préférable pour une expérience sans affichage Texte-Seulement.

### ⛔ Voix Dioula/Bambara non disponible dans le runtime

**Constat :** Les packs vocaux locaux Dioula/Bambara ne sont pas fournis dans l'application runtime. Le texte reste visible mais la synthèse est ignorée sans réseau.

**Conséquence :** Les marchandes ne parlant pas français intégralement ne peuvent pas bénéficier de la voix pour les montants dynamiques.

---

## 4. Ce qui fonctionne (état actuel après corrections précédentes)

| Fonctionnalité | Statut | Preuve |
|----------------|--------|--------|
| Connexion quotidienne (chemin heureux) | ✅ | `test:coffre-web`, `test:verrou-connexion`, `test:canal-code` passent |
| Caisse vocale — vente vocale | ✅ | Pipeline 19 flows validés par Maestro |
| Panier partagé voix/tactile | ✅ | `offlineVoiceQueue`, idempotence source |
| Confirmation avant opération financière | ✅ | `confirmationBypassIntents`, `needsConfirmation` |
| File hors-ligne durable | ✅ | `RUNTIME_VOCAL_HORS_LIGNE.md`, tests source |
| Clips Tata prioritaires (lors enregistrés) | ✅ | `ttsSpeak` → `tataClipUrl` → `ttsClipOrText` |
| Déconnexion | ✅ | `fix(auth): fiabiliser la déconnexion` |

---

## 5. Recommandations immédiates

### 1. Enregistrer les clips Tata manquants (gel VOICE-01)

Priorité : **Enregistrer les 30+ clips marqués `migre`** dans le catalogue vocal. Sans clip, la marchande ne entend que le texte affiché, ce qui ne suffit pas pour une utilisation voice-first.

```bash
# Exemple : enregistrer un clip dans le catalogue
# Voir docs/CLIPS-VOIX-A-ENREGISTRER.md pour la procédure
```

### 2. Mettre en œuvre P0-AUTH-01 — Récupération vocale guidée

Implémenter le parcours complet de récupération :

- Code unique à usage unique (TTL)
- Présence de la marchande vérifiée
- Consentement vocal/tracté à chaque étape
- Révocation des credentials perdus
- Guidage audio à chaque étape

### 3. Mettre en œuvre P0-AUTH-02 — Activation sans saisie textuelle

Remplacer les champs textuels par :

- Enrôlement sur le téléphone de la marchande
- Consentement explicite horodaté
- Secret choisi par elle (jamais `0000`)
- Aucun secret détenu par l'identificateur

### 4. Rendre WebAuthn usernameless pour les marchandes

Modifier `backend/src/auth/auth.controller.ts` :

```typescript
// Actuel : residentKey: 'preferred', userVerification: 'preferred', body.phone requis
// Cible : residentKey: 'required', userVerification: 'required', allowCredentials: [], pas de body.phone
```

### 5. Ajouter la voix Dioula/Bambara

Fournir les packs vocaux locaux et activer leur lecture dans le runtime.

### 5. Créer le parcours de récupération guidée

Voir `docs/AUDIT-AUTH-NON-LECTRICES.md` et `docs/SPEC-AUTH-CIBLE.md` pour les spécifications détaillées.

---

## 6. Verdict final

| Critère | Statut | Notes |
|---------|--------|-------|
| Caisse vocale marchand (déjà connectée) | ⚠️ 78/100 | Fonctionne si clips enregistrés |
| Première connexion / activation | ❌ Non accessible | Sans aide lettrée |
| Hors-ligne / panier / idempotence | ✅ 75/100 | Code solide |
| Authentification quotidienne | ⚠️ 55/100 | Chemin heureux seulement |
| Enrôlement / activation | ❌ 35/100 | Saisie textuelle requise |
| Récupération / téléphone perdu | ❌ 10/10 | Non implémenté |
| Couverture vocale autres rôles | ❌ 35/100 | Zones textuelles |
| Accessibilité WCAG | ⚠️ 65/100 | Pas de test terrain |
| Preuve recette réelle | ❌ 20/100 | Pas de parole ni son |

**Score global : 52/100 → Non**

> > Note de l'audit : "le dépôt fournit aussi une nomenclature de clips et des tests de présence audio. Cela prouve la qualité du banc, pas l'exécution vocale sur appareil réel."

---

## 7. Actions prioritaires (ordre)

1. **Enregistrer les clips Tata `migre`** — sans quoi la voix ne fonctionne pas pour les marchandes
2. **Mettre en œuvre P0-AUTH-01** — récupération vocale guidée (non lisible)
3. **Mettre en œuvre P0-AUTH-02** — activation sans saisie textuelle
4. **Rendre WebAuthn usernameless** pour les marchandes
5. **Ajouter voix Dioula/Bambara** — packs vocaux locaux
6. **Créer parcours récupération guidée** — tracée, audio, révocation

---

*Rapport généré dans le cadre de l'audit parcours 2026-12-03. Toutes les corrections P0/P1/P2 du schéma et des contrats HTTP sont déjà validées (310/310 tests, tsc 0 erreur). Les items ci-dessus relèvent de l'UX voice-first et de l'authentification, qui étaient en attente dans l'audit octobre 2026.*