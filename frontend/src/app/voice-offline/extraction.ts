import { Intention, INTENTIONS_MAP, PRODUITS_FORMES } from './vocabulaire';

export interface ExtractionResult {
  intention: Intention | null;
  produit: string | null;
  quantite: number | null;
  montant: number | null;
  /** L'UNITÉ RÉELLEMENT PRONONCÉE — « tas », « sac », « kilo »…, ou null.
   *
   *  Relevé par Patrick le 18/09 : le parseur SAVAIT traverser ces mots (ils
   *  sont dans MOTS_UNITE, pour rattacher le nombre au produit) mais les
   *  jetait ensuite. Or l'unité décide du prix : si elle dit « un tas de
   *  piment » et que son catalogue dit « Piment, 500 F le KILO », reprendre
   *  500 F serait faux — et faux sur son argent.
   *
   *  Ce champ n'est pas utilisé pour apparier : il sert à savoir si l'on PEUT
   *  reprendre le prix du catalogue sans rien inventer. */
  uniteParlee: string | null;
  /** CE QUE LE MONTANT VEUT DIRE — « à » ou « pour », et ce n'est pas la même
   *  vente (21/09/2026, décision de Patrick).
   *
   *  « Trois tas de tomates À 500 » = 500 LE TAS → 1 500 F.
   *  « Trois tas de tomates POUR 500 » = 500 LE LOT → 500 F.
   *  Un triple d'écart, et le parseur connaissait DÉJÀ la différence : `à` et
   *  `pour` sont tous deux dans `MARQUEURS_AVANT`, où ils servaient seulement
   *  à reconnaître un montant, après quoi on oubliait lequel des deux avait
   *  été prononcé. C'est cet oubli qui obligeait l'aval à DEVINER.
   *
   *  `null` = la phrase ne tranche pas. On ne devine alors rien ici : c'est
   *  `resoudrePrix` qui essaie avec le catalogue, et à défaut on DEMANDE. */
  lecturePrix: 'unitaire' | 'total' | null;
}

// ──────────────────────────────────────────────
// Parseur de nombres en lettres françaises
// ──────────────────────────────────────────────

// Tables EXPORTÉES pour le lexique i18n (i18n/voice/locales/fr-ci/lexicon.ts) :
// une seule source, jamais recopiée. Le parseur ci-dessous reste le seul à
// les interpréter.
export const UNITES: Record<string, number> = {
  zéro: 0, zero: 0,
  un: 1, une: 1,
  deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  'dix-sept': 17, 'dix-huit': 18, 'dix-neuf': 19,
  'vingt-et-un': 21, 'vingt-et-une': 21,
  'trente-et-un': 31, 'trente-et-une': 31,
  'quarante-et-un': 41, 'quarante-et-une': 41,
  'cinquante-et-un': 51, 'cinquante-et-une': 51,
  'soixante-et-un': 61, 'soixante-et-une': 61,
  'soixante-et-onze': 71,
};

