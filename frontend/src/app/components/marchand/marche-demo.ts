/**
 * Marché virtuel — données de DÉMONSTRATION.
 *
 * Uniquement pour l'aperçu visuel (`/apercu-marche`, captures d'écran) : le
 * parcours réel lit les publications du serveur et crée de vraies commandes.
 * Ces valeurs reprennent exactement la proposition de design (riz de Yao
 * Koffi à Abengourou, tomates de la Coopérative Espoir, commande JU-2084…)
 * afin que les captures soient fidèles à la maquette.
 */
import type { ProduitMarche } from './marcheVoix';

export const PRODUITS_DEMO: ProduitMarche[] = [
  {
    id: 'riz-local',
    nom: 'Riz local parfumé',
    emoji: '🍚',
    vendeurType: 'producteur',
    vendeurNom: 'Yao Koffi',
    vendeurId: 'yao-koffi',
    localisation: 'Abengourou',
    prix: 18000,
    unite: 'sac',
    stock: 12,
    categorie: 'cereales',
    statut: 'disponible',
    description: 'Qualité premium · récolte récente',
    note: 4.8,
    conditionsVente: 'Retrait possible demain ou livraison au marché d’Adjamé.',
  },
  {
    id: 'tomates-fraiches',
    nom: 'Tomates fraîches',
    emoji: '🍅',
    vendeurType: 'cooperative',
    vendeurNom: 'Coopérative Espoir',
    vendeurId: 'coop-espoir',
    localisation: 'Abidjan',
    prix: 500,
    unite: 'tas',
    stock: 40,
    categorie: 'legumes',
    statut: 'disponible',
    description: 'Récolté ce matin',
    note: 4.6,
    conditionsVente: 'Retrait au point de la coopérative ou livraison au marché d’Adjamé.',
  },
  {
    id: 'oignons-sec',
    nom: 'Oignons secs',
    emoji: '🧅',
    vendeurType: 'producteur',
    vendeurNom: 'Fatou Bamba',
    vendeurId: 'fatou-bamba',
    localisation: 'Bouaké',
    prix: 1500,
    unite: 'tas',
    stock: 25,
    categorie: 'legumes',
    statut: 'disponible',
    description: 'Gros calibre · bien sec',
    note: 4.4,
    conditionsVente: 'Livraison à Adjamé le jeudi.',
  },
  {
    id: 'banane-plantain',
    nom: 'Banane plantain',
    emoji: '🍌',
    vendeurType: 'producteur',
    vendeurNom: 'Yao Kouadio',
    vendeurId: 'yao-kouadio',
    localisation: 'Daloa',
    prix: 2500,
    unite: 'régime',
    stock: 18,
    categorie: 'legumes',
    statut: 'disponible',
    description: 'Mûre à point',
    note: 4.7,
    conditionsVente: 'Retrait possible demain ou livraison au marché d’Adjamé.',
  },
  {
    id: 'piment-frais',
    nom: 'Piment frais',
    emoji: '🌶️',
    vendeurType: 'producteur',
    vendeurNom: 'Yao Kouadio',
    vendeurId: 'yao-kouadio',
    localisation: 'Yamoussoukro',
    prix: 1200,
    unite: 'kg',
    stock: 30,
    categorie: 'legumes',
    statut: 'disponible',
    description: 'Récolte du matin',
    note: 4.5,
    conditionsVente: 'Livraison à Adjamé demain.',
  },
  {
    id: 'mais-local',
    nom: 'Maïs',
    emoji: '🌽',
    vendeurType: 'producteur',
    vendeurNom: 'Yao Kouadio',
    vendeurId: 'yao-kouadio',
    localisation: 'Korhogo',
    prix: 8500,
    unite: 'sac',
    stock: 12,
    categorie: 'cereales',
    statut: 'disponible',
    description: 'Maïs sec de qualité',
    note: 4.6,
    conditionsVente: 'Retrait possible demain.',
  },
];

export interface CommandeAffichee {
  id: string;
  articles: string;
  total: number;
  date: string;
  statut: 'en-preparation' | 'en-cours' | 'livree' | 'terminee';
  badge: string;
  vendeurNom?: string;
  vendeurId?: string;
  evaluation?: boolean;
}

export const COMMANDES_DEMO: CommandeAffichee[] = [
  {
    id: 'JU-2084',
    articles: 'Riz local + tomates',
    total: 19500,
    date: 'demain',
    statut: 'en-preparation',
    badge: 'En préparation',
    vendeurNom: 'Yao Koffi',
    vendeurId: 'yao-koffi',
  },
  {
    id: 'JU-2079',
    articles: 'Oignons · 3 tas',
    total: 4500,
    date: 'hier',
    statut: 'terminee',
    badge: 'Terminée',
    vendeurNom: 'Fatou Bamba',
    vendeurId: 'fatou-bamba',
    evaluation: true,
  },
  {
    id: 'JU-2050',
    articles: 'Maïs · 2 sacs',
    total: 14000,
    date: 'la semaine dernière',
    statut: 'livree',
    badge: 'Livrée',
    vendeurNom: 'Coopérative Espoir',
    vendeurId: 'coop-espoir',
  },
];

/** Panier de démonstration : riz + tomates, comme la maquette. */
export const PANIER_DEMO: Record<string, number> = { 'riz-local': 1, 'tomates-fraiches': 1 };

/** Coût de livraison estimé du parcours de démonstration. */
export const LIVRAISON_DEMO = 1000;

/** Solde Keiwa affiché dans la maquette. */
export const SOLDE_KEIWA_DEMO = 42500;

/** 18 500 → « 18 500 » (espace fine insécable, comme les montants de la maquette). */
export function formatFcfa(montant: number): string {
  const arrondi = Math.round(montant);
  return arrondi.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' F';
}

/** « 4,8 » à la française. */
export function formatNote(note: number): string {
  return note.toFixed(1).replace('.', ',');
}

/** Étoiles pleines / vides sur cinq. */
export function etoiles(note: number): string {
  const arrondi = Math.round(note);
  return '★'.repeat(Math.min(5, Math.max(0, arrondi))) + '☆'.repeat(Math.max(0, 5 - arrondi));
}
