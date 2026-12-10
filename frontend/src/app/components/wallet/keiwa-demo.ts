/**
 * KEIWA — données de DÉMONSTRATION.
 *
 * Uniquement pour l'aperçu visuel (`/apercu-keiwa`, captures d'écran) : le
 * portefeuille réel lit le solde et les mouvements du serveur (WalletContext)
 * et crée de vraies opérations. Ces valeurs reprennent exactement la
 * proposition de design « KEIWA — un portefeuille qui rassure » (Awa
 * Kouassi, solde 42 500 F, recharge mobile money de 25 000 F, envoi de
 * 10 000 F à Michelle Walebo, épargne 120 000 F vers un objectif de
 * 180 000 F, carte •••• 4812) afin que les captures soient fidèles à la
 * maquette.
 */

export interface MouvementKeiwa {
  id: string;
  libelle: string;
  detail: string;
  montant: number;
  sens: 'entree' | 'sortie';
  statut: 'confirme' | 'attente';
}

export interface ProfilKeiwa {
  prenoms: string;
  nom: string;
  telephone: string;
}

/** Titulaire de la maquette : Awa Kouassi, 07 08 09 10 11. */
export const PROFIL_DEMO: ProfilKeiwa = {
  prenoms: 'Awa',
  nom: 'Kouassi',
  telephone: '07 08 09 10 11',
};

/** Solde disponible affiché sur l'accueil de la maquette. */
export const SOLDE_KEIWA_DEMO = 42500;

/** Envoi de la maquette : 10 000 F à Michelle Walebo. */
export const ENVOI_DEMO = {
  telephone: '+225 07 26 26 26 26',
  destinataire: 'Michelle Walebo',
  montant: 10000,
  motif: 'Achat de stock',
};

/** Recharge de la maquette : 25 000 F par mobile money. */
export const RECHARGE_DEMO = 25000;

/** Épargne séparée (écran Banque) : 120 000 F vers 180 000 F. */
export const EPARGNE_DEMO = {
  solde: 120000,
  objectif: 180000,
  libelle: 'ouvrir un second étal',
};

/** Carte virtuelle de la maquette. */
export const CARTE_DEMO = { masque: '4812' };

/** Trois derniers mouvements de l'accueil (maquette). */
export const MOUVEMENTS_DEMO: MouvementKeiwa[] = [
  { id: 'm1', libelle: 'Recharge mobile money', detail: 'Aujourd’hui · 08:14', montant: 25000, sens: 'entree', statut: 'confirme' },
  { id: 'm2', libelle: 'Achat stock', detail: 'Hier · Coopérative Espoir', montant: 10000, sens: 'sortie', statut: 'confirme' },
  { id: 'm3', libelle: 'Vente reçue', detail: 'Hier · 12:20', montant: 8500, sens: 'entree', statut: 'confirme' },
];

/** Historique de l'écran Mouvements (maquette). */
export const MOUVEMENTS_HISTO_DEMO: MouvementKeiwa[] = [
  { id: 'h1', libelle: 'Recharge Orange Money', detail: '10 déc. · confirmée', montant: 25000, sens: 'entree', statut: 'confirme' },
  { id: 'h2', libelle: 'Transfert à Michelle', detail: '09 déc. · confirmé', montant: 10000, sens: 'sortie', statut: 'confirme' },
  { id: 'h3', libelle: 'Vente reçue', detail: '08 déc. · confirmé', montant: 8500, sens: 'entree', statut: 'confirme' },
];

/** Sept barres de l'aperçu du mois (hauteurs en %, maquette). */
export const BARRES_MOIS = [30, 52, 40, 68, 48, 82, 63];

/** Opérateurs mobile money acceptés par la recharge et le retrait. */
export type FournisseurMobile = 'orange' | 'mtn' | 'moov' | 'wave';

export const FOURNISSEURS_MOBILE: Array<{ id: FournisseurMobile; nom: string }> = [
  { id: 'orange', nom: 'Orange Money' },
  { id: 'mtn', nom: 'MTN' },
  { id: 'moov', nom: 'Moov' },
  { id: 'wave', nom: 'Wave' },
];

/** Libellés des types de mouvements réels (alignés sur WalletPage V1). */
export const LIBELLES_TYPE: Record<string, { libelle: string; entree: boolean }> = {
  RECHARGE: { libelle: 'Rechargement', entree: true },
  recharge: { libelle: 'Rechargement', entree: true },
  RETRAIT: { libelle: 'Retrait', entree: false },
  retrait: { libelle: 'Retrait', entree: false },
  PAIEMENT_ENVOYE: { libelle: 'Paiement envoyé', entree: false },
  paiement_envoye: { libelle: 'Paiement envoyé', entree: false },
  PAIEMENT_RECU: { libelle: 'Paiement reçu', entree: true },
  paiement_recu: { libelle: 'Paiement reçu', entree: true },
  TRANSFERT: { libelle: 'Transfert', entree: false },
  TRANSFERT_RECU: { libelle: 'Transfert reçu', entree: true },
  ESCROW_BLOQUE: { libelle: 'En attente', entree: false },
  ESCROW_LIBERE: { libelle: 'Libéré', entree: true },
  ESCROW_REMBOURSE: { libelle: 'Remboursé', entree: true },
  COMMISSION: { libelle: 'Commission', entree: true },
  credit: { libelle: 'Crédit', entree: true },
  debit: { libelle: 'Débit', entree: false },
  CREDIT: { libelle: 'Crédit', entree: true },
  DEBIT: { libelle: 'Débit', entree: false },
};

/** 18 500 → « 18 500 F » (espace fine insécable, comme la maquette). */
export function formatFcfa(montant: number): string {
  const arrondi = Math.round(montant);
  return arrondi.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' F';
}

/** « 0708091011 » → « 07 08 09 10 11 » (10 derniers chiffres). */
export function formatTelephone(chiffres: string): string {
  const propre = chiffres.replace(/\D/g, '').slice(-10);
  return propre.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}

/** Date réelle d'un mouvement : « 10 déc. » ou « 10 déc. · 08:14 ». */
export function formatDateMouvement(iso: string, avecHeure = false): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    const base = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    return avecHeure
      ? `${base} · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
      : base;
  } catch {
    return '—';
  }
}
