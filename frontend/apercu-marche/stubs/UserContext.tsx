/**
 * STUB de UserContext pour l'APERÇU VISUEL du marché virtuel.
 * Une acheteuse fictive (Awa Kouassi), avec les champs lus par l'écran
 * (nom, téléphone, commune, PIN activé). Aucune écriture serveur.
 */
import { createContext, useContext } from 'react';

export interface UserData {
  id?: string;
  nom: string;
  prenoms: string;
  telephone: string;
  commune?: string;
  pinSecurityEnabled?: boolean;
}

const utilisateur: UserData = {
  id: 'demo',
  nom: 'Kouassi',
  prenoms: 'Awa',
  telephone: '07 08 09 10 11',
  commune: 'Abidjan',
  pinSecurityEnabled: true,
};

const valeur = {
  user: utilisateur,
  setUser: () => {},
  updateUser: () => {},
  logout: () => {},
};

export const UserContext = createContext(valeur);

export function useUser() {
  return useContext(UserContext);
}
