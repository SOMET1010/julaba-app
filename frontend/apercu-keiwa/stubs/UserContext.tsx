/**
 * STUB de UserContext pour l'APERÇU VISUEL du portefeuille KEIWA.
 * Aucune session serveur, aucun réseau : en mode démo le composant lit le
 * profil de la maquette (keiwa-demo.ts) — ce stub ne sert qu'à satisfaire
 * useUser().
 */
export interface Utilisateur {
  id: string;
  role: string;
  prenoms: string;
  nom: string;
  telephone: string;
  commune?: string;
}

const utilisateur: Utilisateur = {
  id: 'demo',
  role: 'marchand',
  prenoms: 'Awa',
  nom: 'Kouassi',
  telephone: '0708091011',
  commune: 'Abidjan',
};

export function useUser() {
  return { user: utilisateur };
}
