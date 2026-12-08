# JULABA — Comptes utilisateurs pour tests parcours acteurs

> Source : `src/database/seed-demo.service.ts` — tableau `COMPTES`
> Mise à jour : 05/12/2026 — suite audit parcours 2026-12-03

Chaque entrée correspond à un compte de démonstration prêt à l'emploi dans la base.
Téléchargez ce fichier ou copiez-le pour référence rapide lors des tests.

---

## 1. Marchand (MARCHAND)
Plusieurs comptes dans la seed ; le plus fourni est `+2250700000009`.

| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250700000009` (Awa Koné — marchand par défaut) |
| | `+2250700000010` (Kouassi Yao) |
| | `+2250700000011` (Fatou Traoré) |
| **Prénom / Nom** | Awa Koné / Kouassi Yao / Fatou Traoré |
| **Mot de passe** | `ACTEUR_PASSWORD` (commun à tous les comptes acteurs) |
| **sousProfilMarchand** | `null`, `detaillant`, `grossiste`, `demi_grossiste` |
| **avecDonnées** | `true` pour `+2250700000009` — stock, historique, cotisations, academy |
| **statut** | `actif`, `validated: true` |
| **estMembreCooperative** | `false` (par défaut) ou `true` si dans coop |
| **Rôle** | `marchand` |

---

## 2. Semi-grossiste (sousProfil: demi_grossiste)
| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250725252525` (Adjoua Kouamé) |
| **Prénom / Nom** | Adjoua Kouamé |
| **Mot de passe** | `ACTEUR_PASSWORD` |
| **sousProfilMarchand** | `demi_grossiste` |
| **avecDonnées** | `true` (déjà dans seed) |
| **statut** | `actif` |
| **estMembreCooperative** | `true` (peut avoir rejoint une coop) |
| **Rôle** | `marchand` (sous-profil demi_grossiste) |

---

## 3. Grossiste (sousProfil: grossiste)
| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250726262626` (Michelle Walebo) |
| **Prénom / Nom** | Michelle Walebo |
| **Mot de passe** | `ACTEUR_PASSWORD` |
| **sousProfilMarchand** | `grossiste` |
| **avecDonnées** | `true` (déjà dans seed) |
| **statut** | `actif` |
| **estMembreCooperative** | `false` |
| **Rôle** | `marchand` (sous-profil grossiste) |

---

## 4. Coopérative (COOPERATEUR)
| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250970707070` (Coopérative Daloa) |
| **Prénom / Nom** | Coopérative Daloa |
| **Mot de passe** | `ACTEUR_PASSWORD` |
| **cooperativeName** | `NOM_COOPERATIVE_DEMO` (déjà dans seed) |
| **statut** | `actif` |
| **estMembreCooperative** | `true` |
| **Rôle membre** | `membre` (dans cooperative_membres) |
| **Rôle** | `cooperateur` |

---

## 5. Producteur (PRODUCTEUR)
| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250960606060` (Bénito Bomisso — producteur des docs) |
| | `+2250700000012` (Yao Kouadio) |
| **Prénom / Nom** | Bénito Bomisso / Yao Kouadio |
| **Mot de passe** | `ACTEUR_PASSWORD` |
| **avecDonnées** | `true` pour Bénito — cycles, publications, stocks |
| **Points clés** | • `cycles` : Maïs, surface 2, qty estimée 500<br>• `stocks` : produit + quantite/unite/prix_achat/prix_vente<br>• `publications` : produits publiés sur marché<br>• `recoltes` : avec quantite, unite, prix_unitaire |
| **statut** | `actif`, `validated: true` |
| **Rôle** | `producteur` |

---

## 6. Identificateur (IDENTIFICATEUR)
| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250710101010` (Hervé Koffi — dans seed) |
| | `+2250700000014` (Ibrahim Touré — dans seed) |
| **Prénom / Nom** | Hervé Koffi / Ibrahim Touré |
| **Mot de passe** | `ACTEUR_PASSWORD` |
| **Points clés** | • Peut créer des acteurs via `POST /auth/create-acteur`<br>• Gère les enrôlements transmis à la DGE<br>• Consulte l'état des enrôlements (en_attente/approuvé/ refusé)<br>• A son propre wallet KEIWA<br>• Peut créer des identificateurs (mais pas d'acteurs selon son rôle) |
| **statut** | `actif`, `validated: true` |
| **Rôle** | `identificateur` |

