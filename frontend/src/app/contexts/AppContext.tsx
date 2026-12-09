/**
 * ═══════════════════════════════════════════════════════════════════
 * JÙLABA — AppContext v3.0 (100% PostgreSQL via NestJS)
 * ═══════════════════════════════════════════════════════════════════
 * 
 * ✅ Auth JWT custom via NestJS
 * ✅ Authentification JWT
 * ✅ Chargement automatique données utilisateur
 * ✅ Synchronisation temps réel
 * ✅ Support offline/online
 * ✅ Tata Nanti Lou (ElevenLabs TTS)
 */

import { eventBus, EVENTS } from '../services/eventBus';
import { topProduitsVentes, venteComptee } from '../services/statsVente';
import { beneficeDepuisDetails } from '../services/margeVente';

/**
 * Le serveur a-t-il répondu ? `0` EST une réponse — c'est tout l'objet du
 * correctif du 18/09 : distinguer « la marge vaut zéro » de « je ne sais pas ».
 * Rendre `null` uniquement quand la valeur est absente ou illisible.
 */
const TYPES_CONNUS = ['vente', 'depense', 'recolte'] as const;

/** Range un type de transaction dans les valeurs que ce contexte sait traiter.
 *  Tout le reste devient 'autre' — cf. le commentaire de `Transaction.type`. */
function typeTransaction(brut: unknown): Transaction['type'] {
  return (TYPES_CONNUS as readonly string[]).includes(String(brut))
    ? (brut as Transaction['type'])
    : 'autre';
}

function nombreOuNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { normalizeRole } from '../types/constants';
import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import * as audioManager from '../services/audioManager';
import * as vtrace from '../utils/voiceTrace';
import { normaliserNiveau, NIVEAU_VOIX_PAR_DEFAUT, type NiveauVoix } from '../i18n/voice/niveauVoix'; // VOICE-01 : journal de voix (observation seule)
import { API_URL } from '../utils/api';
import { rafraichirSession, apiRequest, HttpError } from '../services/api/api-client';
import * as caisseApi from '../services/api/caisse-api';
import type { VenteServeur, LigneDeVente, CreditServeur } from '../types/vente';
import { jourLocal } from '../utils/jourLocal';
import { enfilerOperation } from '../voice-offline/offlineCaisse';
import { clearAuthClientState } from '../utils/clearAuthClientState';
import { toProperCase } from '../utils/stringUtils';
import { useUser } from './UserContext';
import { setSuspendRefresh } from '../services/api/api-client';
import type { SousProfilMarchand } from '../types/sousProfilMarchand';

export type UserRole = 'marchand' | 'producteur' | 'cooperative' | 'cooperateur' | 'institution' | 'identificateur' | 'administrateur';

export interface User {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  sousProfilMarchand?: SousProfilMarchand | null;
  region: string;
  commune: string;
  activity: string;
  cooperativeName?: string;
  market?: string;
  zoneId?: string;
  zoneNom?: string;
  score: number;
  createdAt: string;
  validated: boolean;
  
  // Champs carte professionnelle
  nin?: string;
  dateNaissance?: string;
  lieuNaissance?: string;
  nationalite?: string;
  situationMatrimoniale?: string;
  numCNPS?: string;
  numCMU?: string;
  estMembreCooperative?: boolean;
  photo?: string;
  zone?: string;
  cni?: string;
  cmu?: string;
  rsti?: string;
  email?: string;
  telephone2?: string;
  categorie?: 'A' | 'B' | 'C';
  recepisse?: string;
  boitePostale?: string;
  statutEntrepreneur?: string;
  genre?: string;
  typePointVente?: string;
  typePointVenteAutre?: string;
  districtId?: string;
  districtAutre?: string;
  regionId?: string;
  regionAutre?: string;
  departementId?: string;
  departementAutre?: string;
  communeId?: string;
  communeAutre?: string;
  quartierVillage?: string;
  institutionName?: string;
  status?: string;
  mustChangePassword?: boolean;
  prenoms?: string;
  pinSecurityEnabled?: boolean;
  telephone?: string;
  nom?: string;
  prenom?: string;
  scoreCredit?: number;
  scoreJulaba?: number;
  actif?: boolean;
  lastLogin?: string;
  objectifMensuel?: number | null;
  primeObjectif?: number | null;
  [key: string]: unknown;
}

export interface Transaction {
  id: string;
  userId: string;
  /** Le type déclaré par le serveur.
   *
   *  `'autre'` N'EST PAS UN FOURRE-TOUT COMMODE : c'est la seule façon
   *  HONNÊTE de représenter un type que ce contexte ne connaît pas (le
   *  serveur écrit aussi 'approvisionnement'). Le ranger d'office en 'vente'
   *  le ferait compter dans le chiffre d'affaires ; en 'depense', dans le
   *  cahier. Les deux mentiraient sur l'argent. 'autre' ne correspond à aucun
   *  filtre financier — c'est exactement ce que faisait déjà, sans le dire,
   *  une chaîne inconnue avant le typage de l'axe 4. */
  type: 'vente' | 'depense' | 'recolte' | 'autre';
  productName: string;
  quantity: number;
  price: number;
  paymentMethod?: string;
  category?: string;
  date: string;
  location?: string;
  purchasePrice?: number;
  /** Le bénéfice de la vente — UN champ, pas trois (HYGIÈNE-1 axe 3). Il y
   *  avait `margin`, jamais lu, et deux autres qui recevaient la même valeur
   *  depuis deux colonnes que le serveur remplit à l'identique. */
  benefice?: number;
  source?: string;
  synced?: boolean;
  montant?: number;
  /** Les lignes de la vente. Elles étaient lues via `(transaction as any)`
   *  alors que le reste des champs du même objet étaient, eux, déclarés. */
  produits?: LigneDeVente[];
  statut?: string; // 'validee' | 'annulee' | … — pour l'annulation self-service (#20)
}

// Bénéfice d'une vente = somme des (total article − prix_achat × quantité) sur
// ses articles (details). Le niveau transaction stockait 0 → on recalcule ici
// pour l'affichage marge/bénéfice, y compris sur les ventes existantes.
// Logique extraite et testée dans services/margeVente.ts (règle « coût inconnu »).

export interface DaySession {
  id: string;
  userId: string;
  date: string;
  fondInitial: number;
  opened: boolean;
  openedAt?: string;
  closedAt?: string;
  notes?: string;
  closingNotes?: string;
  comptageReel?: number;
  ecart?: number;
}

export interface MarketplaceItem {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerRole: UserRole;
  sellerScore: number;
  productName: string;
  quantity: number;
  price: number;
  region: string;
  commune: string;
  photo?: string;
  available: boolean;
  createdAt: string;
}

interface AppContextType {
  // User & Auth
  user: User | null;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  isAuthenticated: boolean;
  accessToken: string | null;
  setAccessToken: (token: string | null) => void;
  loading: boolean;
  
  // Transactions
  transactions: Transaction[];
  addTransaction: (transaction: Omit<Transaction, 'id' | 'date'>) => void;
  reloadTransactions: () => Promise<void>;
  
  // Marketplace
  marketplaceItems: MarketplaceItem[];
  addMarketplaceItem: (item: Omit<MarketplaceItem, 'id' | 'createdAt'>) => void;
  