// VOIX-06 (26/10/2026) — LES COMPOSÉS HYPHÉNÉS DE 22 À 69, fusionnés dans
// DIZAINES ci-dessous. La dictée fr-FR les rend hyphénés (« vingt-cinq »),
// et les tables ne connaissaient que les composés en « -et-un » et la
// famille quatre-vingt/soixante-dix : « vingt-cinq sacs » ne se lisait PAS —
// un stock de 25 restait muet. Un SURENSEMBLE PUR : les phrases déjà lues ne
// changent pas de valeur, il y a juste PLUS de phrases qui se lisent. (Ne
// pas « simplifier » en découpant les hyphens : « quatre-vingt-dix » dépend
// du trait d'union, le découper vaudrait 24, pas 90.)
export const DIZAINES: Record<string, number> = {
  vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
  'soixante-dix': 70,
  'soixante-onze': 71, 'soixante-douze': 72, 'soixante-treize': 73,
  'soixante-quatorze': 74, 'soixante-quinze': 75, 'soixante-seize': 76,
  'soixante-dix-sept': 77, 'soixante-dix-huit': 78, 'soixante-dix-neuf': 79,
  'quatre-vingts': 80, 'quatre-vingt': 80,
  'quatre-vingt-un': 81, 'quatre-vingt-une': 81,
  'quatre-vingt-deux': 82, 'quatre-vingt-trois': 83,
  'quatre-vingt-quatre': 84, 'quatre-vingt-cinq': 85,
  'quatre-vingt-six': 86, 'quatre-vingt-sept': 87,
  'quatre-vingt-huit': 88, 'quatre-vingt-neuf': 89,
  'quatre-vingt-dix': 90, 'quatre-vingt-onze': 91,
  'quatre-vingt-douze': 92, 'quatre-vingt-treize': 93,
  'quatre-vingt-quatorze': 94, 'quatre-vingt-quinze': 95,
  'quatre-vingt-seize': 96, 'quatre-vingt-dix-sept': 97,
  'quatre-vingt-dix-huit': 98, 'quatre-vingt-dix-neuf': 99,
  // VOIX-06 — les composés hyphénés de 22 à 69 (voir le commentaire au-dessus).
  'vingt-deux': 22, 'vingt-trois': 23, 'vingt-quatre': 24, 'vingt-cinq': 25,
  'vingt-six': 26, 'vingt-sept': 27, 'vingt-huit': 28, 'vingt-neuf': 29,
  'trente-deux': 32, 'trente-trois': 33, 'trente-quatre': 34, 'trente-cinq': 35,
  'trente-six': 36, 'trente-sept': 37, 'trente-huit': 38, 'trente-neuf': 39,
  'quarante-deux': 42, 'quarante-trois': 43, 'quarante-quatre': 44, 'quarante-cinq': 45,
  'quarante-six': 46, 'quarante-sept': 47, 'quarante-huit': 48, 'quarante-neuf': 49,
  'cinquante-deux': 52, 'cinquante-trois': 53, 'cinquante-quatre': 54, 'cinquante-cinq': 55,
  'cinquante-six': 56, 'cinquante-sept': 57, 'cinquante-huit': 58, 'cinquante-neuf': 59,
  'soixante-deux': 62, 'soixante-trois': 63, 'soixante-quatre': 64, 'soixante-cinq': 65,
  'soixante-six': 66, 'soixante-sept': 67, 'soixante-huit': 68, 'soixante-neuf': 69,
};

type NumberToken = { value: number; start: number; end: number };

function isNumberWord(w: string): boolean {
  return w in UNITES || w in DIZAINES || w === 'cent' || w === 'cents' || w === 'mille' || w === 'et';
}

function parseSequence(tokens: string[]): number {
  const toks = tokens.filter((t) => t !== 'et');
  let result = 0;
  let courant = 0;
  let sawMille = false;
  let courantHasCent = false;
  let courantSingleUnit = false; // courant vaut exactement une unité 1-9, sans "cent"
  for (const tok of toks) {
    if (tok in UNITES) {
      courant += UNITES[tok];
      courantSingleUnit = !courantHasCent && courant === UNITES[tok] && UNITES[tok] >= 1 && UNITES[tok] <= 9;
    } else if (tok in DIZAINES) {
      courant += DIZAINES[tok];
      courantSingleUnit = false;
    } else if (tok === 'cent' || tok === 'cents') {
      courant = courant > 0 ? courant * 100 : 100;
      courantHasCent = true;
      courantSingleUnit = false;
    } else if (tok === 'mille') {
      result += courant > 0 ? courant * 1000 : 1000;
      courant = 0;
      courantHasCent = false;
      courantSingleUnit = false;
      sawMille = true;
    }
  }
  // Ellipse du marché : « mille cinq » = 1500, « deux mille cinq » = 2500.
  // Un chiffre isolé (1-9) juste après « mille », sans « cent », sous-entend
  // les centaines. N'affecte pas « mille cinquante » (1050) ni « mille cinq cents ».
  if (sawMille && courantSingleUnit) {
    courant = courant * 100;
  }
  return result + courant;
}