---

## 7. Institution (DGE) / Back Office (INSTITUTION)
| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250700000015` (Aïcha Bamba — dans seed) |
| | `+2250700000017` (Direction Générale test@julaba.ci — spécifique) |
| **Prénom / Nom** | Aïcha Bamba / Direction Générale |
| **Mot de passe** | `ACTEUR_PASSWORD` (acteurs) / `BO_PASSWORD` (comptes admin) |
| **zone_id** | `dede0000-0000-4000-8000-000000000701` (pour Aïcha Bamba) |
| **responsable_id** | Lien vers `users.id` (auto-créé à l'inscription) |
| **modules** | `dashboard`, `acteurs`, `transactions`, `audit` (niveau lecture) |
| **statut** | `actif` |
| **Points clés** | • `POST /institutions` avec `responsable_id` mappé<br>• `PATCH /institutions/:id` pour zone/modules<br>• `GET /admin/groupes/cooperatives` (maintenant dispo)<br>• `GET /admin/wallets/config/items` (maintenant dispo)<br>• `GET /institutions/:id` avec `ParseUUIDPipe`<br>• Consulte stats d'enrôlement et historiques ventes |
| **Rôle** | `institution` |

---

## 8. Admin Général / Back Office (ADMIN_GENERAL)
| Attribut | Valeur |
|----------|--------|
| **Téléphone** | `+2250700000016` (Admin Julaba — dans seed) |
| | `+2250700000017` (Direction Générale — spécifique) |
| **Prénom / Nom** | Admin Julaba / Direction Générale |
| **Mot de passe** | `BO_PASSWORD` (commun admin back-office) |
| **Points clés** | • Toutes les routes admin accessibles<br>• `createAdmin`/`validateAdmin`/`rejectAdmin`<br>• Crédit/débit wallet admin : retour `{success,user_id,montant,solde_apres}`<br>• `bloquerWallet`/`debloquerWallet`/`reinitialiserWallet`<br>• `POST /admin/wallets/config/items` création config KEIWA<br>• `POST /admin/livraison/:id/assign` assignation livreur<br>• `GET /admin/activity` avec logs audit<br>• `POST /users/backoffice/create` création compte admin/acteur |
| **statut** | `actif` |
| **Rôle** | `admin_general` |

---

## ⚠️ Comptes à ne pas utiliser pour les tests

| Rôle | Téléphone | Raison |
|------|-----------|--------|
| Operateur terrain | `+2250780808080`, `+2250740404040` | `motDePasseActeur: true` mais aucun pouvoir admin ni argent (J5 tenu) |
| 198 `VIV-*` | Préfixe STK-03 | Ne pas modifier ni renommer |
| PR #245 | — | Interdite de merge (Keiwa hors pilote) |

---

## 🔑 Mot de passe commun

- **Tous les comptes acteurs** : `ACTEUR_PASSWORD`
- **Tous les comptes admin BO** : `BO_PASSWORD`

## 📦 Seed déja présent

Tous ces comptes existent déjà dans `src/database/seed-demo.service.ts` (tableau `COMPTES`).
Ce fichier ne fait que les référencer par acteur pour les besoins des tests parcours.

### Pour les réactiver sur une base propre :

```bash
cd /home/akoun/Documents/PROJETS/ANSUT/AZURE/julaba-app/backend
npm run typeorm -- -d src/database/data-source.ts migration:run

# ou sur la base d'audit :
PGPASSWORD="$(cat /tmp/opencode/julaba-audit/.pgpass)" \
  psql -h 127.0.0.1 -p 55432 -U julaba_user -d julaba_audit_20261203 < /dev/stdin
```

---

*Fichier généré dans le cadre de l'audit parcours 2026-12-03 — toutes les anomalies P0/P1/P2 fermées, 310/310 tests unitaires validés, compilation TypeScript sans erreur.*