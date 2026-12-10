/**
 * Marché virtuel — compréhension des commandes vocales (français), par étape.
 *
 * But : transformer une phrase dite (« Je cherche du riz », « Ajoute deux
 * sacs », « Livraison au marché », « Je paie avec Keiwa »…) en une action du
 * parcours. Fonctions PURES (aucun React, aucun DOM) pour être testées et
 * réutilisées : l'écran MarcheVirtuelV2 les appelle depuis le hook
 * useMarcheVoix (Web Speech API du navigateur).
 *
 * Vocabulaire : on travaille sur du texte normalisé (minuscules, sans
 * accents, sans ponctuation). Les montants ne sont JAMAIS interprétés ici :
 * le marché ne manipule pas d'argent saisi à la voix — il confirme un panier
 * déjà constitué (cf. doctrine argent parlé de l'app).
 */

export type EtapeMarche =
  | 'decouverte'
  | 'produit'
  | 'panier'
  | 'reception'
  | 'paiement'
  | 'pin'
  | 'confirmation'
  | 'historique';

export const ETAPES_MARCHE: readonly EtapeMarche[] = [
  'decouverte', 'produit', 'panier', 'reception', 'paiement', 'pin', 'confirmation', 'historique',
];

/** Exemples dits à l'utilisateur, un par étape (bulle « Tu peux dire : »). */
export const EXEMPLES_VOIX: Record<EtapeMarche, string> = {
  decouverte: 'Je cherche du riz',
  produit: 'Ajoute deux sacs',
  panier: 'Choisis la réception',
  reception: 'Livraison au marché',
  paiement: 'Je paie avec Keiwa',
  pin: 'Un deux trois quatre, puis valide',
  confirmation: 'Suivre ma commande',
  historique: 'Commandes en cours',
};

export interface ProduitMarche {
  id: string;
  nom: string;
  emoji: string;
  image?: string;
  vendeurType: 'producteur' | 'cooperative';
  vendeurNom: string;
  vendeurId: string;
  localisation: string;
  prix: number;
  unite: string;
  stock: number;
  categorie: string;
  statut: 'disponible' | 'stock-faible' | 'epuise';
  description: string;
  note?: number;
  conditionsVente?: string | null;
}

export type MethodePaiementVoix = 'keiwa' | 'mobile_money' | 'cash';
export type OperateurMobileVoix = 'orange' | 'mtn' | 'moov';

export type ActionVoix =
  | { type: 'rechercher'; requete: string }
  | { type: 'categorie'; categorie: string }
  | { type: 'pres de moi' }
  | { type: 'onglet'; onglet: string }
  | { type: 'panier' }
  | { type: 'commandes' }
  | { type: 'marche' }
  | { type: 'retour' }
  | { type: 'quantite'; quantite: number }
  | { type: 'ajouter'; quantite?: number }
  | { type: 'negocier' }
  | { type: 'vider' }
  | { type: 'retirer'; produitId?: string }
  | { type: 'aller reception' }
  | { type: 'reception'; mode: 'livraison' | 'retrait' }
  | { type: 'livrer autre' }
  | { type: 'paiement'; methode: MethodePaiementVoix; operateur?: OperateurMobileVoix }
  | { type: 'confirmer' }
  | { type: 'changer mode' }
  | { type: 'code'; code: string }
  | { type: 'valider' }
  | { type: 'annuler' }
  | { type: 'suivre' }
  | { type: 'continuer' }
  | { type: 'aide' }
  | { type: 'evaluer' }
  | { type: 'inconnu' };

/** Supprime les accents (NFD) et ramène le texte à des mots séparés par des espaces. */
export function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const NOMBRES: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7,
  huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14,
  quinze: 15, seize: 16, vingt: 20, cinquante: 50, cent: 100,
};

/**
 * Quantité dite dans une phrase (« deux sacs », « 3 tas », « un régime »).
 * Retourne `null` si aucune quantité n'est détectée — l'appelant décide de la
 * valeur par défaut (jamais ici : « un riz » et « un sac » ne veulent pas dire
 * la même chose selon l'étape).
 */
export function extraireQuantite(texte: string): number | null {
  const n = normaliser(texte);
  const chiffres = n.match(/\d+/);
  if (chiffres) {
    const valeur = parseInt(chiffres[0], 10);
    if (Number.isFinite(valeur)) return valeur;
  }
  for (const mot of n.split(' ')) {
    if (mot in NOMBRES) return NOMBRES[mot];
  }
  return null;
}

