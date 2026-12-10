/**
 * STUB d'AppContext pour l'APERÇU VISUEL du marché virtuel.
 * Aucune session serveur, aucun réseau. Le composant en mode démo n'appelle que
 * `user` (identifiant) : le reste du contexte n'est pas nécessaire ici.
 */
import { createContext, useContext } from 'react';

export interface User {
  id: string;
  role: string;
}

interface AppContextType {
  user: User | null;
  loading: boolean;
  accessToken: string | null;
}

const valeur: AppContextType = {
  user: { id: 'demo', role: 'marchand' },
  loading: false,
  accessToken: null,
};

export const AppContext = createContext<AppContextType>(valeur);

export function useApp() {
  return useContext(AppContext);
}
