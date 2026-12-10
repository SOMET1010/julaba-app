/**
 * STUB de CommandeContext pour l'APERÇU VISUEL du marché virtuel.
 * Aucune commande réelle : le mode démo simule la création. La liste vide
 * suffit à l'écran (l'historique utilise les commandes de démonstration).
 */
import { createContext, useContext } from 'react';

export interface Commande {
  id: string;
  acheteurId: string;
  vendeurId: string;
  type?: string;
  produit: string;
  quantite: number;
  unite?: string;
  prixUnitaire: number;
  total: number;
  statut: 'en_attente' | 'confirmee' | 'en_cours' | 'en_livraison' | 'livree' | 'annulee' | 'litige';
  dateCommande: string;
  vendeurNom?: string;
  vendeurId?: string;
}

const valeur = {
  commandes: [] as Commande[],
  loading: false,
  creerCommandeDirecte: async (_donnees: unknown) => {},
};

export const CommandeContext = createContext(valeur);

export function useCommande() {
  return useContext(CommandeContext);
}