function extractNumberTokens(words: string[]): NumberToken[] {
  const tokens: NumberToken[] = [];
  let i = 0;
  while (i < words.length) {
    if (isNumberWord(words[i]) && words[i] !== 'et') {
      const start = i;
      const seq: string[] = [];
      while (i < words.length && isNumberWord(words[i])) {
        seq.push(words[i]);
        i++;
      }
      const clean = seq.filter((t) => t !== 'et');
      if (clean.length > 0) {
        tokens.push({ value: parseSequence(seq), start, end: i - 1 });
      }
    } else {
      if (/^\d+$/.test(words[i])) {
        tokens.push({ value: parseInt(words[i], 10), start: i, end: i });
      }
      i++;
    }
  }
  return tokens;
}

// ──────────────────────────────────────────────
// Marqueurs syntaxiques
// ──────────────────────────────────────────────

// Marqueurs AVANT le nombre → montant (« à 2000 », « pour 1000 »)
export const MARQUEURS_AVANT = new Set(['à', 'a', 'pour']);
// Lequel des deux, et ce que ça VEUT DIRE (voir ExtractionResult.lecturePrix) :
// « à » attache le montant à l'unité, « pour » au lot entier.
export const MARQUEURS_UNITAIRE = new Set(['à', 'a']);
export const MARQUEURS_TOTAL = new Set(['pour']);

/**
 * ARG-12 — « À » NE TRANCHE RIEN, ET LE PRENDRE POUR UNE DÉCISION ÉTAIT DÉJÀ
 * DEVINER.
 *
 * Le testeur du 23/09 : « 2 tas de piments à 1000 → il applique le prix
 * unitaire de 1000. À corriger. » Au marché, selon les habitudes, ce même
 * « à 1000 » veut dire 1 000 le tas OU 1 000 pour les deux. Trancher d'un
 * côté fait perdre de l'argent de l'autre : « 5 tas de gombos à 1500 »
 * posait 7 500 F au panier alors qu'elle pouvait vouloir dire 1 500.
 *
 * ARBITRAGE DE PATRICK : quand la quantité est multiple et qu'aucun mot ne
 * tranche, ON DEMANDE. Et seulement là — « l'ambiguïté n'est levée que
 * lorsqu'elle existe vraiment ». Une question de trop sur chaque vente ferait
 * abandonner l'outil aussi sûrement qu'un faux prix.
 *
 * CES MOTS-LÀ TRANCHENT VRAIMENT, eux. Ils nomment explicitement l'unité ou
 * l'ensemble ; il n'y a plus rien à demander.
 */