/** Code PIN dit en mots (« un deux trois quatre ») ou en chiffres. */
export function extraireCodePin(texte: string): string {
  const n = normaliser(texte);
  const chiffresMots: Record<string, string> = {
    zero: '0', un: '1', une: '1', deux: '2', trois: '3', quatre: '4',
    cinq: '5', six: '6', sept: '7', huit: '8', neuf: '9',
  };
  const chiffres: string[] = [];
  for (const mot of n.split(' ')) {
    if (/^\d$/.test(mot)) chiffres.push(mot);
    else if (mot in chiffresMots) chiffres.push(chiffresMots[mot]);
  }
  const code = chiffres.join('');
  return code.length >= 4 ? code.slice(0, 4) : '';
}

/** Variantes de noms courants sur les marchés ivoiriens. */
const MOTS_PRODUITS: Record<string, string[]> = {
  riz: ['riz'],
  tomate: ['tomate', 'tomates'],
  oignon: ['oignon', 'oignons'],
  mais: ['mais'],
  igname: ['igname', 'ignames'],
  banane: ['banane', 'bananes', 'plantain'],
  piment: ['piment', 'piments'],
  aubergine: ['aubergine', 'aubergines'],
  gombo: ['gombo', 'gombos'],
  arachide: ['arachide', 'arachides'],
  mil: ['mil'],
  sorgho: ['sorgho'],
  ble: ['ble'],
  cafe: ['cafe'],
  cacao: ['cacao'],
  mangue: ['mangue', 'mangues'],
  ananas: ['ananas'],
  orange: ['orange', 'oranges'],
  papaye: ['papaye'],
};

/** Retrouve un produit cité dans la phrase (nom exact puis mot-clé marché). */
export function trouverProduit(texte: string, produits: ProduitMarche[]): ProduitMarche | null {
  const n = normaliser(texte);
  if (!n || produits.length === 0) return null;
  for (const p of produits) {
    const nom = normaliser(p.nom);
    if (nom && (n.includes(nom) || nom.includes(n))) return p;
  }
  for (const p of produits) {
    const nom = normaliser(p.nom);
    for (const variantes of Object.values(MOTS_PRODUITS)) {
      if (variantes.some((v) => nom.includes(v) && n.includes(v))) return p;
    }
  }
  return null;
}

const CATEGORIES: Array<{ id: string; mots: string[] }> = [
  { id: 'tous', mots: ['tout', 'tous', 'toute', 'toutes'] },
  { id: 'cereales', mots: ['cereale', 'cereales'] },
  { id: 'legumes', mots: ['legume', 'legumes'] },
  { id: 'fruits', mots: ['fruit', 'fruits'] },
  { id: 'epices', mots: ['epice', 'epices'] },
];

function categorieDepuisTexte(n: string): string | null {
  for (const c of CATEGORIES) {
    if (c.mots.some((m) => n.includes(m))) return c.id;
  }
  return null;
}

/** Enlève « je cherche / je voudrais / du / un… » pour garder le nom cherché. */
function nettoyerRequete(n: string): string {
  const sansVerbe = n.replace(/^(?:je|j|tu)?\s*(?:cherche|trouve|recherche|veux|voudrais|vois)\s*/, '');
  const sansArticle = sansVerbe.replace(/^(?:du|de la|des|un|une|le|la|les)\s+/, '');
  return sansArticle.trim() || n;
}

function operateurDepuisTexte(n: string): OperateurMobileVoix | undefined {
  if (n.includes('orange')) return 'orange';
  if (n.includes('mtn')) return 'mtn';
  if (n.includes('moov')) return 'moov';
  return undefined;
}

/**
 * Interprète une phrase selon l'étape du parcours.
 *
 * L'ordre de lecture compte : les commandes globales (« retour », « aide »)
 * passent en premier, puis les commandes propres à l'étape. Les actions
 * sensibles (paiement, validation) exigent un verbe explicite — on ne lance
 * jamais une commande sur un simple nom de produit.
 */