  // Network & Voice
  isOnline: boolean;
  voiceEnabled: boolean;
  globalVoiceOpen: boolean;
  setGlobalVoiceOpen: (open: boolean) => void;
  setVoiceEnabled: (enabled: boolean) => void;
  speak: (text: string) => void;
  voiceMuted: boolean;
  toggleVoiceMuted: () => void;
  /** Combien Tantie parle (B5). « complet » par défaut — un réglage ne peut
   *  JAMAIS taire une phrase critique pour l'argent, voir i18n/voice/niveauVoix.ts. */
  niveauVoix: NiveauVoix;
  setNiveauVoix: (n: NiveauVoix) => void;
  isSpeaking: boolean;
  speakingText: string;
  
  // UI
  roleColor: string;
  isModalOpen: boolean;
  setIsModalOpen: (isOpen: boolean) => void;
  setAppTitle: (title: string) => void;
  
  // Sessions
  currentSession: DaySession | null;
  openDay: (fondInitial: number, notes?: string) => Promise<void>;
  closeDay: (comptageReel: number, closingNotes?: string) => Promise<void>;
  updateFondInitial: (newFond: number) => Promise<void>;
  
  // Stats
  getTodayStats: () => { ventes: number; cahier: number; caisse: number; nombreVentes: number };
  getSalesHistory: (filters?: { startDate?: string; endDate?: string; productName?: string; paymentMethod?: string }) => Transaction[];
  getFinancialSummary: (period: 'today' | '7days' | '30days' | 'custom', customStart?: string, customEnd?: string) => {
    totalVentes: number;
    totalCahier: number;
    beneficeNet: number;
    nombreVentes: number;
    nombreCahier: number;
    moyenneVente: number;
    topProduits: { productName: string; quantity: number; total: number }[];
  };
  