export const DIT_EXPLICITEMENT_UNITE = /\b(chacun|chacune|chaque|le unit[ée]|l'unit[ée]|la pi[èe]ce|le kilo|le kg|le tas|le sac|le panier|la botte|le r[ée]gime|le litre|le sachet|la bassine)(?![a-zàâçéèêëîïôûùüÿñ])/i;
export const DIT_EXPLICITEMENT_LOT = /\b(le tout|en tout|les deux|les trois|les quatre|les cinq|les six|l(es)? ensemble)(?![a-zàâçéèêëîïôûùüÿñ])/i;
/**
 * LA NÉGOCIATION PORTE SUR LE LOT — toujours. « Je te fais 1 300 » sur trois
 * tas, c'est 1 300 pour les trois : personne ne négocie à la hausse. Ces
 * tournures priment donc sur « à », parce qu'on dit « je te fais les trois
 * tas À 1 300 » sans que ce 1 300 devienne un prix unitaire.
 *
 * Volontairement étroit : des tournures qui désignent explicitement
 * l'ENSEMBLE ou le geste commercial, jamais un mot isolé qui pourrait
 * apparaître ailleurs.
 *
 * DEUX ABSENTES, ET CE N'EST PAS UN OUBLI. « Je te LAISSE 1 300 » et « AU
 * TOTAL 1 300 » sont bien des négociations en français de marché, mais la
 * grammaire d'encaissement les prend AVANT nous, et à raison : « laisse » y
 * vaut abandon (le doute profite au refus) et « total » y vaut « combien elle
 * doit ». Les mettre ici ne les rattraperait pas — la phrase n'arrive jamais
 * jusqu'à l'extraction — et laisserait croire qu'on les gère. Les réconcilier
 * demanderait de toucher cette grammaire-là, ce qui n'est pas ce lot.
 */
export const TOURNURES_TOTAL: string[] = [
  'je te fais', 'je te le fais', 'je te la fais', 'je te les fais',
  'je te mets', 'le tout', 'tout ca', 'tout ça', 'en tout',
  'dernier prix', 'prix final',
];
// Marqueurs APRÈS le nombre → montant (« 2000 francs », « 5000 FCFA »).
// FCFA/CFA ajoutés le 17/11/2026 (rapport de tests P4) : « J'ai vendu 10
// bananes à 5 000 FCFA » laissait le montant orphelin après la fusion des
// milliers — sans ce marqueur, le nombre collé à « FCFA » n'était pas lu
// comme un prix.
export const MARQUEURS_APRES = new Set(['francs', 'franc', 'fcfa', 'cfa']);
// Mots intermédiaires tolérés entre le nombre et le produit (pour la quantité)
export const MOTS_UNITE = new Set([
  'tas', 'sac', 'sacs', 'kilo', 'kilos', 'kilogramme', 'kilogrammes',
  'bidon', 'bidons', 'botte', 'bottes', 'sachet', 'sachets', 'boite', 'boites',
  'paquet', 'paquets', 'morceau', 'morceaux', 'litre', 'litres', 'régime', 'regime', 'regimes', 'régimes',
  'carton', 'cartons', 'caisse', 'caisses', 'bouteille', 'bouteilles', 'panier', 'paniers',
  'de',
]);

/**
 * LES NOMS D'OPÉRATION, PAS DES CHOSES QUI SE COMPTENT.
 *
 * Terrain : « Quand je veux enregistrer un vente, il ne comprend pas. »
 * `extraire` lisait l'article de « une vente » comme un nombre, et la phrase
 * de demande devenait une vente À UN FRANC. La même faute existait pour
 * « enregistrer une dépense » — plus grave encore, puisque la dépense, elle,
 * s'écrit vraiment.
 *
 * Un nombre collé devant un de ces mots ne compte AUCUN article : il ne dit
 * ni quantité ni prix. On le retire donc AVANT toute règle de précédence, pour
 * qu'il ne puisse pas devenir un montant par la règle de dernier recours.
 *
 * LISTE VOLONTAIREMENT ÉTROITE. « une caisse » ou « un panier » restent des
 * unités de vente (ils sont dans MOTS_UNITE) ; seuls les noms qui désignent
 * l'OPÉRATION elle-même sont ici.
 */
export const MOTS_OPERATION = new Set([
  'vente', 'ventes',
  'dépense', 'dépenses', 'depense', 'depenses',
  'recette', 'recettes', 'solde', 'soldes',
  'crédit', 'crédits', 'credit', 'credits',
  'dette', 'dettes', 'remboursement', 'remboursements',
  'ouverture', 'fermeture', 'inventaire',
]);

// ──────────────────────────────────────────────
// Normalisation
// ──────────────────────────────────────────────

// EXPORTÉE (VOIX-06) : les lecteurs purs du parcours guidé (`uniteDite`,
// `quantiteDite`) la réutilisent — l'apostrophe du téléphone est pliée ICI,
// une seule fois ; une seconde normalisation serait deux vérités.
export function normalise(text: string): string {
  return text
    .toLowerCase()
    // L'APOSTROPHE DU TÉLÉPHONE — F4NT, 01/10/2026, et c'est la cause d'un
    // « je n'ai pas compris » sur une phrase parfaitement transcrite.
    //
    // sherpa-onnx rend « un tas d'oignon » avec l'apostrophe TYPOGRAPHIQUE
    // (U+2019). Cette ligne existait déjà pour ça — et elle ne faisait RIEN :
    // sa classe de caractères contenait deux fois l'apostrophe DROITE (U+0027),
    // donc elle remplaçait U+0027 par U+0027. Vérifié dans tout l'historique du
    // fichier : U+2019 n'y a jamais figuré. Ce n'est pas une régression, c'est
    // une ligne née vide.
    //
    // CE QUE ÇA COÛTAIT, mesuré sur la transcription exacte du rapport :
    //   « un tas d'oignon » (U+0027) → produit oignon, quantité 1   ✓
    //   « un tas d'oignon » (U+2019) → produit NUL, et montant = 1  ✗
    // Le « un » de « un tas », privé de son produit, devenait UN FRANC. Une
    // information existait, et l'apostrophe la faisait changer de sens — le
    // motif que ce dépôt traque partout.
    //
    // LES CARACTÈRES SONT ÉCRITS EN ÉCHAPPEMENTS, délibérément. Un caractère
    // littéral peut se perdre (c'est ce qui est arrivé) ; `\u2019` ne peut pas.
    // U+2018/U+2019 apostrophes typographiques, U+02BC lettre apostrophe,
    // U+2032 prime — les quatre formes qu'un moteur de dictée peut rendre.
    .replace(/[\u2018\u2019\u02BC\u2032]/g, "'")
    .replace(/j'ai\b/g, "j' ai")
    .replace(/\bd'/g, 'de ')
    .replace(/\bl'/g, 'le ')
    .replace(/[.,!?;:]/g, ' ')
    .replace(/\s+/g, ' ')
    // ── FUSION DES MILLIERS — P4, rapport de tests du 17/11/2026 ──
    //
    // CE QUE ÇA COÛTAIT, mesuré sur la transcription exacte du rapport :
    //   « J'ai vendu 10 bananes à 5 000 FCFA » → montant lu = 5.
    //
    // Le STT écrit les milliers avec un séparateur — espace, espace
    // insécable, ou point (déjà plié en espace par la ligne au-dessus).
    // Chaque groupe repartait en UN mot : « 5 » et « 000 » devenaient deux
    // tokens, « 000 » valant zéro. Le montant dicté perdait la partie : « à
    // 5 000 » se lisait « à 5 », et la vente entière se décidait sur un
    // chiffre qu'elle n'avait jamais dit.
    //
    // LA RÈGLE, VOLONTAIREMENT ÉTROITE : un groupe de CHIFFRES suivi d'un
    // groupe de EXACTEMENT TROIS chiffres est un même nombre — « 5 000 » →
    // 5000, « 1 200 000 » → 1200000. Un groupe de 1-2 chiffres n'est JAMAIS
    // fusionné (« 2 15 » reste deux nombres : quantité 2, montant 15), et
    // un mot entre deux nombres empêche la fusion (« 10 bananes 5 000 » ne
    // touche pas au « 10 »). Les quantités écrites normalement (« 10
    // bananes ») ne changent pas de sens.
    .replace(/(?<=\d) (\d{3})(?!\d)/g, '$1')
    .trim();
}

// ──────────────────────────────────────────────
// Extraction principale
// ──────────────────────────────────────────────

export function extraire(transcription: string): ExtractionResult {
  const texte = normalise(transcription);
  const mots = texte.split(' ').filter(Boolean);

  // 1. Intention — premier mot-clé trouvé
  let intention: Intention | null = null;
  for (const mot of mots) {
    if (mot in INTENTIONS_MAP) { intention = INTENTIONS_MAP[mot]; break; }
  }

  // 2. Produit — bigrammes d'abord (exhaustifs), puis unigrammes
  //    On épuise TOUS les bigrammes avant de regarder les unigrammes.
  let produit: string | null = null;
  let produitStart = -1;
  let produitEnd = -1;

  for (let i = 0; i < mots.length - 1; i++) {
    const bi = `${mots[i]} ${mots[i + 1]}`;
    if (bi in PRODUITS_FORMES) {
      produit = PRODUITS_FORMES[bi];
      produitStart = i;
      produitEnd = i + 1;
      break;
    }
  }
  if (!produit) {
    for (let i = 0; i < mots.length; i++) {
      if (mots[i] in PRODUITS_FORMES) {
        produit = PRODUITS_FORMES[mots[i]];
        produitStart = i;
        produitEnd = i;
        break;
      }
    }
  }

  let uniteParlee: string | null = null;

  // La négociation se lit sur la PHRASE ENTIÈRE, pas sur le voisinage du
  // nombre : « les trois tas, je te fais 1 300 » a son geste commercial loin
  // du montant. Sans accent, pour que « ça » et « ca » se valent.
  const sansAccent = texte.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const negociationDuLot = TOURNURES_TOTAL.some(
    (tour) => sansAccent.includes(tour.normalize('NFD').replace(/[̀-ͯ]/g, '')),
  );

  // 3. Tokens numériques
  //    « une VENTE », « un vente », « deux dépenses » : le nombre annonce une
  //    OPÉRATION, pas un article ni un prix. Il est retiré ici, une seule
  //    fois, pour toutes les règles qui suivent (voir MOTS_OPERATION).
  const numTokens = extractNumberTokens(mots)
    .filter((tok) => !(mots[tok.end + 1] && MOTS_OPERATION.has(mots[tok.end + 1])));
  if (numTokens.length === 0) return { intention, produit, quantite: null, montant: null, uniteParlee, lecturePrix: null };

  // ────────────────────────────────────────────────────────────────────
  // RÈGLES DE PRÉCÉDENCE — immuable, chaque règle s'applique ou non,
  // une règle plus prioritaire ne peut pas être écrasée par une suivante.
  // ────────────────────────────────────────────────────────────────────

  // Étape A : marquer chaque token comme candidat montant ou candidat quantité
  // selon ses marqueurs syntaxiques UNIQUEMENT.
  // Un token marqué est définitivement assigné — l'adjacence ne le touche pas.

  const marqueMontant = new Set<number>(); // index dans numTokens
  const marqueQuantite = new Set<number>();
  // Le mot qui introduit chaque montant reconnu — c'est lui qui dira si le
  // chiffre est un prix unitaire ou le prix du lot.
  const motAvantMontant = new Map<number, string>();

  for (let idx = 0; idx < numTokens.length; idx++) {
    const tok = numTokens[idx];
    const avant = tok.start > 0 ? mots[tok.start - 1] : null;
    const apres = tok.end + 1 < mots.length ? mots[tok.end + 1] : null;

    if ((avant && MARQUEURS_AVANT.has(avant)) || (apres && MARQUEURS_APRES.has(apres))) {
      marqueMontant.add(idx);
      if (avant && MARQUEURS_AVANT.has(avant)) motAvantMontant.set(idx, avant);
    }
  }

  // Étape B : parmi les tokens NON marqués, chercher un candidat quantité
  // = token qui précède le produit avec uniquement des mots d'unité entre eux.
  if (produitStart >= 0) {
    for (let idx = 0; idx < numTokens.length; idx++) {
      if (marqueMontant.has(idx)) continue; // déjà assigné → ne pas toucher
      const tok = numTokens[idx];
      if (tok.end >= produitStart) continue; // doit être avant le produit
      // Vérifie les mots intermédiaires
      let tousValides = true;
      for (let k = tok.end + 1; k < produitStart; k++) {
        if (!MOTS_UNITE.has(mots[k])) { tousValides = false; break; }
      }
      if (tousValides) {
        marqueQuantite.add(idx);
        // On retient au passage le mot d'unité prononcé (« un TAS de piment »).
        // « de » n'en est pas un : c'est une liaison, elle ne dit rien du prix.
        for (let k = tok.end + 1; k < produitStart; k++) {
          if (mots[k] !== 'de') { uniteParlee = mots[k]; break; }
        }
        break; // un seul candidat quantité par adjacence
      }
    }
  }

  // Étape C : résoudre à partir des marques
  let montant: number | null = null;
  let quantite: number | null = null;
  let lecturePrix: 'unitaire' | 'total' | null = null;
  let aDitA = false;

  if (marqueMontant.size > 0) {
    const idxMontant = Math.max(...marqueMontant);
    montant = numTokens[idxMontant].value; // prend le dernier marqué montant
    // C'EST SON MOT QUI TRANCHE, pas notre devinette. « à » → prix de l'unité,
    // « pour » → prix du lot. « 2000 francs » sans préposition ne dit rien :
    // on laisse `null`, et l'aval demandera plutôt que d'inventer.
    const intro = motAvantMontant.get(idxMontant);
    // ARG-12 — L'ORDRE COMPTE. Un mot qui nomme EXPLICITEMENT l'unité ou le
    // lot prime sur la préposition : « à 1000 chacun » n'a rien d'ambigu,
    // « les deux tas à 1000 » non plus. On les lit AVANT de regarder « à ».
    if (DIT_EXPLICITEMENT_LOT.test(texte)) lecturePrix = 'total';
    else if (DIT_EXPLICITEMENT_UNITE.test(texte)) lecturePrix = 'unitaire';
    else if (intro && MARQUEURS_TOTAL.has(intro)) lecturePrix = 'total';
    else if (intro && MARQUEURS_UNITAIRE.has(intro)) {
      // « À » SEUL NE DIT RIEN QUAND IL Y EN A PLUSIEURS. On retient qu'il a
      // été prononcé ; la décision attend de connaître la quantité, juste
      // dessous — sur une seule unité il n'existe aucune autre lecture, et
      // demander serait une question pour rien.
      aDitA = true;
    }
  }
  if (marqueQuantite.size > 0) {
    quantite = numTokens[Math.min(...marqueQuantite)].value;
  }



  // Étape D : tokens non encore assignés → heuristique de dernier recours
  const assignes = new Set([...marqueMontant, ...marqueQuantite]);
  const libres = numTokens.filter((_, idx) => !assignes.has(idx));

  if (montant === null && quantite === null) {
    // Aucun marqueur du tout → plus grand = montant, plus petit = quantité
    const sorted = [...libres].sort((a, b) => b.value - a.value);
    if (sorted.length >= 1) montant = sorted[0].value;
    if (sorted.length >= 2) quantite = sorted[1].value;
  } else if (montant !== null && quantite === null) {
    // Un libre restant → quantité
    const autre = libres.find((t) => t.value !== montant);
    if (autre) quantite = autre.value;
  } else if (montant === null && quantite !== null) {
    // Un libre restant → montant
    const autre = libres.find((t) => t.value !== quantite);
    if (autre) montant = autre.value;
    else if (libres.length > 0) montant = libres[0].value;
  }

  // Étape E : cas solde sans marqueur — le seul nombre est montant
  if (intention === 'solde' && montant === null && quantite !== null) {
    montant = quantite;
    quantite = null;
  }

  // La négociation porte sur le lot, et elle prime : « les trois tas, je te
  // fais 1 300 » reste 1 300 pour les trois, même si un « à » traîne dans la
  // phrase. Personne ne négocie à la hausse.
  if (negociationDuLot && montant != null) lecturePrix = 'total';

  // ARG-12 — L'AMBIGUÏTÉ N'EXISTE QU'AU PLURIEL, ET LA QUANTITÉ N'EST SÛRE
  // QU'ICI. L'heuristique de dernier recours (étape D) peut encore l'assigner
  // plus haut ; décider avant elle faisait lire « 2 tas à 1000 » comme une
  // seule unité. « un tas à 1000 » ne peut vouloir dire qu'une chose ;
  // « 2 tas à 1000 » en veut dire deux. On ne laisse donc `null` — c'est-à-dire
  // « demande » — que là où la question a un sens. Patrick : « l'ambiguïté
  // n'est levée que lorsqu'elle existe vraiment ».
  if (aDitA && lecturePrix === null && (quantite == null || quantite <= 1)) {
    lecturePrix = 'unitaire';
  }

  return { intention, produit, quantite, montant, uniteParlee, lecturePrix };
}

// ──────────────────────────────────────────────
// Comparaison champ par champ
// ──────────────────────────────────────────────

export interface CompField {
  ok: boolean;
  obtenu: string | number | null;
  attendu: string | number | null;
}

export interface Comparaison {
  intention: CompField;
  produit: CompField;
  quantite: CompField;
  montant: CompField;
  complet: boolean;
}

export function comparer(
  extrait: ExtractionResult,
  attendu: { intention: Intention | null; produit: string | null; quantite: number | null; montant: number | null }
): Comparaison {
  const f = (ob: string | number | null, at: string | number | null): CompField => ({
    ok: at === null ? ob === null : ob === at,
    obtenu: ob,
    attendu: at,
  });

  const champIntention = f(extrait.intention, attendu.intention);
  const champProduit = f(extrait.produit, attendu.produit);
  const champQuantite = f(extrait.quantite, attendu.quantite);
  const champMontant = f(extrait.montant, attendu.montant);
  const complet = champIntention.ok && champProduit.ok && champQuantite.ok && champMontant.ok;

  return { intention: champIntention, produit: champProduit, quantite: champQuantite, montant: champMontant, complet };
}
