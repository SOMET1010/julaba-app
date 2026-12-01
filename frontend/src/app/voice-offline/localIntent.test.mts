// Tests d'intentLocal — confirmation de vente/dépense (accord du pluriel inclus).
// Lancer :  npx tsx src/app/voice-offline/localIntent.test.mts

import { intentLocal, intentLocalCaisse } from "./localIntent.js";
import { extraire } from "./extraction.js";

let failures = 0;
function ok(cond: boolean, label: string): void {
  if (cond) console.log(`  ✓ ${label}`);
  else { failures++; console.error(`  ✗ ${label}`); }
}

function main(): void {
  console.log("\n[1] Accord du pluriel dans la confirmation");
  const deux = intentLocal("vends 2 tomate à 500 francs");
  ok(!!deux && deux.response.includes("2 tomates"), `2 → « tomates » (obtenu : ${deux?.response})`);
  const une = intentLocal("vends 1 tomate à 500 francs");
  ok(!!une && une.response.includes("1 tomate") && !une.response.includes("tomates"), "1 → singulier conservé");
  const riz = intentLocal("vends 3 riz à 500 francs");
  ok(!!riz && riz.response.includes("3 riz"), "mot en s/x/z invariable (riz)");

  console.log("\n[2] Comportements inchangés");
  const dep = intentLocal("dépense de 1000 francs pour le taxi");
  ok(!!dep && dep.intent === "depense", "dépense toujours reconnue");
  ok(intentLocal("bonjour") === null, "phrase non financière → null");
  ok(deux!.needsConfirmation === true, "une vente demande toujours confirmation");

  // ── « ENREGISTRER UNE VENTE » N'EST PAS UNE VENTE À 1 FRANC ──────────────
  //
  // Terrain : « Quand je veux enregistrer un vente, il ne comprend pas. »
  // `extraire` lisait l'article « une » comme un montant — la phrase devenait
  // « Vente de produit pour 1 francs » (ou, sur la caisse, une ligne
  // « veux enregistrer » à 1 F). Une demande de vente n'a ni produit ni prix :
  // elle doit ouvrir la vente, pas en inventer une.
  console.log("\n[3] Une DEMANDE de vente n'est pas une vente à 1 franc");
  for (const phrase of [
    "enregistrer une vente",
    "enregistrer un vente",
    "je veux enregistrer une vente",
    "je veux enregistrer un vente",
    "enregistre une vente",
    "je veux faire une vente",
    "vends une vente",
    "nouvelle vente",
    "je veux vendre",
  ]) {
    const p = extraire(phrase);
    ok(p.montant === null, `${JSON.stringify(phrase)} : aucun montant inventé (obtenu ${p.montant})`);
    ok(intentLocal(phrase) === null, `${JSON.stringify(phrase)} : la lecture commune ne crée pas de vente`);
  }
  for (const phrase of [
    "enregistrer une dépense",
    "je veux enregistrer une dépense",
  ]) {
    const p = extraire(phrase);
    ok(p.montant === null, `${JSON.stringify(phrase)} : aucune dépense de 1 F (obtenu ${p.montant})`);
    ok(intentLocal(phrase) === null, `${JSON.stringify(phrase)} : la lecture commune ne crée pas de dépense`);
  }

  console.log("\n[4] Sur la CAISSE, la demande ouvre la vente");
  for (const phrase of [
    "enregistrer une vente",
    "je veux enregistrer une vente",
    "enregistre une vente",
    "je veux faire une vente",
    "vends une vente",
    "nouvelle vente",
    "je veux vendre",
  ]) {
    const local = intentLocalCaisse(phrase);
    ok(local?.intent === "demander_vente", `${JSON.stringify(phrase)} : demande de vente (obtenu ${JSON.stringify(local?.action ?? null)})`);
    ok(local?.action?.type === "demander_vente", `${JSON.stringify(phrase)} : action demander_vente`);
    ok(local?.action?.produit == null && local?.action?.montant == null,
      `${JSON.stringify(phrase)} : ni produit ni montant inventés`);
    ok(!!local?.response?.toLowerCase().includes("vendre"),
      `${JSON.stringify(phrase)} : Tata demande quoi vendre (obtenu ${JSON.stringify(local?.response)})`);
  }

  console.log("\n[5] Une vraie vente dictée reste une vente");
  for (const [phrase, produit, quantite, montant] of [
    ["enregistrer deux tomates à 500", "tomate", 2, 500],
    ["je veux enregistrer trois tomates à 500", "tomate", 3, 500],
  ] as [string, string, number, number][]) {
    const local = intentLocalCaisse(phrase);
    ok(local?.action?.type === "vendre", `${JSON.stringify(phrase)} : c'est une vente (obtenu ${JSON.stringify(local?.action ?? null)})`);
    ok(local?.action?.produit === produit, `${JSON.stringify(phrase)} : produit ${produit}`);
    ok(local?.action?.quantite === quantite, `${JSON.stringify(phrase)} : quantité ${quantite}`);
    ok(local?.action?.montant === montant, `${JSON.stringify(phrase)} : montant ${montant}`);
  }
  // Les questions sur les ventes ne deviennent pas des demandes de vente.
  for (const phrase of ["combien j'ai vendu", "quelle est ma vente du jour"]) {
    ok(intentLocalCaisse(phrase)?.intent !== "demander_vente",
      `${JSON.stringify(phrase)} : une question reste une question`);
  }
  // L'article libre vocal reste intact : « vends 500 » n'est pas une demande.
  ok(intentLocalCaisse("vends 500")?.intent !== "demander_vente",
    "« vends 500 » reste un article libre, pas une demande de vente");

  console.log(failures === 0 ? "\nTous les tests localIntent passent." : `\n${failures} échec(s).`);
  if (failures > 0) process.exit(1);
}

main();
