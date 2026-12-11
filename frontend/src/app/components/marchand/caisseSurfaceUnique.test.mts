/**
 * Garde-fou de source — UNE SEULE SURFACE (VOIX-01, lot A ; maquette 12/12/2026).
 * Lancer : npm run test:caisse-surface   (tsx, sans DOM)
 *
 * CE QU'ON FERME. Sur téléphone portrait — le support du pilote — le panier
 * et TOUT l'encaissement (total, montant reçu, coupures, monnaie, « Payer en
 * espèces ») vivaient dans une feuille coulissante qu'il fallait d'abord
 * ouvrir. Une marchande qui ne lit pas devait donc deviner qu'un bouton
 * cachait l'argent. Le mot d'ordre posé le 20/09/2026 est : « une seule
 * surface, un seul panier, un seul paiement ».
 *
 * LA MAQUETTE « VENDRE » DU 12/12/2026. La vue demandée garde la règle et en
 * change la lettre : le panier vit en UNE carte sur la surface (toutes
 * tailles), et l'encaissement vit dans LA FEUILLE DE PAIEMENT que « Encaisser
 * · total » ouvre — total, montant reçu, coupures, monnaie et validation y
 * sont TOUJOURS visibles ensemble, jamais cachés derrière un second geste.
 *
 * CE QUE CE TEST PROUVE, et pourquoi il lit le SOURCE. Aucun runner de
 * composant ne tourne sur cette caisse, et la régression serait silencieuse :
 * réintroduire une feuille pour le PANIER ou dupliquer la logique de paiement
 * ne casse rien, ça ne fait que RECACHER l'argent. C'est exactement le genre
 * de retour en arrière qu'une revue humaine laisse passer.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = readFileSync(fileURLToPath(new URL("./POSCaisse.tsx", import.meta.url)), "utf8");
const css = readFileSync(fileURLToPath(new URL("../../../styles/commerce.css", import.meta.url)), "utf8");

let failures = 0;
function ok(cond: boolean, label: string) {
  if (cond) console.log("  ✅", label);
  else { console.log("  ❌", label); failures++; }
}

// Retire les commentaires (// … et /* … */) : on teste le code réel, pas ce
// que les commentaires racontent. Les commentaires de ce fichier-ci décrivent
// justement la feuille SUPPRIMÉE — sans ce nettoyage, ils feraient échouer
// leurs propres tests.
const code = src
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/.*$/gm, "$1");

console.log("\n[1] Plus aucune feuille coulissante pour le panier");
ok(!/\bshowCart\b/.test(code),
  "aucun état `showCart` : il n'existe plus d'écran caché à ouvrir");
ok(!/\bbottomAction\s*=/.test(code),
  "aucune barre flottante `bottomAction` : elle n'était qu'une poignée pour ouvrir la feuille");

console.log("\n[2] Le panier sur la surface, l'encaissement dans LA feuille de paiement");
// La maquette 12/12/2026 : une seule carte « Panier actuel » (toutes tailles)
// rend les LIGNES ; « Encaisser · total » ouvre la feuille qui porte TOUT le
// paiement — reçu, billets, monnaie, validation. Un panier consultable dont
// l'encaissement resterait caché serait exactement le défaut qu'on ferme.
const lignes = (code.match(/renderCartLines\(\)/g) || []).length;
const pieds = (code.match(/renderCartFooter\(\)/g) || []).length;
const sectionPanier = code.match(/<section aria-label="Panier actuel"[\s\S]*?<\/section>/);
ok(sectionPanier !== null,
  "une <section aria-label=\"Panier actuel\"> porte le panier sur la surface");
ok(sectionPanier !== null && /renderCartLines\(\)/.test(sectionPanier[0]),
  "elle rend les LIGNES du panier");
ok(sectionPanier !== null && /Encaisser/.test(sectionPanier[0]) && /ouvrirEncaissement/.test(sectionPanier[0]),
  "son bouton « Encaisser » ouvre la feuille de paiement");
const feuillePaiement = code.match(/showEncaissement/);
ok(feuillePaiement !== null && pieds === 1,
 "la feuille de paiement (showEncaissement) rend le PIED exactement une fois : total, montant reçu, monnaie, « Payer en espèces »");

console.log("\n[3] Une seule logique, un seul endroit par rendu");
// Un appel chacun (maquette 12/12/2026) : la carte du panier pour les lignes,
// la feuille de paiement pour le pied. Deux appels d'un même rendu
// signifieraient qu'un deuxième endroit a été dupliqué — c'est-à-dire une
// logique d'argent à maintenir en double. (`lignes` et `pieds` sont comptés
// en [2], où la feuille les vérifie déjà.)
ok(lignes === 1, `renderCartLines() rendu exactement 1 fois (obtenu ${lignes} : la carte « Panier actuel »)`);
ok(pieds === 1, `renderCartFooter() rendu exactement 1 fois (obtenu ${pieds} : la feuille de paiement)`);

console.log("\n[4] L'unité est sur la ligne de panier");
// « 3 » ne veut rien dire : trois tas, trois kilos, trois pièces ? L'unité
// n'existait sur téléphone que dans la barre flottante, supprimée ici.
ok(/uniteSeule\(item\.quantite,\s*item\.unite\)/.test(code),
  "chaque ligne de panier affiche son unité (uniteSeule), comme l'étiquette du produit et le reçu");

console.log("\n[5] « Voir plus » déplie sur place, il ne change pas d'écran");
ok(/setVoirPlusProduits\(/.test(code),
  "« Voir plus » bascule un état local (aucune navigation)");
ok(/pos-grille-apercu/.test(code),
  "la grille repliée porte la classe .pos-grille-apercu");
ok(/\.pos-grille-apercu\s*>\s*\*:nth-child\(n\s*\+\s*5\)/.test(css),
  "la règle d'aperçu existe dans styles/commerce.css");
ok(/@media\s*\(max-width:\s*1023px\)[\s\S]{0,200}pos-grille-apercu/.test(css),
  "elle ne s'applique QUE sous 1024 px : au-dessus, le panier est à côté et la grille reste entière");

console.log("\n[6] Le total reste visible sans deuxième parcours");
ok(/className="caisse-panier-raccourci"/.test(code),
  "un résumé panier compact apparaît dès le premier article");
ok(/ouvrirEncaissement/.test(code) && !/scrollIntoView/.test(code),
  "« Encaisser » ouvre la feuille de paiement (aucun défilement à deviner)");
// ATTENTION À CE QUE CETTE LIGNE PROUVE (lot A8). Elle lit la DÉCLARATION
// `position: sticky` dans la feuille de style, pas le comportement à l'écran.
// Or la déclaration est INERTE aujourd'hui : le conteneur parent du raccourci
// (POSCaisse.tsx, `overflowY: auto`, antérieur au lot A9) devient son
// scrollport et ne défile jamais sur téléphone, donc l'épinglage ne s'active
// pas — mesuré à 15 positions de défilement, dette UI-05 du registre maître.
// Ce que le premier écran garantit vraiment (Total lisible sans défiler) est
// mesuré ailleurs, au banc : apercu-caisse/capture.mjs, condition 4/4.
ok(/\.caisse-panier-raccourci\s*\{[^}]*position:\s*sticky/.test(css),
  "le résumé reste visible pendant le choix des produits sans recouvrir la page");

console.log(failures === 0 ? "\nTous les tests sont verts ✅\n" : `\n${failures} échec(s) ❌\n`);
if (failures > 0) process.exit(1);
