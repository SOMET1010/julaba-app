/**
 * STUB de WalletContext pour l'APERÇU VISUEL du portefeuille KEIWA.
 * Aucune requête réseau au chargement : en mode démo le composant n'appelle
 * jamais l'API — le portefeuille affiché vient de keiwa-demo.ts. Ce stub ne
 * sert qu'à satisfaire useWallet() et ses fonctions.
 */
export function useWallet() {
  return {
    keiwa: null,
    transactions: [],
    escrowPayments: [],
    loading: false,
    bloquerArgent: async () => '',
    libererArgent: async () => undefined,
    rembourserArgent: async () => undefined,
    recupererArgent: async () => undefined,
    getBalance: () => 0,
    getEscrowBalance: () => 0,
    getAvailableBalance: () => 0,
    canAfford: () => false,
    getTransactionHistory: () => [],
    getPendingEscrows: () => [],
    refreshKeiwa: async () => undefined,
  };
}
