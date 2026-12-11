/**
 * Marché virtuel — parcours acheteur en 8 étapes, voix du navigateur à chaque
 * étape (proposition de design « Marché virtuel »).
 *
 * Le marché devient une promenade guidée : découvrir → offre produit →
 * panier → réception → paiement → PIN → confirmation → historique. La voix
 * (Web Speech API, voir useMarcheVoix) est disponible sur CHAQUE étape :
 * « Je cherche du riz », « Ajoute deux sacs », « Livraison au marché »,
 * « Je paie avec Keiwa », « Un deux trois quatre, puis valide »…
 *
 * Deux modes :
 *   · `demo` (aperçu `/apercu-marche` et captures) : données et actions
 *     simulées, aucun réseau, aucun micro ouvert — l'écoute est simulée ;
 *   · réel (route `/marchand/marche`) : publications du serveur, panier,
 *     commandes réelles via le contexte, vérification PIN serveur.
 *
 * Le module « marché virtuel » reste soumis à la garde modules hors pilote
 * (config/modulesPilote.ts) : ce fichier ne change rien à cette politique.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router';
import {
  Check, ChevronLeft, ChevronRight, Flag, Home, MapPin, Mic,
  Minus, Phone, Plus, Search, ShoppingCart, Store, User, Volume2, X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useUser } from '../../contexts/UserContext';
import { useCommande, type Commande } from '../../contexts/CommandeContext';
import { API_URL } from '../../utils/api';
import { apiRequest } from '../../services/api/api-client';
import { proposerNegociation } from '../../services/api/commandes-api';
import type { MobileOperatorId, PaymentMethodId } from '../../types/payment';
import tataAccueil from '../../../assets/redesign/tata-accueil.webp';
import { useMarcheVoix } from './useMarcheVoix';
import {
  ETAPES_MARCHE, EXEMPLES_VOIX, interpreterCommande,
  type EtapeMarche, type ProduitMarche,
} from './marcheVoix';
import {
  COMMANDES_DEMO, LIVRAISON_DEMO, PANIER_DEMO, PRODUITS_DEMO, SOLDE_KEIWA_DEMO,
  etoiles, formatFcfa, formatNote, type CommandeAffichee,
} from './marche-demo';
import './marche-virtuel-v2.css';

// ── Libellés et petits helpers d'affichage ──────────────────────────────────

const ONGLETS: Array<{ id: 'producteurs' | 'cooperatives' | 'historique'; label: string }> = [
  { id: 'producteurs', label: 'Producteurs' },
  { id: 'cooperatives', label: 'Coopératives' },
  { id: 'historique', label: 'Historique' },
];

const FILTRES: Array<{ id: string; label: string }> = [
  { id: 'tous', label: 'Tous' },
  { id: 'cereales', label: 'Céréales' },
  { id: 'legumes', label: 'Légumes' },
];

const LIBELLES_CATEGORIES: Record<string, string> = {
  tous: 'toutes les offres',
  cereales: 'les céréales',
  legumes: 'les légumes',
  fruits: 'les fruits',
  epices: 'les épices',
};

const OPERATEURS: Array<{ id: MobileOperatorId; nom: string }> = [
  { id: 'orange', nom: 'Orange Money' },
  { id: 'mtn', nom: 'MTN Mobile Money' },
  { id: 'moov', nom: 'Moov Money' },
];

const METHODES: Array<{ id: PaymentMethodId; nom: string }> = [
  { id: 'keiwa', nom: 'Keiwa' },
  { id: 'mobile_money', nom: 'Mobile money' },
  { id: 'cash', nom: 'Espèces à la réception' },
];

const AIDE_PAR_ETAPE: Record<EtapeMarche, string[]> = {
  decouverte: ['Je cherche du riz', 'Montre les légumes', 'Mon panier', 'Les commandes en cours'],
  produit: ['Ajoute deux sacs', 'Je prends un sac', 'Propose un autre prix', 'Retour au marché'],
  panier: ['Vide le panier', 'Enlève les tomates', 'Choisis la réception'],
  reception: ['Livraison au marché', 'Je vais retirer', 'Pour quelqu’un d’autre', 'Choisir le paiement'],
  paiement: ['Je paie avec Keiwa', 'Orange Money', 'Espèces à la réception', 'Confirme'],
  pin: ['Un deux trois quatre, puis valide', 'Valide le paiement', 'Annule'],
  confirmation: ['Suivre ma commande', 'Continuer mes achats'],
  historique: ['Commandes en cours', 'Commandes terminées', 'Évalue les vendeurs', 'Retour au marché'],
};

function telephoneValide(valeur: string): boolean {
  const chiffres = valeur.replace(/\s+/g, '').replace(/^\+?225/, '');
  return /^(01|05|07|25|27)\d{8}$/.test(chiffres);
}

function emojiCategorie(categorie: string): string {
  if (categorie === 'cereales') return '🌾';
  if (categorie === 'legumes') return '🥬';
  if (categorie === 'fruits') return '🍎';
  if (categorie === 'epices') return '🌶️';
  return '🧺';
}

/** Publication du serveur → produit du marché. */
function mapperPublication(p: any): ProduitMarche {
  const nom = String(p?.produit ?? 'Produit');
  const n = nom.toLowerCase();
  const categorie = ['riz', 'mais', 'maïs', 'mil', 'sorgho', 'blé', 'ble'].some((k) => n.includes(k))
    ? 'cereales'
    : ['tomate', 'piment', 'aubergine', 'gombo', 'oignon', 'carotte'].some((k) => n.includes(k))
      ? 'legumes'
      : ['banane', 'plantain', 'mangue', 'ananas', 'orange', 'citron', 'papaye'].some((k) => n.includes(k))
        ? 'fruits'
        : ['poivre', 'gingembre', 'épice', 'epice'].some((k) => n.includes(k))
          ? 'epices'
          : 'autres';
  return {
    id: String(p?.id ?? Math.random().toString(36).slice(2)),
    nom,
    emoji: emojiCategorie(categorie),
    image: p?.photo_url ?? undefined,
    vendeurType: (p?.user_role === 'cooperateur' || p?.user_role === 'marchand' || p?.type_marche === 'cooperative')
      ? 'cooperative'
      : 'producteur',
    vendeurNom: `${p?.producteur_prenom ?? ''} ${p?.producteur_nom ?? ''}`.trim()
      || (p?.user_role === 'marchand' ? 'Grossiste' : p?.user_role === 'cooperateur' ? 'Coopérative' : 'Producteur'),
    vendeurId: String(p?.user_id ?? ''),
    localisation: p?.localisation || p?.producteur_commune || 'Côte d’Ivoire',
    prix: Number(p?.prix_unitaire ?? 0),
    unite: p?.unite || 'kg',
    stock: Number(p?.quantite_disponible ?? 0),
    categorie,
    statut: 'disponible',
    description: p?.description || '',
    conditionsVente: p?.conditions_vente || null,
  };
}

function statutCommande(statut: Commande['statut']): CommandeAffichee['statut'] {
  if (statut === 'livree') return 'livree';
  if (statut === 'confirmee' || statut === 'en_cours' || statut === 'en_livraison') return 'en-cours';
  if (statut === 'annulee' || statut === 'litige') return 'terminee';
  return 'en-preparation';
}

function badgeStatut(statut: Commande['statut']): string {
  if (statut === 'livree') return 'Livrée';
  if (statut === 'en_livraison') return 'En livraison';
  if (statut === 'confirmee' || statut === 'en_cours') return 'En cours';
  if (statut === 'annulee') return 'Annulée';
  if (statut === 'litige') return 'Litige';
  return 'En attente';
}

function libelleMethode(methode: PaymentMethodId): string {
  if (methode === 'keiwa') return 'Keiwa';
  if (methode === 'mobile_money') return 'Mobile money';
  if (methode === 'cash') return 'Espèces à la réception';
  return 'Carte bancaire';
}

// ── Composants visuels réutilisables ───────────────────────────────────────

function BoutonMicro({ ecouter, actif, label = 'Parler à la voix' }: {
  ecouter: () => void; actif?: boolean; label?: string;
}) {
  return (
    <button type="button" className={`mv2-micro${actif ? ' mv2-micro--actif' : ''}`} onClick={ecouter} aria-label={label} title={label}>
      <Mic aria-hidden="true" />
    </button>
  );
}

function BoutonConsigne({ parler, ecouter, texte }: { parler: (texte: string, apresLecture?: () => void) => void; ecouter: () => void; texte: string }) {
  const lirePuisEcouter = () => {
    // Le micro est ouvert par le callback de fin réel de speechSynthesis,
    // jamais sur un délai arbitraire.
    parler(texte, ecouter);
  };
  return (
    <button type="button" className="mv2-consigne" onClick={lirePuisEcouter}>
      <Volume2 aria-hidden="true" />
      <span>Écouter la consigne</span>
    </button>
  );
}