  // Actions
  refreshUserData: () => Promise<void>;
  logout: (options?: { revokeServerSession?: boolean }) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const ROLE_COLORS: Record<UserRole, string> = {
  marchand: '#C46210',
  producteur: '#00563B',
  cooperative: '#2072AF',
  cooperateur: '#2072AF',
  institution: '#702963',
  identificateur: '#9F8170',
  administrateur: '#702963',
};

/** Session par cookie : ne pas envoyer Authorization: Bearer cookie ; JWT réel sinon. */

// Génération pour l'état visuel « isSpeaking » : seule la voix la plus récente
// réinitialise l'animation (évite le clignotement quand une voix en interrompt
// une autre). Module-level : il n'y a qu'un seul AppProvider.
let _speakUiGen = 0;

export function AppProvider({ children }: { children: ReactNode }) {
  const { setUser: setUserContext } = useUser();
  // État principal
  // Hydratation optimiste depuis le cache local : permet de RESTER CONNECTÉE
  // HORS-LIGNE. Sans ça, au démarrage sans réseau, /auth/me échoue et la vendeuse
  // est éjectée vers l'écran de connexion (impossible d'entrer). checkSession
  // confirmera/infirmera ensuite dès qu'il y a du réseau.
  const readCachedUser = (): User | null => {
    try { const raw = localStorage.getItem('julaba_auth_user'); return raw ? (JSON.parse(raw) as User) : null; } catch { return null; }
  };
  const [user, setUser] = useState<User | null>(() => readCachedUser());
  const [accessToken, setAccessToken] = useState<string | null>(() => (readCachedUser() ? 'cookie' : null));

  // Persiste la session en cache à chaque changement (pour l'hydratation
  // hors-ligne au prochain démarrage). Effacée à la déconnexion (user = null).
  useEffect(() => {
    try {
      if (user) localStorage.setItem('julaba_auth_user', JSON.stringify(user));
      else localStorage.removeItem('julaba_auth_user');
    } catch { /* ignore */ }
  }, [user]);
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  // Crédits du jour : la vente à crédit vit dans une table à part (pas dans
  // transactions). Convention comptable A : la vente compte au TOTAL dans les
  // ventes du jour, mais seul l'ACOMPTE (espèces reçues) entre dans la caisse.
  const [creditsJour, setCreditsJour] = useState<{ montant_total: number; acompte: number; created_at: string }[]>([]);
  const [marketplaceItems, setMarketplaceItems] = useState<MarketplaceItem[]>([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(() => localStorage.getItem('julaba_voice_muted') === 'true');
  // NIVEAU DE VOIX (B5). `normaliserNiveau` refuse de transformer une absence
  // de choix — ou un ancien niveau numérique « 0 » resté en mémoire — en
  // silence : sans choix explicite, on parle.
  const [niveauVoix, setNiveauVoixEtat] = useState<NiveauVoix>(() => {
    try { return normaliserNiveau(localStorage.getItem('julaba_niveau_voix')); } catch { return NIVEAU_VOIX_PAR_DEFAUT; }
  });
  const setNiveauVoix = (n: NiveauVoix) => {
    setNiveauVoixEtat(n);
    try { localStorage.setItem('julaba_niveau_voix', n); } catch { /* stockage indisponible */ }
    vtrace.info('NIVEAU_VOIX', { niveau: n });
  };
  const toggleVoiceMuted = () => setVoiceMuted(prev => { const next = !prev; localStorage.setItem('julaba_voice_muted', String(next)); return next; });
  const [userInteracted, setUserInteracted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingText, setSpeakingText] = useState('');
  const [currentSession, setCurrentSession] = useState<DaySession | null>(null);
  const [isModalOpen, setIsModalOpenState] = useState(false);
  const [globalVoiceOpen, setGlobalVoiceOpen] = useState(false);
  const modalCountRef = React.useRef(0);
  const [appTitle, setAppTitleState] = useState('Jùlaba');
  const silentRefreshRef = useRef<ReturnType<typeof setInterval> | null>(null);

  usePushNotifications(user?.id ?? null);

  // ═══════════════════════════════════════════════════════════════════
  // AUTHENTIFICATION & CHARGEMENT DONNÉES
  // ══════════════════════════════════════════════════════════════════

  // Charger les données utilisateur depuis API NestJS
  const loadUserData = async (userId: string, token: string) => {
    try {
      // Charger profil utilisateur via /auth/me (utilise le token JWT)
      const userResponse = await fetch(
        `${API_URL}/users/me`,
        {
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      let finalUserResponse = userResponse;

      if (userResponse.status === 401) {
        // Token expiré → rafraîchissement par L'UNIQUE porte (verrouillée).
        // Ce bloc en avait sa propre copie, sans verrou et sans corps : dans
        // l'APK elle ne pouvait pas aboutir, et lancée en même temps qu'une
        // autre elle révoquait toutes les sessions de la marchande.
        const refreshRes = { ok: await rafraichirSession(API_URL) };
        if (refreshRes.ok) {
          const retryRes = await fetch(`${API_URL}/users/me`, {
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
          });
          if (!retryRes.ok) {
            setUser(null);
            setAccessToken(null);
            setLoading(false);
            return;
          }
          finalUserResponse = retryRes;
        } else {
          setUser(null);
          setAccessToken(null);
          setLoading(false);
          return;
        }
      }

      if (finalUserResponse.ok) {
        const userJson = await finalUserResponse.json();
        const userData = userJson.user || userJson;
        
        const mappedUser: User = {
          id: userData.id,
          phone: userData.phone,
          firstName: toProperCase(userData.firstName || userData.first_name || ''),
          lastName: userData.lastName || userData.last_name || '',
          prenoms: toProperCase(userData.firstName || userData.first_name || ''),
          genre: userData.genre || 'femme',
          pinSecurityEnabled: userData.pinSecurityEnabled || userData.pin_security_enabled || false,
          role: userData.role as UserRole,
          region: userData.region || '',
          commune: userData.commune || '',
          activity: userData.activity || '',
          market: userData.market,
          zoneId: userData.zoneId || userData.zone_id || '',
          cooperativeName: userData.cooperativeName || userData.cooperative_name,
          institutionName: userData.institutionName || userData.institution_name,
          score: userData.score || 0,
          createdAt: userData.createdAt || userData.created_at,
          validated: userData.validated || false,
          status: userData.status,
          email: userData.email,
          photo: userData.photoUrl || userData.photo_url,
          nin: userData.nin || '',
          nationalite: userData.nationalite || userData.nationality || 'Ivoirienne',
          situationMatrimoniale: userData.situationMatrimoniale || userData.situation_matrimoniale || '',
          numCNPS: userData.numCNPS || userData.num_cnps || '',
          numCMU: userData.numCMU || userData.num_cmu || '',
          recepisse: userData.recepisse || '',
          dateNaissance: userData.dateNaissance || userData.date_naissance || '',
          lieuNaissance: userData.lieuNaissance || userData.lieu_naissance || '',
          estMembreCooperative: userData.estMembreCooperative ?? userData.est_membre_cooperative ?? false,
          categorie: userData.categorie || undefined,
          boitePostale: userData.boitePostale || userData.boite_postale || '',
          statutEntrepreneur: userData.statutEntrepreneur || userData.statut_entrepreneur || '',
          typePointVente: userData.typePointVente || userData.type_point_vente || '',
          typePointVenteAutre: userData.typePointVenteAutre || userData.type_point_vente_autre || '',
          districtId: userData.districtId || userData.district_id || '',
          districtAutre: userData.districtAutre || userData.district_autre || '',
          regionId: userData.regionId || userData.region_id || '',
          regionAutre: userData.regionAutre || userData.region_autre || '',
          departementId: userData.departementId || userData.departement_id || '',
          departementAutre: userData.departementAutre || userData.departement_autre || '',
          communeId: userData.communeId || userData.commune_id || '',
          communeAutre: userData.communeAutre || userData.commune_autre || '',
          quartierVillage: userData.quartierVillage || userData.quartier_village || '',
          mustChangePassword: userData.mustChangePassword ?? userData.must_change_password ?? false,
          cni: userData.nin || '',
          sousProfilMarchand: userData.sousProfilMarchand ?? userData.sous_profil_marchand ?? null,
          cmu: userData.numCMU || userData.num_cmu || '',
          rsti: userData.recepisse || '',
          telephone2: userData.telephone2 || userData.phone2 || '',
          objectifMensuel: userData.objectifMensuel ?? userData.objectif_mensuel ?? null,
          primeObjectif: userData.primeObjectif ?? userData.prime_objectif ?? null,
        };

        // Résoudre le nom de la zone
        if (mappedUser.zoneId) {
          try {
            const zonesRes = await fetch(`${API_URL}/zones/public/${mappedUser.zoneId}`, {
              credentials: 'include' });
            if (zonesRes.ok) {
              const zoneData = await zonesRes.json();
              if (zoneData?.nom) mappedUser.zoneNom = zoneData.nom;
            }
          } catch (e: any) { console.warn('[AppContext] zone fetch failed:', e?.message); }
        }
        setUser(mappedUser);
        setUserContext(mappedUser);
        // Déclencher vérification alertes métier au login
        fetch(`${API_URL}/notifications/alertes/check-user`, {
          method: 'POST',
          credentials: 'include',
        }).catch((e: any) => { console.warn('[AppContext] alertes check-user failed:', e?.message); });
      }

      // Charger transactions
      // UNE SEULE LECTURE DES TRANSACTIONS — HYGIÈNE-1 axe 2. Ce contexte
      // portait sa propre boucle de pagination, écrite le même jour et avec le
      // même commentaire que celle de `caisse-api` : deux copies du correctif
      // « Tu as vendu … en tout », qu'il aurait fallu penser à corriger deux
      // fois. Elle recomposait en plus à la main l'en-tête Authorization déjà
      // posé par l'intercepteur de main.tsx — une cinquième façon de
      // s'authentifier auprès du même serveur.
      const { transactions: txData } = await caisseApi.fetchCaisseTransactions();

      {
        
        const mappedTx: Transaction[] = txData.map((tx: VenteServeur) => ({
          // Ces trois lectures étaient typées `any`. Le typage montre que le
          // serveur peut omettre id et type. On NE comble pas : on laisse
          // exactement la valeur d'avant (`undefined` restait `undefined`), et
          // on nomme le trou. Combler changerait des écrans.
          id: tx.id as string,
          userId: (tx.marchand_id || tx.user_id) as string,
          type: typeTransaction(tx.type),
          productName: tx.description || tx.produit || 'Depense',
          quantity: Number(tx.quantite) || 1,
          price: Number(tx.montant) || 0,
          montant: Number(tx.montant) || 0,
          source: tx.source || 'kassa',
          // DEP-02 : `category` PORTE UNE CATÉGORIE. Cette ligne y mettait le
          // MOTIF en minuscules (« taxe mairie », « médicaments ») — un champ
          // nommé « catégorie » qui contenait du texte libre, et sur lequel le
          // camembert « dépenses par catégorie » groupait. Deux sens sur une
          // même donnée, et la vraie catégorie touchée n'arrivait jamais
          // jusqu'ici. On lit maintenant la colonne, et rien d'autre : absente
          // = absente, ce que l'écran sait nommer.
          category: tx.category,
          details: tx.details || null,
          // `??` ET NON `||` — corrigé le 18/09/2026. En JavaScript `0 || x`
          // vaut `x` : un bénéfice serveur valant EXACTEMENT ZÉRO déclenchait
          // donc le recalcul client, qui n'applique pas la même règle. Le
          // serveur et le client plafonnaient la marge à des endroits
          // DIFFÉRENTS — le serveur sur le total de la vente, le client ligne
          // par ligne — et donnaient donc deux chiffres pour une même vente.
          // Les deux étaient faux : depuis l'arbitrage du 19/09, une vente
          // globalement déficitaire doit afficher sa PERTE, pas un zéro.
          // Ce qui reste vrai ici, et qui motive le `??` : zéro est une
          // RÉPONSE du serveur, pas une absence de réponse. `0 || x` la
          // remplaçait silencieusement par un recalcul.
          // Les deux colonnes du serveur portent la même valeur ; on lit la
          // première disponible, et à défaut on recalcule depuis les lignes.
          benefice: nombreOuNull(tx.benefice) ?? nombreOuNull(tx.marge) ?? beneficeDepuisDetails(tx.details),
          date: tx.created_at ? new Date(tx.created_at).toISOString() : new Date().toISOString(),
          paymentMethod: tx.mode_paiement,
          statut: tx.statut,
          synced: true,
        }));


        setTransactions(mappedTx);
      }

      // Crédits du jour (compta convention A) — chargés en parallèle.
      void reloadCreditsJour();

      // Charger session du jour
      const today = new Date().toISOString().split('T')[0];
      const sessionResponse = await caisseApi.fetchSessionDuJour(today).catch(() => null);

      {
        const sessionData = sessionResponse?.session;
        if (sessionData) {
          // DÉFAUT NOMMÉ, NON CORRIGÉ DANS CE LOT : le typage de la réponse
          // montre que le serveur peut omettre `ouvert`, `id`, `date`. La
          // journée devient alors « ni ouverte ni fermée ». Lui donner une
          // valeur par défaut changerait l'état visible de la caisse au
          // démarrage — donc ce que voit la marchande. Hors hygiène.
          setCurrentSession({
            id: sessionData.id as string,
            userId: sessionData.marchand_id as string,
            date: sessionData.date as string,
            fondInitial: Number(sessionData.fond_initial) || 0,
            opened: sessionData.ouvert as boolean,
            openedAt: sessionData.heure_ouverture,
            closedAt: sessionData.heure_fermeture,
            notes: sessionData.notes,
          });
        }
      }
    } catch (error: any) {
      console.warn('[AppContext] loadUserData failed:', error?.message);
    } finally {
      setLoading(false);
    }
  };

  // Vérifier session au démarrage via cookie httpOnly → /auth/me
  useEffect(() => {
    const checkSession = async () => {
      try {
        let res = await fetch(`${API_URL}/auth/me`, { credentials: 'include' });

        // Token expiré → tenter refresh silencieux. On envoie le refresh token
        // stocké dans le corps (le cookie refresh est bloqué cross-domaine mobile).
        if (res.status === 401) {
          // C'était la SEULE des quatre copies qui envoyait le jeton stocké,
          // donc la seule capable d'aboutir dans l'APK. Son comportement est
          // devenu celui de tout le monde : `rafraichirSession` envoie le jeton,
          // range celui d'après, et tient le verrou.
          if (await rafraichirSession(API_URL)) {
            res = await fetch(`${API_URL}/auth/me`, { credentials: 'include' });
          }
        }

        if (res.ok) {
          const json = await res.json();
          const userData = json.user || json;

          const userDataMapped = {
            id: userData.id,
            phone: userData.phone || '',
            firstName: toProperCase(userData.firstName || userData.first_name || ''),
            prenoms: toProperCase(userData.firstName || userData.first_name || ''),
            lastName: userData.lastName || userData.last_name || '',
            role: normalizeRole(userData.role) as unknown as UserRole,
            region: userData.region || '',
            commune: userData.commune || '',
            activity: userData.activity || '',
            market: userData.market || '',
            zoneId: userData.zoneId || userData.zone_id || '',
            score: userData.score || 0,
            createdAt: userData.createdAt || '',
            validated: userData.validated || false,
            pinSecurityEnabled: userData.pinSecurityEnabled || userData.pin_security_enabled || false,
            objectifMensuel: userData.objectifMensuel ?? userData.objectif_mensuel ?? null,
            primeObjectif: userData.primeObjectif ?? userData.prime_objectif ?? null,
            sousProfilMarchand: userData.sousProfilMarchand ?? userData.sous_profil_marchand ?? null,
            mustChangePassword: !!(userData.mustChangePassword ?? userData.must_change_password),
          };
          // Détecter mustChangePassword AVANT de monter l'app (évite la cascade qui efface les cookies)
          const mustChange = !!(userData.mustChangePassword || userData.must_change_password);
          if (mustChange) {
            setSuspendRefresh(true);
            setUser(userDataMapped);
            setUserContext(userDataMapped);
            setAccessToken('cookie');
            setLoading(false);
            if (!window.location.pathname.includes('change-password')) {
              window.location.href = '/change-password';
            }
            return;
          }
          setSuspendRefresh(false);
          setUser(userDataMapped);
          setUserContext(userDataMapped);
          setAccessToken('cookie');
          await loadUserData(userData.id, 'cookie');
        } else {
          // Le serveur a RÉPONDU. On ne déconnecte QUE sur un refus d'auth
          // explicite (401/403). Les autres codes (ex. 5xx pendant le réveil du
          // serveur Render) ne doivent pas éjecter une session en cache.
          if (res.status === 401 || res.status === 403) {
            try {
              localStorage.removeItem('julaba_auth_user');
              localStorage.removeItem('julaba_access_token');
              localStorage.removeItem('julaba_refresh_token');
            } catch { /* ignore */ }
            setUser(null); setAccessToken(null);
          }
          setLoading(false);
        }
      } catch (e: any) {
        // Erreur RÉSEAU (hors-ligne) : on GARDE la session en cache pour rester
        // connectée hors-ligne — surtout ne pas éjecter vers l'écran de connexion.
        console.warn('[AppContext] checkSession réseau KO (hors-ligne?):', e?.message);
        const cached = readCachedUser();
        if (cached) { setUser(cached); setAccessToken('cookie'); }
        setLoading(false);
      }
    };

    // Silent refresh automatique toutes les 13 minutes
    silentRefreshRef.current = setInterval(() => {
      // Même porte que partout ailleurs : la minuterie ne doit surtout pas
      // rafraîchir en parallèle d'une vente qui rafraîchit déjà.
      void rafraichirSession(API_URL);
    }, 13 * 60 * 1000);

    checkSession();

    const handleTokenReady = () => { checkSession(); };
    window.addEventListener('julaba:token-ready', handleTokenReady);
    return () => {
      window.removeEventListener('julaba:token-ready', handleTokenReady);
      if (silentRefreshRef.current) {
        clearInterval(silentRefreshRef.current);
        silentRefreshRef.current = null;
      }
    };
  }, []);

  // Refresh JWT refusé (ex. token réutilisé) : purge localStorage / sessionStorage + logout serveur (cookies httpOnly)
  useEffect(() => {
    const onSessionExpired = () => {
      clearAuthClientState(API_URL);
      setUser(null);
      setUserContext(null);
      setAccessToken(null);
      setTransactions([]);
      setMarketplaceItems([]);
      setCurrentSession(null);
      setLoading(false);
    };
    window.addEventListener('julaba:session-expired', onSessionExpired);
    return () => window.removeEventListener('julaba:session-expired', onSessionExpired);
  }, []);

  // Rafraîchir données utilisateur
  const refreshUserData = async () => {
    if (user?.id && accessToken) {
      await loadUserData(user.id, accessToken);
    }
  };

  // Déconnexion
  const logout = async (options: { revokeServerSession?: boolean } = {}) => {
    if (options.revokeServerSession !== false) {
      let refreshToken: string | null = null;
      try { refreshToken = localStorage.getItem('julaba_refresh_token'); } catch { /* stockage indisponible */ }
      try {
        await fetch(`${API_URL}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: refreshToken ? JSON.stringify({ refreshToken }) : undefined,
        });
      } catch { /* silencieux — on continue la déconnexion locale */ }
    }

    if (silentRefreshRef.current) {
      clearInterval(silentRefreshRef.current);
      silentRefreshRef.current = null;
    }

    setUser(null);
    setUserContext(null);
    setAccessToken(null);
    setTransactions([]);
    setMarketplaceItems([]);
    setCurrentSession(null);

    // Nettoyer uniquement les données non-sensibles
    localStorage.removeItem('julaba_user_data');
    localStorage.removeItem('julaba_voice_disabled');
    // Jetons d'auth mobile + session en cache
    localStorage.removeItem('julaba_access_token');
    localStorage.removeItem('julaba_refresh_token');
    localStorage.removeItem('julaba_auth_user');
    sessionStorage.removeItem('julaba_user');
  };

  const logoutRef = useRef(logout);
  useEffect(() => {
    logoutRef.current = logout;
  }, [logout]);

  // Force logout déclenché depuis EntryGate (rôle inconnu, état zombie post-auth)
  // Effectue logout serveur complet + nettoyage local
  useEffect(() => {
    const onForceLogout = () => {
      console.warn('[AppContext] julaba:force-logout received - logout forcé');
      void logoutRef.current();
    };
    window.addEventListener('julaba:force-logout', onForceLogout);
    return () => window.removeEventListener('julaba:force-logout', onForceLogout);
  }, []);

  // ═══════════════════════════════════════════════════════════════════
  // TANTIE SAGESSE - Synthèse vocale avec ElevenLabs
  // ═══════════════════════════════════════════════════════════════════
  
  const speak = async (text: string) => {
    vtrace.ttsAppel('AppContext.speak', text, { role: user?.role ?? null, muet: voiceMuted });
    if (!text?.trim()) return;
    // VOIX OUVERTE AUX TROIS RÔLES — décision §8.1 de l'audit UX (06/10/2026,
    // AUDIT-UX-ROLES-2026-10-06), exécutée le jour même. L'ancien garde
    // « role !== 'marchand' → return » rendait ~40 appels producteur muets
    // (RecolteForm, CommandesProducteurPage, Revenus…) et le bouton Tata
    // inerte pour l'identificateur : le canal d'assistance principal d'un
    // produit voice-first n'existait que pour un rôle sur trois, en
    // contradiction avec la doctrine elle-même (« Aucune information
    // importante ne doit exister uniquement sous forme de texte », Patrick
    // 20/09). Le muet utilisateur reste LA borne : elle passe avant tout.
    if (voiceMuted) vtrace.ttsIgnoree('AppContext.speak', text, 'muet');
    if (voiceMuted) return;
    // Plus de garde « if (isSpeaking) return » : une action utilisateur DOIT
    // pouvoir interrompre l'annonce en cours. Le chef d'orchestre (audioManager)
    // sérialise et coupe tout le reste (voix + clips) avant de parler.
    const safeText = text.replace(/[<>]/g, "");
    const gen = ++_speakUiGen;
    setSpeakingText(safeText);
    setIsSpeaking(true);
    try {
      await audioManager.speak(safeText, { priority: "user" });
    } finally {
      // Ne réinitialise l'état visuel que si aucune voix plus récente n'a démarré.
      if (_speakUiGen === gen) {
        setSpeakingText("");
        setIsSpeaking(false);
      }
    }
  };

  // Synchronise le mute global du chef d'orchestre : couvre AUSSI les annonces
  // automatiques (ObjectifContext) et le rapport hebdo, qui appellent l'audioManager
  // en direct sans passer par ce `speak`.
  useEffect(() => { audioManager.setVoiceMuted(voiceMuted); }, [voiceMuted]);

  // Activer la voix après la première interaction utilisateur
  useEffect(() => {
    const handleInteraction = () => {
      setUserInteracted(true);
      setVoiceEnabled(true);
    };
    window.addEventListener('click', handleInteraction, { once: true });
    window.addEventListener('touchstart', handleInteraction, { once: true });
    return () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('touchstart', handleInteraction);
    };
  }, []);

  // Synchroniser le flag voice_disabled selon le rôle utilisateur
  useEffect(() => {
    // La doctrine voice-first s'applique aussi aux identificateurs (060c333,
    // agent UX producteur) : seul le rôle institutionnel conserve ici le
    // mode silencieux historique.
    const disabledRoles = ['institution'];
    if (!user || !user.role) {
      localStorage.removeItem('julaba_voice_disabled');
      return;
    }
    if (disabledRoles.includes(user.role as string)) {
      localStorage.setItem('julaba_voice_disabled', 'true');
    } else {
      localStorage.removeItem('julaba_voice_disabled');
    }
  }, [user?.id, user?.role]);

  // Monitor online/offline status
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // speak('Connexion rétablie'); // désactivé — boucle audio
    };
    const handleOffline = () => {
      setIsOnline(false);
      // speak('Mode hors ligne'); // désactivé — boucle audio
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [voiceEnabled]);

  // ═══════════════════════════════════════════════════════════════════
  // TRANSACTIONS & MARKETPLACE
  // ════════════════════════════════════════════════��══════════════════

  const addTransaction = async (transaction: Omit<Transaction, 'id' | 'date'>) => {
    const newTransaction: Transaction = {
      ...transaction,
      id: Date.now().toString(),
      date: new Date().toISOString(),
      synced: false,
    };
    
    setTransactions((prev) => [newTransaction, ...prev]);
    eventBus.emit(EVENTS.TRANSACTION_CREATED, newTransaction, { idempotencyKey: newTransaction.id, priority: 'high' });
    eventBus.emit(EVENTS.WALLET_UPDATED, { userId: newTransaction.userId }, { priority: 'high' });

    // Sync avec API si connecté
    if (accessToken && user) {
      const isDepense = transaction.type === 'depense';
      const endpoint = isDepense ? '/caisse/depense' : '/caisse/vente';
      const payload = isDepense
        ? {
            montant: transaction.price * transaction.quantity,
            description: transaction.productName || '',
            // DEP-02 : la catégorie part telle qu'elle a été TOUCHÉE, ou
            // pas du tout. Le `|| 'autre'` envoyait « autre » sur une dépense
            // sans catégorie — un CHOIX possible de la marchande, collé sur
            // une absence de choix.
            categorie: transaction.category,
            mode_paiement: transaction.paymentMethod || 'especes',
          }
        : {
            // Quatre `as any` ici, sur l'écriture d'une VENTE — alors que
            // `category`, `montant` et `source` étaient déjà déclarés sur
            // `Transaction`. Seul `produits` manquait ; il a été ajouté.
            // C'est ce genre de cast qui avait laissé `source` ne jamais
            // partir : le compilateur ne pouvait rien en dire.
            montant: transaction.montant || transaction.price * transaction.quantity,
            produit: transaction.productName,
            produits: transaction.produits || [{ nom: transaction.productName, quantite: transaction.quantity }],
            quantite: transaction.quantity,
            mode_paiement: transaction.paymentMethod,
            source: transaction.source || 'kassa',
          };
      try {
        // #6 : un POST en erreur (4xx/5xx) ne "réussissait" plus en silence —
        // `apiRequest` lève, et son erreur porte le statut. Cette écriture de
        // vente passe désormais par la MÊME porte que celle de la caisse, avec
        // le rafraîchissement de session que ce chemin n'avait pas.
        await apiRequest(API_URL, endpoint, { method: 'POST', body: JSON.stringify(payload) });

        // Marquer comme synchronisé
        setTransactions((prev) =>
          prev.map((tx) => (tx.id === newTransaction.id ? { ...tx, synced: true } : tx))
        );
        eventBus.emit(EVENTS.CAISSE_VENTE, { ...newTransaction, synced: true }, { idempotencyKey: newTransaction.id + '-synced', priority: 'high' });
      } catch (error: any) {
        // Un rejet métier (produit absent, stock insuffisant, journée fermée)
        // est définitif : retirer l'optimisme local et ne jamais le rejouer.
        if (error instanceof HttpError && error.status >= 400 && error.status < 500) {
          setTransactions((prev) => prev.filter((tx) => tx.id !== newTransaction.id));
          console.warn('[AppContext] vente rejetée, retirée de la caisse:', {
            status: error.status,
            message: error.message,
            product: transaction.productName,
          });
          return;
        }
        // #6 : ne plus perdre la transaction -> file durable, rejeu à la reconnexion.
        console.warn('[AppContext] addTransaction sync failed, mise en file:', error?.message);
        // FAIL CLOSED : ce bloc ne s'exécute que si `user` est déjà vérifié
        // truthy (garde plus haut) — `user.id` est donc un identifiant réel ici,
        // jamais un secours 'anon'. Si enfilerOperation refuse malgré tout
        // (garde défensive côté fonction), l'échec reste local à cette
        // synchronisation best-effort — déjà journalisé plus haut.
        try { await enfilerOperation(endpoint, payload, user?.id); } catch (e) { console.warn('[AppContext] mise en file refusée:', (e as Error)?.message); }
      }
    }
  };

  const addMarketplaceItem = (item: Omit<MarketplaceItem, 'id' | 'createdAt'>) => {
    const newItem: MarketplaceItem = {
      ...item,
      id: Date.now().toString(),
      createdAt: new Date().toISOString(),
    };
    setMarketplaceItems((prev) => [newItem, ...prev]);
    // FUTURE: sync /api/v1/caisse/produits
  };

  // ═══════════════════════════════════════════════════════════════════
  // SESSIONS JOURNALIÈRES
  // ═══════════════════════════════════════════════════════════════════

  const openDay = async (fondInitial: number, notes?: string) => {
    const newSession: DaySession = {
      id: Date.now().toString(),
      userId: user?.id || '',
      date: new Date().toISOString().split('T')[0],
      fondInitial,
      opened: true,
      openedAt: new Date().toISOString(),
      notes,
    };
    
    setCurrentSession(newSession);

    // Sync avec API. La réponse du serveur FAIT FOI : elle était ignorée, si
    // bien que l'écran affichait un fond que la base n'avait pas retenu (elle
    // voyait 5 000, la base gardait 0 — caisse théorique fausse d'autant).
    // Hors ligne ou en cas d'échec réseau, l'état local optimiste est conservé :
    // on ne bloque jamais la vendeuse.
    if (accessToken) {
      try {
        const reponse = await caisseApi.ouvrirSession(fondInitial, notes);
        {
          const { session, fond_conserve } = reponse;
          if (session) {
            const fondRetenu = Number(session.fond_initial) || 0;
            setCurrentSession({
              ...newSession,
              id: session.id || newSession.id,
              fondInitial: fondRetenu,
              opened: session.ouvert !== false,
              openedAt: session.heure_ouverture || newSession.openedAt,
            });
            // Son fond du jour était déjà déclaré : le serveur ne l'a pas
            // remplacé. On le DIT — une marchande qui ne lit pas ne doit pas
            // deviner pourquoi le montant affiché n'est pas celui qu'elle a tapé.
            if (fond_conserve && fondRetenu !== fondInitial) {
              void speak(
                `Ta journée est déjà ouverte avec ${fondRetenu} francs. Pour changer ce montant, touche Modifier le fond.`,
              );
            }
          }
        }
      } catch (error: any) {
        console.warn('[AppContext] openDay sync failed:', error?.message);
      }
    }
  };

  const closeDay = async (comptageReel: number, closingNotes?: string) => {
    if (!currentSession) return;

    const stats = getTodayStats();
    const caisseTheorique = currentSession.fondInitial + stats.ventes - stats.cahier;
    const ecart = comptageReel - caisseTheorique;

    const updatedSession: DaySession = {
      ...currentSession,
      opened: false,
      closedAt: new Date().toISOString(),
      comptageReel,
      ecart,
      closingNotes,
    };

    // Sync avec API
    if (accessToken) {
      try {
        await caisseApi.fermerSession(comptageReel, closingNotes);
      } catch (error: any) {
        console.warn('[AppContext] closeDay sync failed:', error?.message);
      }
    }

    // La journée FERMÉE reste en mémoire, on ne l'efface pas.
    //
    // `setCurrentSession(null)` faisait retomber le fond à 0 dans le calcul de
    // la caisse : l'accueil passait de 6 500 F à 1 500 F juste après la
    // fermeture, sans qu'un franc ait bougé. Un chiffre qui se contredit tout
    // seul est un incident au sens du principe 8 — et c'est exactement le
    // moment où une marchande vérifie qu'elle peut nous faire confiance.
    //
    // `opened: false` suffit à dire que la journée est close : tout le reste du
    // code teste `currentSession?.opened`, pas l'existence de l'objet.
    setCurrentSession(updatedSession);
  };

  // « Modifier le fond » — seul chemin pour changer un fond déjà déclaré.
  // Cet écran était purement décoratif : il changeait l'affichage et le
  // montant revenait au rechargement (`// FUTURE: sync`, jamais fait). Le
  // serveur journalise désormais chaque correction (ancien, nouveau, heure,
  // autrice) — l'argent d'une marchande ne change pas sans laisser de trace.
  const updateFondInitial = async (newFond: number) => {
    // PAS de garde `if (!currentSession) return` : c'était elle qui perdait
    // silencieusement l'argent. L'accueil d'une marchande n'expose aucun bouton
    // « Ouvrir ma journée » — son seul chemin est « Modifier le fond ». Avant
    // sa première vente, aucune journée n'existe : on renvoyait donc sans rien
    // faire, et le montant qu'elle venait de composer en billets disparaissait.
    // Le serveur crée désormais la journée à cette occasion (PATCH session/fond).
    setCurrentSession((prev) =>
      prev
        ? { ...prev, fondInitial: newFond }
        : {
            id: `local-${Date.now()}`,
            userId: user?.id || '',
            date: new Date().toISOString().split('T')[0],
            fondInitial: newFond,
            opened: true,
            openedAt: new Date().toISOString(),
          },
    );

    if (accessToken) {
      try {
        const reponse = await caisseApi.modifierFondSession(newFond);
        {
          const { session } = reponse;
          if (session) {
            setCurrentSession((prev) => ({
              id: session.id || prev?.id || `local-${Date.now()}`,
              userId: prev?.userId || user?.id || '',
              date: session.date || prev?.date || new Date().toISOString().split('T')[0],
              fondInitial: Number(session.fond_initial) || 0,
              opened: session.ouvert !== false,
              openedAt: session.heure_ouverture || prev?.openedAt,
            }));
          }
        }
      } catch (error: any) {
        // Un refus du serveur arrive maintenant ICI, avec son statut porté par
        // l'erreur : un seul endroit à lire pour savoir que le fond n'a pas été
        // enregistré, au lieu de deux branches qui disaient la même chose.
        console.warn('[AppContext] updateFondInitial sync failed:', error?.message);
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════════
  // STATISTIQUES & RAPPORTS
  // ═══════════════════════════════════════════════════════════════════

  const getTodayStats = () => {
    // Jour LOCAL (appareil) des deux côtés de la comparaison — cf. utils/jourLocal.
    // À Abidjan (UTC+0) identique à l'ancien jour UTC ; correct ailleurs.
    const today = jourLocal();
    const todayTransactions = transactions.filter(
      (t) => jourLocal(t.date) === today
    );

    // Une vente ANNULÉE garde type==='vente' (le back-end gèle l'argent, il pose
    // seulement statut='annulee') → on doit l'exclure de la caisse du jour, sinon
    // « Ma caisse aujourd'hui » sur-compte des ventes déjà annulées (écart recette).
    // Même règle que statsVente.venteComptee / CaisseContext.venteActive.
    const ventesTransactions = todayTransactions.filter((t) => t.type === 'vente' && t.statut !== 'annulee');

    // Ventes ESPÈCES (transactions) : entrent en caisse ET dans les ventes.
    const ventesEspeces = ventesTransactions.reduce((acc, t) => acc + (t.montant || t.price * t.quantity || 0), 0);

    // Ventes À CRÉDIT du jour (table à part). Convention A :
    //  • le TOTAL s'ajoute aux « ventes du jour » (elle a bien vendu) ;
    //  • seul l'ACOMPTE reçu entre dans la caisse (le reste = créance au carnet).
    const creditsAujourdhui = (creditsJour || []).filter((c) => jourLocal(c.created_at || '') === today);
    const ventesCredit = creditsAujourdhui.reduce((acc, c) => acc + (c.montant_total || 0), 0);
    const acomptesCredit = creditsAujourdhui.reduce((acc, c) => acc + (c.acompte || 0), 0);

    const ventes = ventesEspeces + ventesCredit;              // volume d'affaires
    const nombreVentes = ventesTransactions.length + creditsAujourdhui.length;

    const cahier = todayTransactions
      .filter((t) => t.type === 'depense')
      .reduce((acc, t) => acc + (t.montant || t.price * t.quantity || 0), 0);

    // « Ce que tu devrais avoir » = argent RÉELLEMENT reçu : fond + espèces
    // (ventes espèces + acomptes crédit) − dépenses. La créance n'est PAS du cash.
    const encaisse = ventesEspeces + acomptesCredit;
    const caisse = (currentSession?.fondInitial || 0) + encaisse - cahier;

    return { ventes, cahier, caisse, nombreVentes };
  };

  // Recharger les transactions depuis l'API — appelable depuis n'importe où
  // Recharge les crédits (pour la compta du jour). Silencieux : si l'appel échoue,
  // les stats espèces restent justes, seul l'apport crédit manque temporairement.
  const reloadCreditsJour = async () => {
    try {
      // Même lecture des crédits que la caisse elle-même : c'était une seconde
      // requête vers la même ressource, avec sa propre gestion d'erreur.
      const json = await caisseApi.fetchCredits();
      const rows = Array.isArray(json?.credits) ? json.credits : [];
      setCreditsJour(rows.map((c: CreditServeur) => ({
        montant_total: Number(c.montant_total) || 0,
        acompte: Number(c.acompte) || 0,
        created_at: c.created_at ? new Date(c.created_at).toISOString() : new Date().toISOString(),
      })));
    } catch { /* silencieux */ }
  };

  const reloadTransactions = async () => {
    void reloadCreditsJour(); // en parallèle : crédits du jour pour la compta
    try {
      // Même pagination que le chargement initial : un rechargement qui
      // s'arrête à 500 rendrait le correctif inutile dès la première mise à jour.
      const { transactions: txData } = await caisseApi.fetchCaisseTransactions();
      {
        const mappedTx: Transaction[] = txData.map((tx: VenteServeur) => ({
          // Ces trois lectures étaient typées `any`. Le typage montre que le
          // serveur peut omettre id et type. On NE comble pas : on laisse
          // exactement la valeur d'avant (`undefined` restait `undefined`), et
          // on nomme le trou. Combler changerait des écrans.
          id: tx.id as string,
          userId: (tx.marchand_id || tx.user_id) as string,
          type: typeTransaction(tx.type),
          productName: tx.description || tx.produit || 'Depense',
          quantity: Number(tx.quantite) || 1,
          price: Number(tx.montant) || 0,
          montant: Number(tx.montant) || 0,
          source: tx.source || 'kassa',
          // Cette seconde projection des MÊMES lignes ne lisait pas `category`
          // du tout : après un rechargement, la catégorie d'une dépense
          // disparaissait de l'écran. Deux lectures d'une même table qui ne
          // rendent pas la même chose — on les aligne.
          category: tx.category,
          details: tx.details || null,
          // `??` ET NON `||` — corrigé le 18/09/2026. En JavaScript `0 || x`
          // vaut `x` : un bénéfice serveur valant EXACTEMENT ZÉRO déclenchait
          // donc le recalcul client, qui n'applique pas la même règle. Le
          // serveur et le client plafonnaient la marge à des endroits
          // DIFFÉRENTS — le serveur sur le total de la vente, le client ligne
          // par ligne — et donnaient donc deux chiffres pour une même vente.
          // Les deux étaient faux : depuis l'arbitrage du 19/09, une vente
          // globalement déficitaire doit afficher sa PERTE, pas un zéro.
          // Ce qui reste vrai ici, et qui motive le `??` : zéro est une
          // RÉPONSE du serveur, pas une absence de réponse. `0 || x` la
          // remplaçait silencieusement par un recalcul.
          // Les deux colonnes du serveur portent la même valeur ; on lit la
          // première disponible, et à défaut on recalcule depuis les lignes.
          benefice: nombreOuNull(tx.benefice) ?? nombreOuNull(tx.marge) ?? beneficeDepuisDetails(tx.details),
          date: tx.created_at ? new Date(tx.created_at).toISOString() : new Date().toISOString(),
          paymentMethod: tx.mode_paiement,
          statut: tx.statut,
          synced: true,
        }));
        setTransactions(mappedTx);
      }
    } catch (e: any) { console.warn('[AppContext] reloadTransactions failed:', e?.message); }
  };

  // Écouter les événements de vente depuis CaisseContext via eventBus
  useEffect(() => {
    const unsub1 = eventBus.subscribe(EVENTS.CAISSE_VENTE, () => { reloadTransactions(); });
    const unsub2 = eventBus.subscribe(EVENTS.TRANSACTION_CREATED, () => { reloadTransactions(); });
    return () => { unsub1?.(); unsub2?.(); };
  }, []);

  const getSalesHistory = (filters?: { startDate?: string; endDate?: string; productName?: string; paymentMethod?: string }) => {
    let filteredTransactions = transactions.filter((t) => t.type === 'vente');

    const dateDebut = filters?.startDate;
    if (dateDebut) {
      filteredTransactions = filteredTransactions.filter((t) => new Date(t.date) >= new Date(dateDebut));
    }
    const dateFin = filters?.endDate;
    if (dateFin) {
      filteredTransactions = filteredTransactions.filter((t) => new Date(t.date) <= new Date(dateFin));
    }
    if (filters?.productName) {
      filteredTransactions = filteredTransactions.filter((t) => t.productName.toLowerCase().includes((filters.productName ?? '').toLowerCase()));
    }
    if (filters?.paymentMethod) {
      filteredTransactions = filteredTransactions.filter((t) => t.paymentMethod?.toLowerCase().includes((filters.paymentMethod ?? '').toLowerCase()));
    }

    return filteredTransactions;
  };

  const getFinancialSummary = (period: 'today' | '7days' | '30days' | 'custom', customStart?: string, customEnd?: string) => {
    let filteredTransactions = transactions;

    const today = new Date();
    const startDate = new Date(today);
    const endDate = new Date(today);

    switch (period) {
      case 'today':
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        break;
      case '7days':
        startDate.setDate(today.getDate() - 6);
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        break;
      case '30days':
        startDate.setDate(today.getDate() - 29);
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        break;
      case 'custom':
        if (customStart && customEnd) {
          startDate.setTime(new Date(customStart).getTime());
          endDate.setTime(new Date(customEnd).getTime());
          // LE DERNIER JOUR COMPTE — 25/09/2026.
          //
          // Les trois autres périodes bornent leur fin à 23:59:59.999 ; celle-ci
          // ne le faisait pas. `new Date('2026-09-25')` vaut MINUIT, donc toute
          // vente de la journée tombait hors de la période.
          //
          // Mesuré par l'agent de test : « Perso du 25/09 au 25/09 affiche 0,
          // alors qu'Aujourd'hui affiche 11 750 » — et « Perso du 01/09 au
          // 25/09 » donnait 3 500, MOINS que les 7 derniers jours. Une période
          // plus longue qui montre moins d'argent : la marchande ne peut que
          // conclure qu'elle a perdu des ventes.
          //
          // Quand elle choisit « du 1er au 25 », elle veut le 25 dedans.
          startDate.setHours(0, 0, 0, 0);
          endDate.setHours(23, 59, 59, 999);
        }
        break;
    }

    filteredTransactions = filteredTransactions.filter((t) => new Date(t.date) >= startDate && new Date(t.date) <= endDate);

    // Une vente ANNULÉE (#20) ne compte dans aucun agrégat : CA, volume, top
    // produits (règle unique : services/statsVente.ts → venteComptee). Cohérent
    // avec l'écran « Ventes passées ».
    const totalVentes = filteredTransactions
      .filter((t) => t.type === 'vente' && venteComptee(t))
      .reduce((acc, t) => acc + (t.montant || t.price || 0), 0);

    const totalCahier = filteredTransactions
      .filter((t) => t.type === 'depense')
      .reduce((acc, t) => acc + (t.montant || t.price || 0), 0);

    const beneficeNet = totalVentes - totalCahier;

    const nombreVentes = filteredTransactions.filter((t) => t.type === 'vente' && venteComptee(t)).length;
    const nombreCahier = filteredTransactions.filter((t) => t.type === 'depense').length;

    const moyenneVente = nombreVentes > 0 ? totalVentes / nombreVentes : 0;

    // Top produits : total = somme des montants (jamais price * quantity, car
    // price porte deja le total -> gonflerait le CA), quantite = vraie quantite.
    // Calcul pur et teste : services/statsVente.ts (bugs #10/#11).
    const topProduits = topProduitsVentes(filteredTransactions, 5);

    return {
      totalVentes,
      totalCahier,
      beneficeNet,
      nombreVentes,
      nombreCahier,
      moyenneVente,
      topProduits,
    };
  };

  // ═══════════════════════════════════════════════════════════════════
  // UI HELPERS
  // ═══════════════════════════════════════════════════════════════════

  const roleColor = user ? ROLE_COLORS[user.role] : '#C46210';

  // Double-tap global pour ouvrir Tata Nanti Lou
  useEffect(() => {
    let lastTap = 0;
    const handleDoubleTap = (e: TouchEvent) => {
      const now = Date.now();
      const timeDiff = now - lastTap;
      // Double-tap en moins de 300ms sur zone neutre (pas un bouton/input)
      const target = e.target as HTMLElement;
      const isInteractive = target.closest('button, input, textarea, select, a, [role="button"]');
      if (timeDiff < 300 && timeDiff > 0 && !isInteractive) {
        e.preventDefault();
        setGlobalVoiceOpen(true);
      }
      lastTap = now;
    };
    // Raccourci clavier : Alt+V sur desktop
    const handleKeyboard = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'v') {
        e.preventDefault();
        setGlobalVoiceOpen(prev => !prev);
      }
    };
    window.addEventListener('touchend', handleDoubleTap, { passive: false });
    window.addEventListener('keydown', handleKeyboard);
    return () => {
      window.removeEventListener('touchend', handleDoubleTap);
      window.removeEventListener('keydown', handleKeyboard);
    };
  }, []);

  const setIsModalOpen = (open: boolean) => {
    if (open) {
      modalCountRef.current += 1;
    } else {
      modalCountRef.current = Math.max(0, modalCountRef.current - 1);
    }
    setIsModalOpenState(modalCountRef.current > 0);
  };

  const setAppTitle = (title: string) => {
    setAppTitleState(title);
  };

  // ═══════════════════════════════════════════════════════════════════
  // CONTEXT VALUE
  // ═══════════════════════════════════════════════════════════════════

  const value: AppContextType = {
    user,
    setUser,
    isAuthenticated: !!user && !!accessToken,
    accessToken,
    setAccessToken,
    loading,
    transactions,
    addTransaction,
    reloadTransactions,
    marketplaceItems,
    addMarketplaceItem,
    isOnline,
    voiceEnabled,
    globalVoiceOpen,
    setGlobalVoiceOpen,
    setVoiceEnabled,
    speak,
    voiceMuted,
    toggleVoiceMuted,
    niveauVoix,
    setNiveauVoix,
    isSpeaking,
    speakingText,
    roleColor,
    isModalOpen,
    setIsModalOpen,
    setAppTitle,
    currentSession,
    openDay,
    closeDay,
    updateFondInitial,
    getTodayStats,
    getSalesHistory,
    getFinancialSummary,
    refreshUserData,
    logout,
  };


  // Auto-refresh polling
  useAutoRefresh({
    intervalMs: 30000,
    enabled: !!user?.id,
    debugLabel: "AppContext:stats",
    onRefresh: async () => {
      if (!user?.id) return;
      try {
        await reloadTransactions();
      } catch (e: any) {
        console.warn('[AppContext] autoRefresh failed:', e?.message);
      }
    },
  });

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    return {
      user: null,
      setUser: () => {},
      isAuthenticated: false,
      accessToken: null,
      setAccessToken: () => {},
      loading: false,
      transactions: [],
      addTransaction: () => {},
      reloadTransactions: async () => {},
      marketplaceItems: [],
      addMarketplaceItem: () => {},
      isOnline: true,
      voiceEnabled: false,
      globalVoiceOpen: false,
      setGlobalVoiceOpen: () => {},
      setVoiceEnabled: () => {},
      speak: () => {},
      voiceMuted: false,
      toggleVoiceMuted: () => {},
      niveauVoix: NIVEAU_VOIX_PAR_DEFAUT,
      setNiveauVoix: () => {},
      isSpeaking: false,
      speakingText: '',
      roleColor: '#C46210',
      isModalOpen: false,
      setIsModalOpen: () => {},
      setAppTitle: () => {},
      currentSession: null,
      openDay: async () => {},
      closeDay: async () => {},
      updateFondInitial: async () => {},
      getTodayStats: () => ({ ventes: 0, cahier: 0, caisse: 0, nombreVentes: 0 }),
      getSalesHistory: () => [],
      getFinancialSummary: () => ({
        totalVentes: 0,
        totalCahier: 0,
        beneficeNet: 0,
        nombreVentes: 0,
        nombreCahier: 0,
        moyenneVente: 0,
        topProduits: [],
      }),
      refreshUserData: async () => {},
      logout: async () => {},
    } as AppContextType;
  }
  return {
    ...context,
    speak: typeof context.speak === 'function' ? context.speak : async () => {},
  };
}