export function interpreterCommande(
  etape: EtapeMarche,
  texte: string,
  produits: ProduitMarche[] = [],
): ActionVoix {
  const n = normaliser(texte);
  if (!n) return { type: 'inconnu' };

  // ── Commandes comprises partout ────────────────────────────────────────
  if (n === 'aide' || n.startsWith('aide') || n.includes("j ai besoin d aide") || n.includes('explique')) {
    return { type: 'aide' };
  }
  if (n === 'retour' || n.includes('retour en arriere') || n === 'reviens' || n === 'precedent') {
    return { type: 'retour' };
  }
  if (n.includes('annule') || n.includes('annuler')) return { type: 'annuler' };

  // ── Par étape ──────────────────────────────────────────────────────────
  switch (etape) {
    case 'decouverte': {
      if (n.includes('panier')) return { type: 'panier' };
      if (n.includes('commande') || n.includes('historique')) return { type: 'onglet', onglet: 'historique' };
      if (n.includes('cooperative')) return { type: 'onglet', onglet: 'cooperatives' };
      if (n.includes('producteur')) return { type: 'onglet', onglet: 'producteurs' };
      if (n.includes('pres de moi') || n.includes('pres de chez moi') || n.includes('tout pres')) {
        return { type: 'pres de moi' };
      }
      const categorie = categorieDepuisTexte(n);
      if (categorie) return { type: 'categorie', categorie };
      if (n.includes('cherch') || n.includes('trouv') || n.includes('recherch') || n.includes('veux') || n.includes('voudrais')) {
        const produit = trouverProduit(n, produits);
        return { type: 'rechercher', requete: produit ? produit.nom : nettoyerRequete(n) };
      }
      const produit = trouverProduit(n, produits);
      if (produit) return { type: 'rechercher', requete: produit.nom };
      return { type: 'inconnu' };
    }

    case 'produit': {
      if (n.includes('negoci') || n.includes('autre prix') || n.includes('proposer un prix')) {
        return { type: 'negocier' };
      }
      if (n.includes('ajout') || n.includes('prend') || n.includes('mets') || n.includes('veux') || n.includes('voudrais')) {
        const quantite = extraireQuantite(n);
        return { type: 'ajouter', quantite: quantite ?? undefined };
      }
      const quantite = extraireQuantite(n);
      if (quantite !== null) return { type: 'quantite', quantite };
      return { type: 'inconnu' };
    }

    case 'panier': {
      if (n.includes('vide') && n.includes('panier')) return { type: 'vider' };
      if (n.includes('enleve') || n.includes('retire') || n.includes('supprime') || n.includes('annule')) {
        const produit = trouverProduit(n, produits);
        return { type: 'retirer', produitId: produit?.id };
      }
      if (n.includes('reception') || n.includes('recev') || n.includes('choisir') || n.includes('valide') || n.includes('commande')) {
        return { type: 'aller reception' };
      }
      if (n.includes('continuer') || n.includes('retour')) return { type: 'retour' };
      return { type: 'inconnu' };
    }

    case 'reception': {
      if (n.includes('livraison') || n.includes('livre') || n.includes('a domicile')) {
        return { type: 'reception', mode: 'livraison' };
      }
      if (n.includes('retrait') || n.includes('retire') || n.includes('recuper') || n.includes('je vais chercher')) {
        return { type: 'reception', mode: 'retrait' };
      }
      if (n.includes('quelqu un') || n.includes('autre personne') || n.includes('pour elle') || n.includes('pour lui')) {
        return { type: 'livrer autre' };
      }
      if (n.includes('paiement') || n.includes('payer') || n.includes('confirme') || n.includes('continuer') || n.includes('c est bon')) {
        return { type: 'confirmer' };
      }
      return { type: 'inconnu' };
    }

    case 'paiement': {
      if (n.includes('keiwa') || n.includes('portefeuille') || n.includes('wallet')) {
        return { type: 'paiement', methode: 'keiwa' };
      }
      const operateur = operateurDepuisTexte(n);
      if (operateur) return { type: 'paiement', methode: 'mobile_money', operateur };
      if (n.includes('mobile money') || n.includes('mobile')) {
        return { type: 'paiement', methode: 'mobile_money' };
      }
      if (n.includes('espece') || n.includes('cash') || n.includes('a la livraison')) {
        return { type: 'paiement', methode: 'cash' };
      }
      if (n.includes('changer')) return { type: 'changer mode' };
      if (n.includes('confirme') || n.includes('valide') || n.includes('paiement') || n.includes('c est bon')) {
        return { type: 'confirmer' };
      }
      return { type: 'inconnu' };
    }

    case 'pin': {
      if (n.includes('valide') || n.includes('confirme') || n === 'ok') return { type: 'valider' };
      const code = extraireCodePin(n);
      if (code) return { type: 'code', code };
      return { type: 'inconnu' };
    }

    case 'confirmation': {
      if (n.includes('suivre') || n.includes('suivi') || n.includes('commande')) return { type: 'suivre' };
      if (n.includes('continuer') || n.includes('achat') || n.includes('marche')) return { type: 'continuer' };
      return { type: 'inconnu' };
    }

    case 'historique': {
      if (n.includes('en cours')) return { type: 'onglet', onglet: 'en cours' };
      if (n.includes('termine')) return { type: 'onglet', onglet: 'terminees' };
      if (n.includes('eval')) return { type: 'evaluer' };
      if (n.includes('signale')) return { type: 'aide' };
      if (n.includes('retour') || n.includes('marche')) return { type: 'retour' };
      return { type: 'inconnu' };
    }

    default:
      return { type: 'inconnu' };
  }
}