function BulleVoix({ texte, fermer }: { texte: string; fermer: () => void }) {
  return (
    <div className="mv2-dit" role="status">
      <Mic aria-hidden="true" />
      <span>Tu as dit : « {texte} »</span>
      <button type="button" onClick={fermer} aria-label="Fermer la bulle"><X aria-hidden="true" /></button>
    </div>
  );
}


function NavigationInterne({ etape, aller, info }: {
  etape: EtapeMarche; aller: (etape: EtapeMarche) => void; info: (texte: string) => void;
}) {
  const items: Array<{ id: string; label: string; icone: typeof Home; action: () => void }> = [
    { id: 'accueil', label: 'Accueil', icone: Home, action: () => info('Accueil') },
    { id: 'keiwa', label: 'KEIWA', icone: Store, action: () => info('KEIWA') },
    { id: 'marche', label: 'Marché', icone: ShoppingCart, action: () => aller('decouverte') },
    { id: 'moi', label: 'Moi', icone: User, action: () => info('Aperçu : l’écran profil n’est pas inclus.') },
  ];
  return (
      <nav className="mv2-nav" aria-label="Navigation principale">
      {items.map((item) => {
        const Icone = item.icone;
        const actif = (item.id === 'marche' && etape === 'decouverte') || (item.id === 'commandes' && etape === 'historique');
        return (
          <button key={item.id} type="button" className={`mv2-nav-item${actif ? ' mv2-nav-item--actif' : ''}`} onClick={item.action}>
            <Icone aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
      <button type="button" className="mv2-nav-tantie" onClick={() => info('Parle à Tantie pour chercher un produit.')} aria-label="Parler à Tantie">
        <img src={tataAccueil} alt="Tantie" />
        <span>Tantie</span>
      </button>
    </nav>
  );
}

function CarteCommande({ commande, enCours, onEvaluer }: {
  commande: CommandeAffichee; enCours?: boolean; onEvaluer?: () => void;
}) {
  return (
    <div className="mv2-carte-commande">
      <div className="mv2-carte-entete">
        <b>#{commande.id}</b>
        <span className={`mv2-badge ${commande.statut === 'en-preparation' || commande.statut === 'en-cours' ? 'mv2-badge--orange' : 'mv2-badge--vert'}`}>
          {commande.badge}
        </span>
      </div>
      <span className="mv2-carte-texte">{commande.articles} · {formatFcfa(commande.total)}</span>
      {enCours && (
        <div className="mv2-chronologie mv2-chronologie--compacte">
          <div className="mv2-etape">
            <div className="mv2-etape-point">✓</div>
            <div><strong>Commande confirmée</strong>Aujourd’hui à 09:41</div>
          </div>
          <div className="mv2-etape mv2-etape--attente">
            <div className="mv2-etape-point">2</div>
            <div><strong>Confirmation des vendeurs</strong>En attente</div>
          </div>
        </div>
      )}
      {commande.evaluation && (
        <button type="button" className="mv2-evaluer" onClick={onEvaluer}>
          ★★★★★ Évaluer les vendeurs
        </button>
      )}
    </div>
  );
}

// ── Écran ─────────────────────────────────────────────────────────────────

function MarcheVirtuelBase({ demo = false }: { demo?: boolean }) {
  const navigate = useNavigate();
  const { user: appUser } = useApp();
  const { user } = useUser();
  const { commandes, creerCommandeDirecte } = useCommande();

  // ── État initial (mode aperçu : étape et voix pilotés par l'URL) ────────
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const etapeParam = params.get('etape') as EtapeMarche | null;
  const etapeInitiale: EtapeMarche = demo && etapeParam && (ETAPES_MARCHE as readonly string[]).includes(etapeParam)
    ? etapeParam
    : 'decouverte';
  const voixParam = demo ? params.get('voix') : null;
  const transcriptInitial = demo && voixParam === 'dire'
    ? (params.get('dit') || EXEMPLES_VOIX[etapeInitiale])
    : '';
  const panierInitial = demo && etapeInitiale !== 'decouverte' && etapeInitiale !== 'produit' && etapeInitiale !== 'historique'
    ? { ...PANIER_DEMO }
    : {};

  const [etape, setEtape] = useState<EtapeMarche>(etapeInitiale);
  const [produits, setProduits] = useState<ProduitMarche[]>(demo ? PRODUITS_DEMO : []);
  const [chargement, setChargement] = useState(!demo);
  const [recherche, setRecherche] = useState('');
  const [categorie, setCategorie] = useState('tous');
  const [presDeMoi, setPresDeMoi] = useState(false);
  const [onglet, setOnglet] = useState<'producteurs' | 'cooperatives' | 'historique'>('producteurs');
  const [panier, setPanier] = useState<Record<string, number>>(panierInitial);
  const [articleVolant, setArticleVolant] = useState<{
    emoji: string;
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null>(null);
  const [produit, setProduit] = useState<ProduitMarche | null>(demo ? PRODUITS_DEMO[0] : null);
  const [quantite, setQuantite] = useState(1);
  const [modeReception, setModeReception] = useState<'livraison' | 'retrait'>('livraison');
  const [livraisonTierce, setLivraisonTierce] = useState(false);
  const [nomReception, setNomReception] = useState(demo ? 'Awa Kouassi' : `${user?.prenoms ?? ''} ${user?.nom ?? ''}`.trim());
  const [telReception, setTelReception] = useState(demo ? '07 08 09 10 11' : user?.telephone ?? '');
  const [lieuReception, setLieuReception] = useState(demo ? 'Marché d’Adjamé' : user?.commune ?? '');
  const [modePaiement, setModePaiement] = useState<PaymentMethodId>('keiwa');
  const [operateur, setOperateur] = useState<MobileOperatorId | null>(null);
  const [soldeKeiwa, setSoldeKeiwa] = useState(demo ? SOLDE_KEIWA_DEMO : 0);
  const [pin, setPin] = useState(demo && etapeInitiale === 'pin' ? '123' : '');
  const [commandeConfirmee, setCommandeConfirmee] = useState<CommandeAffichee | null>(
    demo && etapeInitiale === 'confirmation'
      ? { ...COMMANDES_DEMO[0], articles: '2 articles' }
      : null,
  );
  const [ongletCommandes, setOngletCommandes] = useState<'en cours' | 'terminees'>('en cours');
  const [toast, setToast] = useState<{ texte: string; type?: 'ok' | 'erreur' | 'info' } | null>(null);
  const [aideOuverte, setAideOuverte] = useState(false);
  const [negociationOuverte, setNegociationOuverte] = useState(false);
  const [negociationQuantite, setNegociationQuantite] = useState(1);
  const [negociationPrix, setNegociationPrix] = useState(0);
  const [negociationMessage, setNegociationMessage] = useState('');
  const [signalementOuvert, setSignalementOuvert] = useState(false);
  const [signalementType, setSignalementType] = useState('fraude');
  const [signalementDescription, setSignalementDescription] = useState('');
  const [messageVoix, setMessageVoix] = useState(demo && voixParam === 'dire' ? transcriptInitial : '');
  const [microInvite, setMicroInvite] = useState(etapeInitiale === 'decouverte');
  const [traitementEnCours, setTraitementEnCours] = useState(false);
  const [erreurPaiement, setErreurPaiement] = useState('');
  const verrouEnCours = useRef(false);

  // ── Toast ───────────────────────────────────────────────────────────────
  const afficherToast = useCallback((texte: string, type: 'ok' | 'erreur' | 'info' = 'ok') => {
    setToast({ texte, type });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const minuteur = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(minuteur);
  }, [toast]);

  // ── Données réelles (mode application) ─────────────────────────────────
  useEffect(() => {
    if (demo) { setProduits(PRODUITS_DEMO); setChargement(false); return; }
    let vivant = true;
    setChargement(true);
    apiRequest<{ publications?: any[] } | null>(API_URL, '/publications/marche', { method: 'GET' })
      .then((data) => {
        if (!vivant) return;
        setProduits((data?.publications ?? []).map(mapperPublication));
        setChargement(false);
      })
      .catch(() => {
        if (!vivant) return;
        setProduits([]);
        setChargement(false);
      });
    return () => { vivant = false; };
  }, [demo, appUser?.id]);

  useEffect(() => {
    if (demo) { setSoldeKeiwa(SOLDE_KEIWA_DEMO); return; }
    apiRequest<{ solde?: number } | null>(API_URL, '/wallets/me', { method: 'GET' })
      .then((d) => { if (d) setSoldeKeiwa(Number(d.solde ?? 0)); })
      .catch(() => { /* solde inconnu : la maquette reste lisible */ });
  }, [demo, appUser?.id]);

  // ── Panier, totaux, listes ──────────────────────────────────────────────
  const lignesPanier = useMemo(
    () => Object.entries(panier)
      .map(([id, quantiteLigne]) => ({ produit: produits.find((p) => p.id === id), quantite: quantiteLigne }))
      .filter((l): l is { produit: ProduitMarche; quantite: number } => Boolean(l.produit)),
    [panier, produits],
  );
  const totalPanier = lignesPanier.reduce((somme, l) => somme + l.produit.prix * l.quantite, 0);
  const nbArticles = lignesPanier.reduce((somme, l) => somme + l.quantite, 0);
  const livraisonEstimee = demo ? LIVRAISON_DEMO : 0;
  const totalCommande = totalPanier + livraisonEstimee;
  const vendeursDistincts = new Set(lignesPanier.map((l) => l.produit.vendeurId)).size;

  const produitsFiltres = useMemo(() => {
    let liste = produits;
    if (onglet === 'producteurs') liste = liste.filter((p) => p.vendeurType === 'producteur');
    if (onglet === 'cooperatives') liste = liste.filter((p) => p.vendeurType === 'cooperative');
    if (categorie !== 'tous') liste = liste.filter((p) => p.categorie === categorie);
    if (presDeMoi) {
      const commune = (demo ? 'abidjan' : (user?.commune ?? '')).toLowerCase();
      if (commune) liste = liste.filter((p) => (p.localisation ?? '').toLowerCase().includes(commune));
    }
    if (recherche.trim()) {
      const q = recherche.trim().toLowerCase();
      liste = liste.filter((p) => p.nom.toLowerCase().includes(q) || p.vendeurNom.toLowerCase().includes(q));
    }
    return liste;
  }, [produits, onglet, categorie, presDeMoi, recherche, demo, user?.commune]);

  const commandesAchat: CommandeAffichee[] = useMemo(() => {
    if (demo) return COMMANDES_DEMO;
    return commandes
      .filter((c) => c.acheteurId === (appUser?.id ?? user?.id ?? '') || c.type === 'achat')
      .map((c) => ({
        id: c.id,
        articles: `${c.produit} · ${c.quantite} ${c.unite ?? ''}`.trim(),
        total: c.total,
        date: c.dateCommande,
        statut: statutCommande(c.statut),
        badge: badgeStatut(c.statut),
        vendeurNom: c.vendeurNom,
        vendeurId: c.vendeurId,
        evaluation: c.statut === 'livree',
      }));
  }, [demo, commandes, appUser?.id, user?.id]);

  // ── Actions du parcours ─────────────────────────────────────────────────
  const animerAjoutPanier = (cible: ProduitMarche) => {
    if (typeof document === 'undefined') return;
    const source = document.querySelector(`[data-produit-id="${CSS.escape(cible.id)}"]`);
    const destination = document.querySelector('.mv2-top-actions');
    if (!(source instanceof HTMLElement) || !(destination instanceof HTMLElement)) return;
    const sourceRect = source.getBoundingClientRect();
    const destinationRect = destination.getBoundingClientRect();
    setArticleVolant({
      emoji: cible.emoji,
      from: { x: sourceRect.left + sourceRect.width / 2, y: sourceRect.top + sourceRect.height / 2 },
      to: { x: destinationRect.left + destinationRect.width / 2, y: destinationRect.top + destinationRect.height / 2 },
    });
  };

  const ouvrirProduit = (cible: ProduitMarche) => {
    setProduit(cible);
    setQuantite(panier[cible.id] ?? 1);
    setEtape('produit');
    setMessageVoix('');
    const consigneProduit = `${cible.nom}. Vendu par ${cible.vendeurNom}, ${cible.vendeurType === 'producteur' ? 'producteur' : 'coopérative'}, au prix de ${formatFcfa(cible.prix)} par ${cible.unite}. Dis maintenant la quantité que tu veux acheter.`;
    parler(consigneProduit, ecouter);
  };

  const ajouterDirect = (cible: ProduitMarche) => {
    animerAjoutPanier(cible);
    setPanier((prec) => ({ ...prec, [cible.id]: (prec[cible.id] ?? 0) + 1 }));
    afficherToast(`${cible.nom} ajouté au panier`, 'ok');
  };

  const ajouterAuPanier = (quantiteAjoutee?: number) => {
    if (!produit) return;
    const q = quantiteAjoutee ?? quantite;
    if (q <= 0) return;
    animerAjoutPanier(produit);
    setPanier((prec) => ({ ...prec, [produit.id]: (prec[produit.id] ?? 0) + q }));
    afficherToast(`${q} ${produit.unite}${q > 1 ? 's' : ''} de ${produit.nom} ajouté${q > 1 ? 's' : ''} au panier`, 'ok');
    parler(`${q} ${produit.unite} de ${produit.nom} ajoutée au panier.`);
    setEtape('panier');
  };

  const retirerUn = (id: string) => {
    setPanier((prec) => {
      const suite = { ...prec };
      if ((suite[id] ?? 0) <= 1) delete suite[id];
      else suite[id] -= 1;
      return suite;
    });
  };

  const allerReception = () => {
    if (lignesPanier.length === 0) {
      afficherToast('Ton panier est vide.', 'info');
      return;
    }
    setEtape('reception');
    setMessageVoix('');
  };

  const retour = () => {
    setMessageVoix('');
    switch (etape) {
      case 'produit':
      case 'panier':
      case 'historique':
      case 'confirmation':
        setEtape('decouverte');
        break;
      case 'reception':
        setEtape('panier');
        break;
      case 'paiement':
        setEtape('reception');
        break;
      case 'pin':
        setEtape('paiement');
        setPin('');
        break;
      case 'decouverte':
        if (!demo) navigate(-1);
        break;
      default:
        break;
    }
  };

  const choisirQuantite = (valeur: number) => setQuantite(Math.max(1, Math.min(99, valeur)));

  const choisirPaiement = (methode: PaymentMethodId) => {
    setModePaiement(methode);
    if (methode !== 'mobile_money') setOperateur(null);
    setErreurPaiement('');
    setMessageVoix('');
  };

  const validerReception = (): string | null => {
    if (!nomReception.trim()) return 'Indique le nom complet.';
    if (!telReception.trim()) return 'Indique le numéro de téléphone.';
    if (!telephoneValide(telReception)) return 'Numéro invalide. Format attendu : 07XXXXXXXX.';
    if (modeReception === 'livraison' && !lieuReception.trim()) return 'Indique le lieu de livraison.';
    return null;
  };

  /** Le geste « continuer » : panier → réception → paiement → validation. */
  const confirmerEtapeCourante = () => {
    if (etape === 'panier') {
      allerReception();
      return;
    }
    if (etape === 'reception') {
      const erreur = validerReception();
      if (erreur) {
        setErreurPaiement(erreur);
        afficherToast(erreur, 'erreur');
        parler(erreur);
        return;
      }
      setErreurPaiement('');
      setEtape('paiement');
      setMessageVoix('');
      parler('Comment veux-tu payer ?');
      return;
    }
    if (etape === 'paiement') lancerPaiement();
  };

  const creerCommandes = async () => {
    if (verrouEnCours.current) return;
    verrouEnCours.current = true;
    setTraitementEnCours(true);
    try {
      if (demo) {
        await new Promise((resolu) => window.setTimeout(resolu, 450));
        setCommandeConfirmee({
          id: 'JU-2084',
          articles: `${nbArticles} article${nbArticles > 1 ? 's' : ''}`,
          total: totalCommande,
          date: 'demain',
          statut: 'en-preparation',
          badge: 'En préparation',
        });
        setPanier({});
        setEtape('confirmation');
        setMessageVoix('');
        parler('Commande envoyée. Les vendeurs vont préparer tes produits.');
        return;
      }
      let reussies = 0;
      let tentatives = 0;
      for (const ligne of lignesPanier) {
        tentatives++;
        try {
          await creerCommandeDirecte({
            acheteurId: appUser?.id ?? user?.id ?? '',
            vendeurId: ligne.produit.vendeurId,
            type: 'achat',
            produit: ligne.produit.nom,
            quantite: ligne.quantite,
            publicationId: ligne.produit.id,
            prixUnitaire: ligne.produit.prix,
            total: ligne.produit.prix * ligne.quantite,
            statut: 'en_attente',
            modePaiement,
            operateurMobile: operateur ?? undefined,
            acheteurNom: nomReception.trim(),
            acheteurTelephone: telReception.replace(/\s+/g, ''),
            localite: modeReception === 'retrait' ? 'Enlèvement' : lieuReception.trim(),
            notes: livraisonTierce ? 'Livraison pour une autre personne' : undefined,
          });
          reussies++;
        } catch (erreur) {
          console.warn('[MarcheVirtuelV2] création commande échouée :', erreur);
        }
      }
      if (tentatives > 0 && reussies === tentatives) {
        setCommandeConfirmee({
          id: '',
          articles: `${nbArticles} article${nbArticles > 1 ? 's' : ''}`,
          total: totalCommande,
          date: 'à venir',
          statut: 'en-preparation',
          badge: 'En préparation',
        });
        setPanier({});
        setEtape('confirmation');
        setMessageVoix('');
        parler('Commande envoyée. Les vendeurs vont préparer tes produits.');
      } else {
        setErreurPaiement('La commande n’a pas pu être créée. Réessaie.');
        afficherToast('La commande n’a pas pu être créée. Réessaie.', 'erreur');
        parler('La commande n’a pas pu être créée. Réessaie.');
      }
    } finally {
      verrouEnCours.current = false;
      setTraitementEnCours(false);
    }
  };

  const lancerPaiement = () => {
    if (!modePaiement) return;
    if (modePaiement === 'mobile_money' && !operateur) {
      setErreurPaiement('Choisis un opérateur Mobile Money.');
      afficherToast('Choisis un opérateur Mobile Money', 'erreur');
      return;
    }
    if (modePaiement === 'keiwa' && soldeKeiwa < totalCommande) {
      setErreurPaiement('Solde Keiwa insuffisant pour cette commande.');
      afficherToast('Solde Keiwa insuffisant pour cette commande', 'erreur');
      parler('Ton solde Keiwa est insuffisant pour cette commande.');
      return;
    }
    setErreurPaiement('');
    if (modePaiement === 'keiwa' && (demo || user?.pinSecurityEnabled)) {
      setEtape('pin');
      setPin('');
      setMessageVoix('');
      parler('Confirme avec ton code PIN à 4 chiffres.');
      return;
    }
    void creerCommandes();
  };

  const validerPin = async () => {
    if (pin.length !== 4) {
      afficherToast('Le code PIN doit contenir 4 chiffres', 'erreur');
      parler('Le code PIN doit contenir 4 chiffres.');
      return;
    }
    if (demo) { await creerCommandes(); return; }
    try {
      const data = await apiRequest<{ valid?: boolean } | null>(API_URL, '/auth/pin/verify', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });
      if (!data?.valid) {
        setPin('');
        setErreurPaiement('Code PIN incorrect. Réessaye.');
        afficherToast('Code PIN incorrect', 'erreur');
        parler('Code PIN incorrect. Réessaye.');
        return;
      }
    } catch {
      setErreurPaiement('Erreur réseau. Réessaye.');
      afficherToast('Erreur réseau. Réessaye.', 'erreur');
      return;
    }
    await creerCommandes();
  };

  const annulerPin = () => {
    setEtape('paiement');
    setPin('');
    setErreurPaiement('');
    setMessageVoix('');
    parler('Paiement annulé.');
  };

  const ouvrirNegociation = () => {
    if (!produit) return;
    setNegociationQuantite(quantite);
    setNegociationPrix(Math.round(produit.prix * 0.9));
    setNegociationMessage('');
    setNegociationOuverte(true);
  };

  const envoyerNegociation = async () => {
    if (!produit) return;
    if (negociationPrix <= 0 || negociationQuantite <= 0) {
      afficherToast('Le prix et la quantité doivent être positifs.', 'erreur');
      return;
    }
    if (demo) {
      setNegociationOuverte(false);
      afficherToast(`Proposition envoyée à ${produit.vendeurNom}`, 'ok');
      parler('Proposition de prix envoyée. Tu recevras une réponse bientôt.');
      return;
    }
    try {
      await proposerNegociation({
        vendeurId: produit.vendeurId,
        produit: produit.nom,
        quantite: negociationQuantite,
        prixOriginal: produit.prix,
        prixPropose: negociationPrix,
        unite: produit.unite || 'kg',
        publicationId: produit.id,
        message: negociationMessage.trim(),
      });
      setNegociationOuverte(false);
      afficherToast('Proposition envoyée ! Tu recevras une notification dès la réponse', 'ok');
      parler('Proposition de prix envoyée. Tu recevras une réponse bientôt.');
    } catch (erreur: any) {
      afficherToast(erreur?.message || 'Envoi impossible', 'erreur');
    }
  };

  const envoyerSignalement = async () => {
    if (!signalementDescription.trim()) {
      afficherToast('Décris le problème.', 'erreur');
      return;
    }
    if (demo) {
      setSignalementOuvert(false);
      afficherToast('Signalement envoyé au service de modération', 'ok');
      return;
    }
    try {
      await apiRequest(API_URL, '/signalements', {
        method: 'POST',
        body: JSON.stringify({ type: signalementType, description: signalementDescription.trim() }),
      });
      setSignalementOuvert(false);
      afficherToast('Signalement envoyé au service de modération', 'ok');
    } catch {
      afficherToast('Erreur réseau', 'erreur');
    }
  };

  // ── Voix ────────────────────────────────────────────────────────────────
  const traiterCommandeVoix = (texte: string) => {
    setMessageVoix(texte);
    const action = interpreterCommande(etape, texte, produits);
    switch (action.type) {
      case 'rechercher':
        setRecherche(action.requete);
        setCategorie('tous');
        setOnglet('producteurs');
        setPresDeMoi(false);
        parler(`Je cherche ${action.requete}.`);
        break;
      case 'categorie': {
        setCategorie(action.categorie);
        setRecherche('');
        parler(`Voici ${LIBELLES_CATEGORIES[action.categorie] ?? action.categorie}.`);
        break;
      }
      case 'pres de moi':
        setPresDeMoi((valeur) => !valeur);
        parler(presDeMoi ? 'Toutes les offres.' : 'Les offres près de toi.');
        break;
      case 'onglet': {
        if (etape === 'decouverte') {
          if (action.onglet === 'producteurs' || action.onglet === 'cooperatives' || action.onglet === 'historique') {
            setOnglet(action.onglet);
            parler(`Onglet ${ONGLETS.find((o) => o.id === action.onglet)?.label ?? ''}.`);
          }
        } else if (action.onglet === 'en cours' || action.onglet === 'terminees') {
          setOngletCommandes(action.onglet);
          parler(action.onglet === 'en cours' ? 'Commandes en cours.' : 'Commandes terminées.');
        }
        break;
      }
      case 'panier':
        setEtape('panier');
        setMessageVoix('');
        parler('Voici ton panier.');
        break;
      case 'commandes':
        setEtape('historique');
        setMessageVoix('');
        parler('Voici tes commandes.');
        break;
      case 'marche':
        setEtape('decouverte');
        setMessageVoix('');
        parler('Tu es au marché.');
        break;
      case 'retour':
        retour();
        break;
      case 'quantite':
        setQuantite(action.quantite);
        parler(`${action.quantite} ${produit?.unite ?? ''}.`);
        break;
      case 'ajouter':
        ajouterAuPanier(action.quantite);
        break;
      case 'negocier':
        ouvrirNegociation();
        break;
      case 'vider':
        setPanier({});
        afficherToast('Panier vidé', 'info');
        parler('Panier vidé.');
        break;
      case 'retirer':
        if (action.produitId) {
          setPanier((prec) => {
            const suite = { ...prec };
            delete suite[action.produitId!];
            return suite;
          });
          parler('Article retiré du panier.');
        } else {
          afficherToast('Dis le nom de l’article à retirer.', 'info');
        }
        break;
      case 'aller reception':
        allerReception();
        break;
      case 'reception':
        setModeReception(action.mode);
        setMessageVoix('');
        parler(action.mode === 'livraison' ? 'Livraison au marché sélectionnée.' : 'Retrait sur place sélectionné.');
        break;
      case 'livrer autre':
        setLivraisonTierce((valeur) => !valeur);
        parler('Livraison pour quelqu’un d’autre.');
        break;
      case 'paiement':
        choisirPaiement(action.methode);
        if (action.operateur) setOperateur(action.operateur);
        parler(action.methode === 'keiwa'
          ? 'Paiement avec Keiwa.'
          : action.methode === 'mobile_money'
            ? `Paiement par ${OPERATEURS.find((o) => o.id === action.operateur)?.nom ?? 'Mobile money'}.`
            : 'Paiement en espèces à la réception.');
        break;
      case 'confirmer':
        confirmerEtapeCourante();
        break;
      case 'changer mode':
        setEtape('reception');
        setMessageVoix('');
        parler('Choisis une autre réception.');
        break;
      case 'code':
        setPin(action.code);
        parler('Code reçu. Dis « valide » pour confirmer.');
        break;
      case 'valider':
        void validerPin();
        break;
      case 'annuler':
        annulerPin();
        break;
      case 'suivre':
        setEtape('historique');
        setMessageVoix('');
        parler('Voici le suivi de ta commande.');
        break;
      case 'continuer':
        setEtape('decouverte');
        setPanier({});
        setCommandeConfirmee(null);
        setMessageVoix('');
        parler('Continuons nos achats.');
        break;
      case 'aide':
        setAideOuverte(true);
        parler(`Tu peux dire : ${EXEMPLES_VOIX[etape]}.`);
        break;
      case 'evaluer':
        afficherToast('L’évaluation des vendeurs arrive après la livraison.', 'info');
        break;
      case 'inconnu':
        afficherToast(`Je n’ai pas compris. Essaie : « ${EXEMPLES_VOIX[etape]} ».`, 'info');
        parler(`Je n'ai pas compris. Tu peux dire : ${EXEMPLES_VOIX[etape]}.`);
        break;
      default:
        break;
    }
  };

  const { enEcoute, transcript, erreur: erreurVoix, ecouter, arreter, parler } = useMarcheVoix({
    demo,
    exemple: EXEMPLES_VOIX[etape],
    forceEcoute: demo && voixParam === 'ecoute',
    transcriptInitial,
    onCommande: traiterCommandeVoix,
  });

  // À la fin de l'introduction, Tantie rappelle le geste vocal. Le navigateur
  // peut bloquer une parole automatique avant un premier geste utilisateur :
  // dans ce cas, l'invitation écrite et le micro clignotant restent le filet.
  useEffect(() => {
    setMicroInvite(etape === 'decouverte' && !enEcoute);
  }, [enEcoute, etape]);

  useEffect(() => {
    if (etape !== 'decouverte' || demo) return;
    const minuteur = window.setTimeout(() => {
      parler('Tu peux cliquer sur le micro pour me dire ce que tu veux acheter.');
    }, 700);
    return () => window.clearTimeout(minuteur);
  }, [demo, etape, parler]);

  const bulleVoix = messageVoix && !enEcoute
    ? <BulleVoix texte={messageVoix} fermer={() => setMessageVoix('')} />
    : null;

  // ── Rendu par étape ────────────────────────────────────────────────────
  const renduEtape = () => {
    switch (etape) {
      case 'decouverte':
        return (
          <div className="mv2-screen mv2-screen--catalogue">
            <div className="mv2-topbar">
              <span className="mv2-brand"><b>J</b> JULABA</span>
              <div className="mv2-top-actions">
                <button
                  type="button"
                  className="mv2-panier-top"
                  onClick={() => setEtape('panier')}
                  aria-label={`Ouvrir le panier, ${nbArticles} article${nbArticles > 1 ? 's' : ''}`}
                >
                  <ShoppingCart aria-hidden="true" />
                  {nbArticles > 0 && <span>{nbArticles}</span>}
                </button>
                <button type="button" className="mv2-report" onClick={() => setSignalementOuvert(true)} aria-label="Signaler un problème"><Flag aria-hidden="true" /></button>
                <button type="button" className="mv2-avatar-button" onClick={() => afficherToast('Aperçu : l’écran profil n’est pas inclus.', 'info')} aria-label="Profil commerçante"><img className="mv2-avatar" src={tataAccueil} alt="Profil Tantie" /></button>
              </div>
            </div>
            {bulleVoix}
            <div className="mv2-heading">
              <div className="mv2-title">Acheter pour ma boutique</div>
              <p className="mv2-sub">Trouve les produits près de toi.</p>
            </div>
            <div className="mv2-catalogue-actions">
              <BoutonConsigne parler={parler} ecouter={ecouter} texte="Choisis tes produits ou appuie sur le micro pour commander à la voix." />
              <span className="mv2-localisation"><MapPin aria-hidden="true" /> Côte d’Ivoire</span>
            </div>
            <label className="mv2-search">
              <Search className="mv2-icone" aria-hidden="true" />
              <input
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder="Rechercher ou dicter un produit…"
                aria-label="Rechercher un produit"
              />
               <button type="button" className={`mv2-micro mv2-micro--nu${microInvite ? ' mv2-micro--invite' : ''}`} onClick={ecouter} aria-label="Rechercher à la voix">
                 <Mic aria-hidden="true" />
               </button>
             </label>
              <p className={`mv2-voix-invitation${microInvite ? ' mv2-voix-invitation--active' : ''}`} aria-live="polite">
                Appuie sur le micro et dis ce que tu veux acheter.
              </p>
            <div className="mv2-tabs" role="tablist" aria-label="Catégories du marché">
              {ONGLETS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="tab"
                  aria-selected={onglet === o.id}
                  className={`mv2-tab${onglet === o.id ? ' mv2-tab--actif' : ''}`}
                  onClick={() => setOnglet(o.id)}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {onglet !== 'historique' ? (
              <>
                <div className="mv2-filtres" role="group" aria-label="Filtres">
                  {FILTRES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`mv2-filtre${categorie === f.id ? ' mv2-filtre--actif' : ''}`}
                      onClick={() => setCategorie(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`mv2-filtre${presDeMoi ? ' mv2-filtre--actif' : ''}`}
                    onClick={() => setPresDeMoi((valeur) => !valeur)}
                  >
                    Près de moi
                  </button>
                </div>
                <div className="mv2-resultats-entete"><h2>Disponibles aujourd’hui</h2><span>{produitsFiltres.length} produit{produitsFiltres.length > 1 ? 's' : ''}</span></div>
                <div className="mv2-produits mv2-produits--grille">
                  {chargement ? (
                    <p className="mv2-vide">Chargement du marché…</p>
                  ) : produitsFiltres.length === 0 ? (
                    <p className="mv2-vide">Aucun produit ici. Essaie « Tous ».</p>
                  ) : (
                    produitsFiltres.map((p) => (
                      <div className="mv2-produit" key={p.id} data-produit-id={p.id}>
                        <button type="button" className="mv2-produit-image" onClick={() => ouvrirProduit(p)} aria-label={`Voir ${p.nom}`}>
                          {p.emoji}
                        </button>
                        <div className="mv2-produit-info">
                          <button type="button" className="mv2-produit-nom" onClick={() => ouvrirProduit(p)}>{p.nom}</button>
                          <span>{p.vendeurNom} · {p.localisation}</span>
                          <strong>{formatFcfa(p.prix)}</strong><small>par {p.unite}</small>
                        </div>
                        <button type="button" className="mv2-plus" onClick={() => ajouterDirect(p)} aria-label={`Ajouter ${p.nom} au panier`}>
                          <Plus aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="mv2-produits">
                {commandesAchat.length === 0 ? (
                  <p className="mv2-vide">Aucune commande pour l’instant.</p>
                ) : (
                  commandesAchat.slice(0, 3).map((c) => (
                    <CarteCommande key={c.id} commande={c} enCours={c.statut === 'en-preparation' || c.statut === 'en-cours'} onEvaluer={() => afficherToast('L’évaluation arrive après la livraison.', 'info')} />
                  ))
                )}
              </div>
            )}
            {nbArticles > 0 && (
              <button type="button" className="mv2-panier-flottant" onClick={() => setEtape('panier')}>
                <span><ShoppingCart aria-hidden="true" /> {nbArticles} article{nbArticles > 1 ? 's' : ''}</span>
                <strong>{formatFcfa(totalPanier)} ›</strong>
              </button>
            )}
            {demo && (
              <NavigationInterne
                etape={etape}
                aller={(prochaine) => setEtape(prochaine)}
                info={(texte) => afficherToast(texte, 'info')}
              />
            )}
          </div>
        );

      case 'produit':
        return (
          <div className="mv2-screen mv2-screen--detail">
            <div className="mv2-detail-header">
              <button type="button" className="mv2-detail-back" onClick={retour} aria-label="Retour au marché"><ChevronLeft aria-hidden="true" /></button>
              <span className="mv2-detail-header-title">Détail du produit</span>
              <BoutonConsigne parler={parler} ecouter={ecouter} texte={produit ? `${produit.nom} de ${produit.vendeurNom}, ${formatFcfa(produit.prix)} par ${produit.unite}.` : 'Détail du produit.'} />
            </div>
            {bulleVoix}
            <section className="mv2-detail-hero-section">
              <div className="mv2-detail-hero"><span>{produit?.emoji ?? '🌾'}</span><span className="mv2-detail-availability">✓ Disponible · Récolte du jour</span></div>
              <div className="mv2-detail-title-row"><h1 className="mv2-title">{produit?.nom}</h1><span className="mv2-detail-category">{produit?.categorie === 'cereales' ? 'Céréales' : produit?.categorie === 'legumes' ? 'Légumes' : 'Fruits'}</span></div>
              <div className="mv2-prix"><strong>{formatFcfa(produit?.prix ?? 0)}</strong><span>par {produit?.unite ?? 'kg'}</span></div>
              <p className="mv2-detail-description">{produit?.description || 'Produit frais, trié avec soin pour ta boutique.'}</p>
            </section>
            <section className="mv2-detail-offer"><div><b>Tarif boutique (5+ {produit?.unite ?? 'unités'})</b><span>Économise 200 F par {produit?.unite ?? 'unité'}</span></div><strong>{formatFcfa(Math.max(0, (produit?.prix ?? 0) - 200))}</strong></section>
            <section className="mv2-vendeur mv2-detail-vendeur"><span className="mv2-vendeur-avatar">{(produit?.vendeurNom ?? 'YK').slice(0, 2).toUpperCase()}</span><div style={{ flex: 1, minWidth: 0 }}><b>{produit?.vendeurNom}</b><span>{produit?.localisation} · Livraison sous 24h</span></div><button type="button" className="mv2-call" onClick={() => afficherToast('Appel du producteur indisponible dans cet aperçu.', 'info')}>☎ Appeler</button></section>
            <section className="mv2-detail-quantity"><div><b>Quantité souhaitée</b><span>{formatFcfa(produit?.prix ?? 0)} / {produit?.unite ?? 'unité'}</span></div><div className="mv2-quantity-controls"><button type="button" onClick={() => choisirQuantite(quantite - 1)} aria-label="Diminuer la quantité">−</button><strong>{quantite}</strong><button type="button" onClick={() => choisirQuantite(quantite + 1)} aria-label="Augmenter la quantité">＋</button></div><div className="mv2-presets">{[1, 3, 5].map((valeur) => <button key={valeur} type="button" className={quantite === valeur ? 'mv2-preset mv2-preset--actif' : 'mv2-preset'} onClick={() => choisirQuantite(valeur)}>{valeur} {produit?.unite}{valeur === 5 ? ' (-8%)' : ''}</button>)}</div><button type="button" className="mv2-btn mv2-detail-cta" onClick={() => ajouterAuPanier()}><ShoppingCart aria-hidden="true" /> Ajouter au panier · {formatFcfa((produit?.prix ?? 0) * quantite)}</button></section>
            {demo && <NavigationInterne etape={etape} aller={(prochaine) => setEtape(prochaine)} info={(texte) => afficherToast(texte, 'info')} />}
          </div>
        );

      case 'panier':
        return (
          <div className="mv2-screen">
            <div className="mv2-topline">
              <button type="button" className="mv2-retour" onClick={retour}>
                <ChevronLeft aria-hidden="true" /> Continuer mes achats
              </button>
              <div className="mv2-top-actions">
                <BoutonMicro ecouter={ecouter} actif={enEcoute} />
                <span className="mv2-badge mv2-badge--orange">{nbArticles} article{nbArticles > 1 ? 's' : ''}</span>
              </div>
            </div>
            {bulleVoix}
            <BoutonConsigne parler={parler} ecouter={ecouter} texte="Vérifie tes articles et dis : choisis la réception, quand tu es prête." />
            <div className="mv2-title">Mon panier</div>
            <div className="mv2-produits">
              {lignesPanier.length === 0 ? (
                <p className="mv2-vide">Ton panier est vide.</p>
              ) : (
                lignesPanier.map(({ produit: article, quantite: q }) => (
                  <div className="mv2-produit" key={article.id}>
                    <div className="mv2-produit-image">{article.emoji}</div>
                    <div className="mv2-produit-info">
                      <b>{article.nom}</b>
                      <span>{article.vendeurNom} · {q} {article.unite}</span>
                      <strong>{formatFcfa(article.prix * q)}</strong>
                    </div>
                    <button type="button" className="mv2-plus mv2-plus--moins" onClick={() => retirerUn(article.id)} aria-label={`Enlever un ${article.nom}`}>
                      <Minus aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="mv2-notice">
              <b>!</b>
              <span>
                Les produits viennent de {vendeursDistincts} vendeur{vendeursDistincts > 1 ? 's' : ''}. Ils pourront être livrés ensemble si les conditions le permettent.
              </span>
            </div>
            <div className="mv2-totaux">
              <div className="mv2-ligne"><span>Sous-total</span><b>{formatFcfa(totalPanier)}</b></div>
              <div className="mv2-ligne"><span>Livraison estimée</span><b>{demo ? formatFcfa(LIVRAISON_DEMO) : 'à confirmer'}</b></div>
              <div className="mv2-ligne mv2-ligne--total"><span>Total estimé</span><strong>{formatFcfa(totalCommande)}</strong></div>
              <button type="button" className="mv2-btn" onClick={allerReception}>Choisir la réception</button>
            </div>
          </div>
        );

      case 'reception':
        return (
          <div className="mv2-screen">
            <div className="mv2-topline">
              <button type="button" className="mv2-retour" onClick={retour}>
                <ChevronLeft aria-hidden="true" /> Mon panier
              </button>
              <BoutonMicro ecouter={ecouter} actif={enEcoute} />
            </div>
            {bulleVoix}
            <BoutonConsigne parler={parler} ecouter={ecouter} texte="Dis livraison au marché ou je vais retirer pour choisir comment recevoir ta commande." />
            <div className="mv2-title">Comment recevoir ?</div>
            <p className="mv2-sub">Les vendeurs prépareront ta commande après confirmation.</p>
            <button
              type="button"
              className={`mv2-radio${modeReception === 'livraison' ? ' mv2-radio--actif' : ''}`}
              onClick={() => setModeReception('livraison')}
              aria-pressed={modeReception === 'livraison'}
            >
              <i aria-hidden="true" />
              <div>
                <b>Livraison au marché</b>
                <span>Marché d’Adjamé · demain avant 12h</span>
              </div>
              <strong>+1 000 F</strong>
            </button>
            <button
              type="button"
              className={`mv2-radio${modeReception === 'retrait' ? ' mv2-radio--actif' : ''}`}
              onClick={() => setModeReception('retrait')}
              aria-pressed={modeReception === 'retrait'}
            >
              <i aria-hidden="true" />
              <div>
                <b>Je vais retirer</b>
                <span>Point de retrait producteur</span>
              </div>
              <strong>Gratuit</strong>
            </button>
            <label className="mv2-champ">
              <User className="mv2-icone" aria-hidden="true" />
              <input value={nomReception} onChange={(e) => setNomReception(e.target.value)} placeholder="Nom complet" aria-label="Nom complet" />
            </label>
            <label className="mv2-champ">
              <Phone className="mv2-icone" aria-hidden="true" />
              <input value={telReception} onChange={(e) => setTelReception(e.target.value)} inputMode="tel" placeholder="07 08 09 10 11" aria-label="Numéro de téléphone" />
            </label>
            <label className="mv2-champ">
              <MapPin className="mv2-icone" aria-hidden="true" />
              <input value={lieuReception} onChange={(e) => setLieuReception(e.target.value)} placeholder="Marché d’Adjamé" aria-label="Lieu de livraison" />
            </label>
            <div className="mv2-notice">
              <b>i</b>
              <span>Tu peux livrer à une autre personne en activant « Livraison pour quelqu’un ».</span>
            </div>
            <button
              type="button"
              className={`mv2-commutateur${livraisonTierce ? ' mv2-commutateur--actif' : ''}`}
              onClick={() => setLivraisonTierce((valeur) => !valeur)}
              aria-pressed={livraisonTierce}
            >
              <span className="mv2-commutateur-piste"><i /></span>
              <span>Livraison pour quelqu’un d’autre</span>
            </button>
            {erreurPaiement && <p className="mv2-erreur" role="alert">{erreurPaiement}</p>}
            <button type="button" className="mv2-btn" onClick={confirmerEtapeCourante}>Choisir le paiement</button>
          </div>
        );

      case 'paiement':
        return (
          <div className="mv2-screen">
            <div className="mv2-topline">
              <button type="button" className="mv2-retour" onClick={retour}>
                <ChevronLeft aria-hidden="true" /> Réception
              </button>
              <BoutonMicro ecouter={ecouter} actif={enEcoute} />
            </div>
            {bulleVoix}
            <BoutonConsigne parler={parler} ecouter={ecouter} texte="Dis Keiwa, mobile money ou espèces pour choisir comment payer." />
            <div className="mv2-title">Comment veux-tu payer ?</div>
            <div className="mv2-ligne mv2-ligne--total mv2-ligne--isolee">
              <span>Total de la commande</span><strong>{formatFcfa(totalCommande)}</strong>
            </div>
            <button
              type="button"
              className={`mv2-radio${modePaiement === 'keiwa' ? ' mv2-radio--actif' : ''}`}
              onClick={() => choisirPaiement('keiwa')}
              aria-pressed={modePaiement === 'keiwa'}
            >
              <i aria-hidden="true" />
              <div>
                <b>Keiwa</b>
                <span>Solde disponible : {formatFcfa(soldeKeiwa)}</span>
              </div>
              {modePaiement === 'keiwa' && <Check className="mv2-check" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={`mv2-radio${modePaiement === 'mobile_money' ? ' mv2-radio--actif' : ''}`}
              onClick={() => choisirPaiement('mobile_money')}
              aria-pressed={modePaiement === 'mobile_money'}
            >
              <i aria-hidden="true" />
              <div>
                <b>Mobile money</b>
                <span>Orange Money, MTN, Moov</span>
              </div>
              {modePaiement === 'mobile_money' && <Check className="mv2-check" aria-hidden="true" />}
            </button>
            {modePaiement === 'mobile_money' && (
              <div className="mv2-operateurs" role="group" aria-label="Opérateurs Mobile Money">
                {OPERATEURS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={`mv2-operateur${operateur === o.id ? ' mv2-operateur--actif' : ''}`}
                    onClick={() => setOperateur(o.id)}
                    aria-pressed={operateur === o.id}
                  >
                    {o.nom}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className={`mv2-radio${modePaiement === 'cash' ? ' mv2-radio--actif' : ''}`}
              onClick={() => choisirPaiement('cash')}
              aria-pressed={modePaiement === 'cash'}
            >
              <i aria-hidden="true" />
              <div>
                <b>Espèces à la réception</b>
                <span>Tu paieras au retrait</span>
              </div>
              {modePaiement === 'cash' && <Check className="mv2-check" aria-hidden="true" />}
            </button>
            <div className="mv2-notice">
              <b>!</b>
              <span>Avec Keiwa, le montant est réservé puis débité quand le vendeur confirme l’encaissement.</span>
            </div>
            {erreurPaiement && <p className="mv2-erreur" role="alert">{erreurPaiement}</p>}
            <div className="mv2-actions">
              <button type="button" className="mv2-btn" onClick={lancerPaiement}>
                {(demo || user?.pinSecurityEnabled) ? 'Confirmer avec mon PIN' : 'Confirmer la commande'}
              </button>
              <button type="button" className="mv2-btn mv2-btn--secondaire" onClick={() => setEtape('reception')}>
                Changer de mode
              </button>
            </div>
          </div>
        );

      case 'pin':
        return (
          <div className="mv2-screen">
            <div className="mv2-topline">
              <button type="button" className="mv2-retour" onClick={retour}>
                <ChevronLeft aria-hidden="true" /> Paiement
              </button>
              <BoutonMicro ecouter={ecouter} actif={enEcoute} />
            </div>
            {bulleVoix}
            <BoutonConsigne parler={parler} ecouter={ecouter} texte="Ton code PIN ne se dit pas. Tape tes quatre chiffres sur le pavé, puis valide." />
            <div className="mv2-succes" aria-hidden="true">✓</div>
            <div className="mv2-title mv2-centre">Confirme la commande</div>
            <p className="mv2-sub mv2-centre">
              Tu vas réserver <strong className="mv2-fort">{formatFcfa(totalCommande)}</strong> avec {libelleMethode(modePaiement)}.
            </p>
            <div className="mv2-pin" role="img" aria-label={`${pin.length} chiffre${pin.length > 1 ? 's' : ''} saisi${pin.length > 1 ? 's' : ''} sur 4`}>
              {[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}
            </div>
            <div className="mv2-clavier" role="group" aria-label="Saisie du code PIN">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((c) => (
                <button key={c} type="button" onClick={() => { if (pin.length < 4) setPin(pin + c); }}>{c}</button>
              ))}
              <button type="button" onClick={() => setPin('')} aria-label="Vider le code">C</button>
              <button type="button" onClick={() => { if (pin.length < 4) setPin(pin + '0'); }}>0</button>
              <button type="button" onClick={() => setPin(pin.slice(0, -1))} aria-label="Effacer le dernier chiffre">⌫</button>
            </div>
            <div className="mv2-notice">
              <b>i</b>
              <span>Ton code ne sera jamais envoyé au vendeur.</span>
            </div>
            <div className="mv2-champ mv2-champ--lecture"><span>Commande</span><b>{nbArticles} article{nbArticles > 1 ? 's' : ''}</b></div>
            <div className="mv2-champ mv2-champ--lecture">
              <span>Réception</span>
              <b>{modeReception === 'livraison' ? `Demain · ${lieuReception || 'Adjamé'}` : 'Retrait sur place'}</b>
            </div>
            {erreurPaiement && <p className="mv2-erreur" role="alert">{erreurPaiement}</p>}
            <div className="mv2-actions">
              <button type="button" className="mv2-btn" onClick={() => { void validerPin(); }} disabled={traitementEnCours}>
                {traitementEnCours ? 'Validation…' : 'Valider le paiement'}
              </button>
              <button type="button" className="mv2-btn mv2-btn--secondaire" onClick={annulerPin}>Annuler</button>
            </div>
          </div>
        );

      case 'confirmation':
        return (
          <div className="mv2-screen">
            <div className="mv2-topline">
              <button type="button" className="mv2-retour" onClick={retour}>
                <ChevronLeft aria-hidden="true" /> Paiement
              </button>
              <BoutonMicro ecouter={ecouter} actif={enEcoute} />
            </div>
            {bulleVoix}
            <BoutonConsigne parler={parler} ecouter={ecouter} texte="Ta commande est envoyée. Dis suivre ma commande ou continuer mes achats." />
            <div className="mv2-succes" aria-hidden="true">✓</div>
            <div className="mv2-title mv2-centre">Commande envoyée</div>
            <p className="mv2-sub mv2-centre">Les vendeurs vont préparer tes produits.</p>
            <div className="mv2-carte-commande">
              <b>Commande #{commandeConfirmee?.id || 'JU-2084'}</b>
              <span>{commandeConfirmee?.articles || `${nbArticles} article${nbArticles > 1 ? 's' : ''}`} · {formatFcfa(commandeConfirmee?.total ?? totalCommande)} · {commandeConfirmee?.date || 'demain'}</span>
              <span className="mv2-vert">Paiement {libelleMethode(modePaiement)} réservé</span>
            </div>
            <div className="mv2-chronologie">
              <div className="mv2-etape">
                <div className="mv2-etape-point">✓</div>
                <div><strong>Commande reçue</strong>Les vendeurs ont été prévenus</div>
              </div>
              <div className="mv2-etape mv2-etape--attente">
                <div className="mv2-etape-point">2</div>
                <div><strong>En préparation</strong>En attente de confirmation</div>
              </div>
              <div className="mv2-etape mv2-etape--attente">
                <div className="mv2-etape-point">3</div>
                <div><strong>À récupérer / livrée</strong>Tu recevras une notification</div>
              </div>
            </div>
            <div className="mv2-actions">
              <button type="button" className="mv2-btn" onClick={() => setEtape('historique')}>Suivre ma commande</button>
              <button type="button" className="mv2-btn mv2-btn--secondaire" onClick={() => { setEtape('decouverte'); setPanier({}); setCommandeConfirmee(null); }}>
                Continuer mes achats
              </button>
            </div>
          </div>
        );

      case 'historique':
        return (
          <div className="mv2-screen">
            <div className="mv2-topline">
              <button type="button" className="mv2-retour" onClick={retour}>
                <ChevronLeft aria-hidden="true" /> Marché
              </button>
              <div className="mv2-top-actions">
                <BoutonMicro ecouter={ecouter} actif={enEcoute} />
                <span className="mv2-badge mv2-badge--orange">{commandesAchat.length} commande{commandesAchat.length > 1 ? 's' : ''}</span>
              </div>
            </div>
            {bulleVoix}
            <BoutonConsigne parler={parler} ecouter={ecouter} texte="Dis commandes en cours ou commandes terminées pour filtrer ton historique." />
            <div className="mv2-title">Mes commandes</div>
            <div className="mv2-tabs" role="tablist" aria-label="Filtre des commandes">
              <button
                type="button"
                role="tab"
                aria-selected={ongletCommandes === 'en cours'}
                className={`mv2-tab${ongletCommandes === 'en cours' ? ' mv2-tab--actif' : ''}`}
                onClick={() => setOngletCommandes('en cours')}
              >
                En cours
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ongletCommandes === 'terminees'}
                className={`mv2-tab${ongletCommandes === 'terminees' ? ' mv2-tab--actif' : ''}`}
                onClick={() => setOngletCommandes('terminees')}
              >
                Terminées
              </button>
            </div>
            <div className="mv2-produits mv2-produits--commandes">
              {commandesAchat.length === 0 ? (
                <p className="mv2-vide">Aucune commande pour l’instant.</p>
              ) : ongletCommandes === 'en cours' ? (
                <>
                  {commandesAchat
                    .filter((c) => c.statut === 'en-preparation' || c.statut === 'en-cours')
                    .map((c) => (
                      <CarteCommande
                        key={c.id}
                        commande={c}
                        enCours
                        onEvaluer={() => afficherToast('L’évaluation arrive après la livraison.', 'info')}
                      />
                    ))}
                  {commandesAchat
                    .filter((c) => c.statut === 'terminee' && c.evaluation)
                    .slice(0, 1)
                    .map((c) => (
                      <CarteCommande
                        key={c.id}
                        commande={c}
                        onEvaluer={() => afficherToast('L’évaluation des vendeurs arrive après la livraison.', 'info')}
                      />
                    ))}
                </>
              ) : (
                commandesAchat
                  .filter((c) => c.statut === 'terminee' || c.statut === 'livree')
                  .map((c) => (
                    <CarteCommande
                      key={c.id}
                      commande={c}
                      onEvaluer={() => afficherToast('L’évaluation des vendeurs arrive après la livraison.', 'info')}
                    />
                  ))
              )}
            </div>
            <button type="button" className="mv2-btn mv2-btn--secondaire" onClick={() => setSignalementOuvert(true)}>
              Besoin d’aide sur une commande ?
            </button>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className={`mv2${demo ? ' mv2--demo' : ' mv2--app'}`}>
      <main className="mv2-corps" aria-label="Marché virtuel">
        {renduEtape()}
      </main>

      <AnimatePresence>
        {articleVolant && (
          <motion.div
            aria-hidden="true"
            initial={{ left: articleVolant.from.x - 28, top: articleVolant.from.y - 28, scale: 1, opacity: 1, rotate: 0 }}
            animate={{ left: articleVolant.to.x - 18, top: articleVolant.to.y - 18, scale: [1, 1.18, 0.72], opacity: [1, 1, 0], rotate: [0, 12, 360] }}
            transition={{ duration: 1.2, ease: [0.22, 0.8, 0.2, 1], times: [0, 0.58, 1] }}
            onAnimationComplete={() => setArticleVolant(null)}
            style={{ position: 'fixed', zIndex: 1200, width: 56, height: 56, borderRadius: '50%', display: 'grid', placeItems: 'center',
              background: 'white', border: '3px solid var(--commerce-action)', boxShadow: '0 10px 28px rgba(70, 35, 15, .28)',
              fontSize: 30, pointerEvents: 'none' }}
          >
            {articleVolant.emoji}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Overlay d'écoute vocale (micro du navigateur) */}
      <AnimatePresence>
        {enEcoute && (
          <motion.div
            className="mv2-ecoute"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <button type="button" className="mv2-ecoute-fermer" onClick={arreter} aria-label="Arrêter l’écoute">
              <X aria-hidden="true" />
            </button>
            <div className="mv2-ecoute-micro">
              <span className="mv2-onde mv2-onde--a" aria-hidden="true" />
              <span className="mv2-onde mv2-onde--b" aria-hidden="true" />
              <span className="mv2-ecoute-rond"><Mic aria-hidden="true" /></span>
            </div>
            <p className="mv2-ecoute-transcript">{transcript || 'Je t’écoute…'}</p>
            <p className="mv2-ecoute-aide">Tu peux dire : « {EXEMPLES_VOIX[etape]} »</p>
            {erreurVoix && <p className="mv2-ecoute-erreur" role="alert">{erreurVoix}</p>}
            {demo && (
              <p className="mv2-ecoute-note">Aperçu : le micro est simulé, aucune parole n’est enregistrée.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Aide vocale */}
      {aideOuverte && (
        <div className="mv2-fond" onClick={() => setAideOuverte(false)}>
          <div className="mv2-modale" role="dialog" aria-modal="true" aria-label="Commander à la voix" onClick={(e) => e.stopPropagation()}>
            <div className="mv2-modale-tete">
              <b>Commander à la voix</b>
              <button type="button" onClick={() => setAideOuverte(false)} aria-label="Fermer"><X aria-hidden="true" /></button>
            </div>
            <p className="mv2-sub">Appuie sur le micro et dis une phrase. Ici, tu peux dire :</p>
            <ul className="mv2-exemples">
              {AIDE_PAR_ETAPE[etape].map((exemple) => (
                <li key={exemple}><Volume2 aria-hidden="true" />« {exemple} »</li>
              ))}
            </ul>
            <p className="mv2-modale-note">
              La voix passe par ton navigateur (Chrome, Edge, Safari). Aucune phrase n’est envoyée à JÙLABA.
            </p>
            <button type="button" className="mv2-btn" onClick={() => setAideOuverte(false)}>Fermer</button>
          </div>
        </div>
      )}

      {/* Négociation */}
      {negociationOuverte && produit && (
        <div className="mv2-fond" onClick={() => setNegociationOuverte(false)}>
          <div className="mv2-modale" role="dialog" aria-modal="true" aria-label="Proposer un autre prix" onClick={(e) => e.stopPropagation()}>
            <div className="mv2-modale-tete">
              <b>Proposer un autre prix</b>
              <button type="button" onClick={() => setNegociationOuverte(false)} aria-label="Fermer"><X aria-hidden="true" /></button>
            </div>
            <p className="mv2-sub">{produit.nom} · prix affiché {formatFcfa(produit.prix)} / {produit.unite}</p>
            <label className="mv2-champ">
              <span>Quantité</span>
              <input type="number" min={1} value={negociationQuantite} onChange={(e) => setNegociationQuantite(Number(e.target.value))} />
            </label>
            <label className="mv2-champ">
              <span>Ton prix (F)</span>
              <input type="number" min={1} value={negociationPrix} onChange={(e) => setNegociationPrix(Number(e.target.value))} />
            </label>
            <label className="mv2-champ mv2-champ--zone">
              <span>Message (facultatif)</span>
              <textarea value={negociationMessage} onChange={(e) => setNegociationMessage(e.target.value)} placeholder="Dis au vendeur pourquoi…" />
            </label>
            <div className="mv2-actions">
              <button type="button" className="mv2-btn" onClick={() => { void envoyerNegociation(); }}>Envoyer la proposition</button>
              <button type="button" className="mv2-btn mv2-btn--secondaire" onClick={() => setNegociationOuverte(false)}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {/* Signalement / aide */}
      {signalementOuvert && (
        <div className="mv2-fond" onClick={() => setSignalementOuvert(false)}>
          <div className="mv2-modale" role="dialog" aria-modal="true" aria-label="Besoin d’aide sur une commande" onClick={(e) => e.stopPropagation()}>
            <div className="mv2-modale-tete">
              <b>Besoin d’aide ?</b>
              <button type="button" onClick={() => setSignalementOuvert(false)} aria-label="Fermer"><X aria-hidden="true" /></button>
            </div>
            <p className="mv2-sub">Décris le problème : le service de modération préviendra le vendeur et te répondra.</p>
            <div className="mv2-operateurs mv2-operateurs--colonne">
              {[
                { id: 'fraude', nom: 'Produit non reçu' },
                { id: 'conforme', nom: 'Produit non conforme' },
                { id: 'autre', nom: 'Autre problème' },
              ].map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={`mv2-operateur${signalementType === o.id ? ' mv2-operateur--actif' : ''}`}
                  onClick={() => setSignalementType(o.id)}
                  aria-pressed={signalementType === o.id}
                >
                  {o.nom}
                </button>
              ))}
            </div>
            <label className="mv2-champ mv2-champ--zone">
              <span>Ton message</span>
              <textarea value={signalementDescription} onChange={(e) => setSignalementDescription(e.target.value)} placeholder="Explique ce qui s’est passé…" />
            </label>
            <div className="mv2-actions">
              <button type="button" className="mv2-btn" onClick={() => { void envoyerSignalement(); }}>Envoyer</button>
              <button type="button" className="mv2-btn mv2-btn--secondaire" onClick={() => setSignalementOuvert(false)}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className={`mv2-toast mv2-toast--${toast.type ?? 'ok'}`}
            role="status"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.18 }}
          >
            {toast.texte}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Écran du marché (route /marche, mode réel). */
export function MarcheVirtuelV2() {
  return <MarcheVirtuelBase />;
}

/** Aperçu visuel isolé (route de développement, captures d'écran). */
export function ApercuMarche() {
  return <MarcheVirtuelBase demo />;
}
