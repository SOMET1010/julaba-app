import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import * as cyclesApiAdapterMod from '../services/api/producteur-api-adapter';
import { API_URL } from '../utils/api';
const cyclesApi = cyclesApiAdapterMod.cyclesApiAdapter;
const recoltesApi = cyclesApiAdapterMod.recoltesApiAdapter;
const publicationsApi = cyclesApiAdapterMod.publicationsApiAdapter;

// Alias pour les types
type CreateCycleData = cyclesApiAdapterMod.CreateCycleData;
type UpdateCycleData = cyclesApiAdapterMod.UpdateCycleData;
type CompleteCycleData = cyclesApiAdapterMod.CompleteCycleData;
type CreateRecolteData = cyclesApiAdapterMod.CreateRecolteData;
type UpdateRecolteData = cyclesApiAdapterMod.UpdateRecolteData;
type CreatePublicationData = cyclesApiAdapterMod.CreatePublicationData;
type UpdatePublicationData = cyclesApiAdapterMod.UpdatePublicationData;
import { DEV_MODE, devLog } from '../config/devMode';
import { useApp } from './AppContext';
import { NOT_AUTHENTICATED, apiRequest } from '../services/api/api-client';
// BUG-008 — la file hors-ligne du producteur : récolte et publication ne
// meurent plus avec le réseau. La sémantique de rejeu est celle de la caisse
// (offlineCaisse), empruntée, pas recopiée.
import {
  enfilerRecolte,
  enfilerPublication,
  synchroniserProducteur,
  surMiseEnFile as surMiseEnFileProducteur,
  type OperationCaisse,
} from '../voice-offline/offlineProducteur';
import { estPermanent } from '../voice-offline/offlineCaisse';

/**
 * ═══════════════════════════════════════════════════════════════════
 * JÙLABA — ProducteurContext
 * ═══════════════════════════════════════════════════════════════════
 * Gestion complète des cycles de production, récoltes et publications
 */

export interface ProducteurStats {
  recoltesTotales: number; // NOMBRE de récoltes (compte), pas des kg
  recoltesVendues: number;
  revenusTotal: number;
  commandesEnCours: number;
  cyclesActifs: number;
  publicationsActives: number;
  // Production en KILOS (jamais un compte) — alimente « Récoltes du jour ».
  recoltesKgTotal: number;
  recoltesKgJour: number;
  stockDisponibleKg: number;
  stockVenduKg: number;
  stockLivreKg: number;
  commandesKg: number;
  livreesKg: number;
  // Revenus (FCFA) — source de vérité : commandes du vendeur.
  revenusJour: number;
}

export interface Cycle {
  id: string;
  culture: string;
  surface: number;
  parcelle?: string;
  datePlantation: Date;
  dateRecolteEstimee: Date;
  dateRecolteReelle?: Date;
  quantiteEstimee: number;
  quantiteReelle?: number;
  status: 'preparation' | 'active' | 'completed' | 'archived';
  notes?: string;
  photoUrl?: string;
}

export interface Recolte {
  id: string;
  cycleId?: string;
  produit: string;
  quantite: number;
  unite: string;
  qualite: 'standard' | 'premium' | 'bio';
  dateRecolte: string;
  statut: 'declaree' | 'validee' | 'vendue';
  prixUnitaire: number;
  parcelle?: string;
  notes?: string;
  photoUrl?: string;
  stockDisponible: number;
  stockVendu: number;
  // PROD-03 — « effectivement livré » (distinct de vendu : livré ⊆ vendu).
  stockLivre?: number;
  /** BUG-008 — la saisie a survécu à une coupure : elle vit dans la file
   *  hors-ligne et partira au retour du réseau. Le serveur n'a RIEN reçu
   *  encore — l'écran peut le dire au lieu de mentir. */
  horsLigne?: boolean;
  createdAt?: string;
  // Variantes héritées de l'API (snake_case / anciens noms) encore lues par
  // certains écrans — optionnelles, à résorber écran par écran.
  status?: string;
  quantiteReelle?: number;
  publishedAt?: string;
  publicationId?: string;
  culture?: string;
  prix_unitaire?: number;
  quantiteDisponible?: number;
  quantite_disponible?: number;
  description?: string;
  localisation?: string;
  village?: string;
  photo_url?: string;
  photos?: string[];
  stock_disponible?: number | string;
  stock_vendu?: number | string;
}

export interface Publication {
  id: string;
  cycleId?: string;
  recolteId?: string;
  produit: string;
  culture: string;
  quantiteDisponible: number;
  quantiteInitiale: number;
  unite: string;
  prixUnitaire: number;
  qualite: 'standard' | 'premium' | 'bio';
  localisation?: string;
  active: boolean;
  statut: 'disponible' | 'epuise' | 'suspendu' | 'archive';
  datePublication: string;
  dateExpiration?: string;
  dateRecolte?: string;
  description?: string;
  photoUrl?: string;
  conditionsVente?: string;
  /** BUG-008 — en file hors-ligne : visible, mais pas encore au serveur. */
  horsLigne?: boolean;
}

export interface CommandeProducteur {
  id: string;
  acheteurId: string;
  acheteurNom: string;
  produit: string;
  quantite: number;
  prixUnitaire: number;
  total: number;
  statut: 'en_attente' | 'confirmee' | 'en_cours' | 'livree' | 'annulee';
  // Statut de PAIEMENT réel du backend (commande.entity.ts:94 : colonne
  // statut_paiement, défaut 'non_paye' ; POST /commandes/:id/paiement pose
  // 'paye'). C'est LA source de vérité « argent encaissé » — le statut de
  // workflow (livree/confirmee…) ne dit RIEN de l'argent reçu (BUG-010).
  statutPaiement?: 'paye' | 'non_paye';
  dateCommande: string;
  recolteId?: string;
  recolte_id?: string;
  // Variantes héritées de l'API encore lues par certains écrans.
  status?: string;
  statut_paiement?: string;
  acheteur?: { nom?: string };
  montant?: number;
}

export interface AlerteProducteur {
  id: string;
  type: 'meteo' | 'prix' | 'stock' | 'commande' | 'recolte' | 'cycle';
  titre: string;
  message: string;
  urgence: 'info' | 'warning' | 'critical';
  date: string;
  lue: boolean;
}

interface ProducteurContextType {
  stats: ProducteurStats | null;
  loading: boolean;
  cycles: Cycle[];
  recoltes: Recolte[];
  commandes: CommandeProducteur[];
  alertes: AlerteProducteur[];
  publications: Publication[];

  getStats: () => Promise<ProducteurStats>;
  refreshStats: () => Promise<void>;
  refreshAllData: () => Promise<void>;

  // Cycles
  fetchCycles: () => Promise<void>;
  createCycle: (data: CreateCycleData) => Promise<void>;
  updateCycle: (id: string, data: UpdateCycleData) => Promise<void>;
  deleteCycle: (id: string) => Promise<void>;
  completeCycle: (id: string, data: CompleteCycleData) => Promise<void>;

  // Recoltes
  fetchRecoltes: () => Promise<void>;
  createRecolte: (data: CreateRecolteData) => Promise<any>;
  updateRecolte: (id: string, data: UpdateRecolteData) => Promise<void>;
  deleteRecolte: (id: string) => Promise<void>;

  // Publications
  fetchPublications: () => Promise<void>;
  createPublication: (data: CreatePublicationData) => Promise<void>;
  updatePublication: (id: string, data: UpdatePublicationData) => Promise<void>;
  deletePublication: (id: string) => Promise<void>;
  togglePublication: (id: string) => Promise<void>;
}

const ProducteurContext = createContext<ProducteurContextType | undefined>(undefined);

export function ProducteurProvider({ children }: { children: ReactNode }) {
  const [stats, setStats] = useState<ProducteurStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [recoltes, setRecoltes] = useState<Recolte[]>([]);
  const [commandes, setCommandes] = useState<CommandeProducteur[]>([]);
  const [alertes, setAlertes] = useState<AlerteProducteur[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);

  // ═══════════════════════════════════════════════════════════════════════════
  // CYCLES DE PRODUCTION
  // ═══════════════════════════════════════════════════════════════════════════

  const fetchCycles = async () => {
    try {
      const data = await apiRequest<any>(API_URL, '/cycles', { method: 'GET' });
      if (!data) return;
      const raw: any[] = data.cycles || data.data || (Array.isArray(data) ? data : []);
      const mappedCycles: Cycle[] = raw.map((c: any) => ({
        id: c.id,
        culture: c.culture,
        surface: Number(c.surface),
        parcelle: c.parcelle,
        datePlantation: new Date(c.datePlantation || c.date_plantation),
        dateRecolteEstimee: new Date(c.dateRecolteEstimee || c.date_recolte_estimee),
        dateRecolteReelle: (c.dateRecolteReelle || c.date_recolte_reelle) ? new Date(c.dateRecolteReelle || c.date_recolte_reelle) : undefined,
        quantiteEstimee: Number(c.quantiteEstimee || c.quantite_estimee),
        quantiteReelle: (c.quantiteReelle || c.quantite_reelle) ? Number(c.quantiteReelle || c.quantite_reelle) : undefined,
        status: c.status,
        notes: c.notes,
        photoUrl: c.photoUrl || c.photo_url,
      }));
      setCycles(mappedCycles);
    } catch (e: any) { if (e?.message !== NOT_AUTHENTICATED) console.warn('[ProducteurContext] fetchCycles failed:', e?.message); }
  };


  const createCycle = async (data: CreateCycleData) => {
    if (!data.culture?.trim()) throw new Error('Culture requise');
    if (!data.quantite_estimee || Number(data.quantite_estimee) <= 0) throw new Error('Quantité estimée invalide');
    let res: any;
    try {
      res = await apiRequest<any>(API_URL, '/cycles', {
        method: 'POST',
        body: JSON.stringify({
          culture: data.culture,
          surface: Number(data.surface),
          parcelle: data.parcelle || undefined,
          date_plantation: data.date_plantation,
          date_recolte_estimee: data.date_recolte_estimee,
          quantite_estimee: Number(data.quantite_estimee),
          notes: data.notes || undefined,
          photo_url: data.photo_url || undefined,
        }),
      });
    } catch (e: any) {
      if (e?.message === NOT_AUTHENTICATED) throw new Error('Tu dois te connecter pour créer une plantation');
      throw e;
    }
    // POST /cycles rend `{ cycle }` (ligne SQL brute, en snake_case) : lire
    // `res.id` / `cycle.datePlantation` donnait une plantation sans id et aux
    // dates invalides (« plantation fantôme »). Même lecture que la liste (l.202).
    const cycle = res?.cycle ?? res;
    const newCycle: Cycle = {
      id: cycle.id,
      culture: cycle.culture,
      surface: Number(cycle.surface),
      parcelle: cycle.parcelle,
      datePlantation: new Date(cycle.datePlantation || cycle.date_plantation),
      dateRecolteEstimee: new Date(cycle.dateRecolteEstimee || cycle.date_recolte_estimee),
      dateRecolteReelle: (cycle.dateRecolteReelle || cycle.date_recolte_reelle) ? new Date(cycle.dateRecolteReelle || cycle.date_recolte_reelle) : undefined,
      quantiteEstimee: Number(cycle.quantiteEstimee ?? cycle.quantite_estimee),
      quantiteReelle: (cycle.quantiteReelle ?? cycle.quantite_reelle) != null ? Number(cycle.quantiteReelle ?? cycle.quantite_reelle) : undefined,
      status: cycle.status,
      notes: cycle.notes,
      photoUrl: cycle.photoUrl || cycle.photo_url,
    };
    setCycles(prev => [newCycle, ...prev]);
    refreshStats().catch(() => {});
  };


  const updateCycle = async (id: string, data: UpdateCycleData) => {
    try {
      const { cycle } = await cyclesApi.updateCycle(id, data);
      setCycles(prev => prev.map(c => c.id === id ? {
        id: cycle.id,
        culture: cycle.culture,
        surface: cycle.surface,
        parcelle: cycle.parcelle,
        datePlantation: new Date(cycle.date_plantation),
        dateRecolteEstimee: new Date(cycle.date_recolte_estimee),
        dateRecolteReelle: cycle.date_recolte_reelle ? new Date(cycle.date_recolte_reelle) : undefined,
        quantiteEstimee: cycle.quantite_estimee,
        quantiteReelle: cycle.quantite_reelle,
        status: cycle.status,
        notes: cycle.notes,
        photoUrl: cycle.photo_url,
      } : c));
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] updateCycle failed:', error?.message);
      throw error;
    }
  };

  const deleteCycle = async (id: string) => {
    try {
      await cyclesApi.deleteCycle(id);
      setCycles(prev => prev.filter(c => c.id !== id));
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] deleteCycle failed:', error?.message);
      throw error;
    }
  };

  const completeCycle = async (id: string, data: CompleteCycleData) => {
    try {
      // Optimistic update — migration immédiate avant réponse backend
      setCycles(prev => prev.map(c => c.id === id ? {
        ...c,
        status: 'completed' as const,
        dateRecolteReelle: data.date_recolte_reelle ? new Date(data.date_recolte_reelle) : new Date(),
        quantiteReelle: data.quantite_reelle ? Number(data.quantite_reelle) : c.quantiteReelle,
      } : c));
      // Appel backend en arrière-plan
      cyclesApi.completeCycle(id, data).then(({ cycle }) => {
        setCycles(prev => prev.map(c => c.id === id ? {
          ...c,
          status: cycle.status,
          dateRecolteReelle: cycle.date_recolte_reelle ? new Date(cycle.date_recolte_reelle) : undefined,
          quantiteReelle: cycle.quantite_reelle ? Number(cycle.quantite_reelle) : undefined,
        } : c));
        refreshStats();
      }).catch((e: any) => {
        console.warn('[ProducteurContext] completeCycle backend failed, rollback:', e?.message);
        // Rollback si erreur
        setCycles(prev => prev.map(c => c.id === id ? { ...c, status: 'active' as const } : c));
      });
    } catch (error: any) {
      console.warn('[ProducteurContext] completeCycle failed:', error?.message);
      throw error;
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // RÉCOLTES
  // ═══════════════════════════════════════════════════════════════════════════

    const fetchRecoltes = async () => {
    try {
      const data = await apiRequest<any>(API_URL, '/recoltes?limit=100', { method: 'GET' });
      if (!data) return;
      const rows: any[] = Array.isArray(data) ? data : (data.recoltes || []);
      setRecoltes(rows.map((r: any) => ({
        id: r.id,
        cycleId: r.cycleId || r.cycle_id,
        produit: r.produit || '',
        quantite: Number(r.quantite) || 0,
        unite: r.unite || 'kg',
        qualite: r.qualite || 'standard',
        dateRecolte: r.dateRecolte || r.date_recolte,
        statut: r.statut || 'declaree',
        prixUnitaire: Number(r.prixUnitaire || r.prix_unitaire) || 0,
        photoUrl: r.photoUrl || r.photo_url || undefined,
        parcelle: r.parcelle,
        notes: r.notes,
        createdAt: r.createdAt || r.created_at,
        stockDisponible: Number(r.stockDisponible || r.stock_disponible) || Number(r.quantite) || 0,
        stockVendu: Number(r.stockVendu || r.stock_vendu) || 0,
        stockLivre: Number(r.stockLivre ?? r.stock_livre) || 0,
      })));
    } catch (e: any) { if (e?.message !== NOT_AUTHENTICATED) console.warn('[ProducteurContext] fetchRecoltes failed:', e?.message); }
  };

  // BUG-008 — même règle que la caisse (doitEnfiler, CaisseContext) : hors
  // ligne, 5xx, ou pas de statut HTTP (réseau, technique) → LA FILE ; un 4xx
  // de rejet métier (400 validation…) est remonté, le rejouer ne l'aiderait
  // pas. La saisie survit à la coupure dans TOUS les cas où la survie a un
  // sens.
  const doitEnfilerProducteur = (error: unknown): boolean => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    const status = (error as { status?: unknown } | null)?.status;
    if (typeof status === 'number') return status >= 500; // 5xx enfiler ; 4xx surface
    return true; // pas de statut HTTP → transitoire (réseau/technique)
  };

  const createRecolte = async (data: CreateRecolteData) => {
    if (!data.produit?.trim()) throw new Error('Produit requis');
    if (!data.quantite || Number(data.quantite) <= 0) throw new Error('Quantité invalide');
    // LE PAYLOAD EST UN SEUL OBJET : le même part en ligne, en file, et au
    // rejeu — la clé d'idempotence y vit (un rejeu = un enregistrement, même
    // si le premier envoi était en réalité arrivé). Comme la caisse.
    const payload = {
      produit: data.produit,
      quantite: Number(data.quantite),
      unite: data.unite || 'kg',
      qualite: data.qualite || 'standard',
      date_recolte: data.date_recolte || new Date().toISOString().split('T')[0],
      prix_unitaire: Number(data.prix_unitaire) || 0,
      statut: 'declaree',
      cycle_id: data.cycle_id || null,
      parcelle: data.parcelle || null,
      notes: data.notes || null,
      photo_url: (data as any).photo_url || null,
      idempotency_key: (crypto?.randomUUID?.() as string) || `rc-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    };
    // La récolte LOCALE : visible tout de suite, marquée hors-ligne — l'écran
    // peut dire « à synchroniser » au lieu de perdre la saisie ou de mentir.
    const recolteLocale = (id: string): Recolte => ({
      id,
      cycleId: data.cycle_id,
      produit: data.produit,
      quantite: Number(data.quantite),
      unite: data.unite || 'kg',
      qualite: data.qualite || 'standard',
      dateRecolte: payload.date_recolte,
      statut: 'declaree',
      prixUnitaire: Number(data.prix_unitaire) || 0,
      parcelle: data.parcelle,
      notes: data.notes,
      photoUrl: (data as any).photo_url,
      stockDisponible: Number(data.quantite),
      stockVendu: 0,
      createdAt: new Date().toISOString(),
      horsLigne: true,
    });
    // Hors-ligne déclaré : la file durable, la saisie GARDÉE (pas enregistrée).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const id = await enfilerRecolte(payload, appUser?.id);
      setRecoltes(prev => [...prev, recolteLocale(id)]);
      return { id, ...payload, hors_ligne: true };
    }
    let res: any;
    try {
      res = await apiRequest<any>(API_URL, '/recoltes', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch (e: any) {
      if (e?.message === NOT_AUTHENTICATED) throw new Error('Tu dois te connecter pour créer une récolte');
      // La coupure (5xx, réseau) ne tue plus la récolte : elle attend dans la
      // file et repartira avec LA MÊME clé — jamais de doublon au serveur.
      if (doitEnfilerProducteur(e)) {
        const id = await enfilerRecolte(payload, appUser?.id);
        setRecoltes(prev => [...prev, recolteLocale(id)]);
        return { id, ...payload, hors_ligne: true };
      }
      throw e;
    }
    const saved = res;
    if (saved?.id) {
      const nouvelleRecolte: Recolte = {
        id: saved.id,
        cycleId: saved.cycle_id || saved.cycleId || data.cycle_id,
        produit: saved.produit || data.produit,
        quantite: Number(saved.quantite || data.quantite || 0),
        unite: saved.unite || data.unite || 'kg',
        qualite: saved.qualite || data.qualite || 'standard',
        dateRecolte: saved.date_recolte || data.date_recolte || new Date().toISOString(),
        statut: saved.statut || 'declaree',
        prixUnitaire: Number(saved.prix_unitaire || data.prix_unitaire || 0),
        parcelle: saved.parcelle || data.parcelle,
        notes: saved.notes || data.notes,
        photoUrl: saved.photo_url || (data as any).photo_url,
        stockDisponible: Number(saved.stock_disponible || saved.quantite || data.quantite || 0),
        stockVendu: 0,
        createdAt: saved.created_at || new Date().toISOString(),
      };
      setRecoltes(prev => [...prev, nouvelleRecolte]);
    } else {
      await fetchRecoltes();
    }
    await refreshStats();
    return saved;
  };


  const updateRecolte = async (id: string, data: UpdateRecolteData) => {
    try {
      const { recolte } = await recoltesApi.updateRecolte(id, data);
      setRecoltes(prev => prev.map(r => r.id === id ? {
        ...r,
        id: recolte.id,
        cycleId: recolte.cycle_id,
        produit: recolte.produit,
        quantite: recolte.quantite,
        unite: recolte.unite,
        qualite: recolte.qualite,
        dateRecolte: recolte.date_recolte,
        statut: recolte.statut,
        prixUnitaire: recolte.prix_unitaire,
        parcelle: recolte.parcelle,
        notes: recolte.notes,
        stockDisponible: Number(recolte.stock_disponible ?? recolte.stockDisponible ?? recolte.quantite) || r.stockDisponible,
        stockVendu: Number(recolte.stock_vendu ?? recolte.stockVendu) || r.stockVendu,
      } : r));
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] updateRecolte failed:', error?.message);
      throw error;
    }
  };

  const deleteRecolte = async (id: string) => {
    try {
      await recoltesApi.deleteRecolte(id);
      setRecoltes(prev => prev.filter(r => r.id !== id));
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] deleteRecolte failed:', error?.message);
      throw error;
    }
  };

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLICATIONS
  // ═══════════════════════════════════════════════════════════════════════════

  const fetchPublications = async () => {
    if (DEV_MODE) {
      devLog('ProducteurContext', 'Mode dev - skip fetchPublications');
      return;
    }
    try {
      const { publications: apiPublications } = await publicationsApi.fetchPublications();
      const mappedPublications: Publication[] = apiPublications.map(p => ({
        id: p.id,
        cycleId: p.cycle_id,
        recolteId: p.recolte_id,
        produit: p.produit,
        culture: p.culture,
        quantiteDisponible: p.quantite_disponible,
        quantiteInitiale: p.quantite_initiale,
        unite: p.unite,
        prixUnitaire: p.prix_unitaire,
        qualite: p.qualite,
        localisation: p.localisation,
        active: p.active,
        statut: p.statut,
        datePublication: p.date_publication,
        dateExpiration: p.date_expiration,
        dateRecolte: p.date_recolte,
        description: p.description,
        photoUrl: p.photo_url,
        conditionsVente: p.conditions_vente,
      }));
      setPublications(mappedPublications);
    } catch (error: any) {
      if (error?.message !== NOT_AUTHENTICATED) {
        console.warn('[ProducteurContext] fetchPublications failed:', error?.message);
      }
    }
  };

  const createPublication = async (data: CreatePublicationData) => {
    if (!data.produit?.trim()) throw new Error('Produit requis');
    if (!data.prix_unitaire || Number(data.prix_unitaire) <= 0) throw new Error('Prix unitaire invalide');
    // BUG-008 — la publication aussi survit à la coupure (même file, même
    // discipline). La normalisation (`quantite_initiale`, `unite`) reste dans
    // la couche API : au rejeu, elle repasse par le même chemin qu'en ligne.
    const publicationLocale = (id: string): Publication => ({
      id,
      cycleId: data.cycle_id,
      recolteId: data.recolte_id,
      produit: data.produit,
      culture: data.culture,
      quantiteDisponible: Number(data.quantite_disponible),
      quantiteInitiale: data.quantite_initiale ?? Number(data.quantite_disponible),
      unite: data.unite || 'kg',
      prixUnitaire: Number(data.prix_unitaire),
      qualite: data.qualite || 'standard',
      localisation: data.localisation,
      active: true,
      statut: 'disponible',
      datePublication: new Date().toISOString(),
      dateRecolte: data.date_recolte,
      description: data.description,
      photoUrl: data.photo_url,
      conditionsVente: data.conditions_vente,
      horsLigne: true,
    });
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const id = await enfilerPublication(data, appUser?.id);
      setPublications(prev => [publicationLocale(id), ...prev]);
      return;
    }
    try {
      const { publication } = await publicationsApi.createPublication(data);
      const newPublication: Publication = {
        id: publication.id,
        cycleId: publication.cycle_id,
        recolteId: publication.recolte_id,
        produit: publication.produit,
        culture: publication.culture,
        quantiteDisponible: publication.quantite_disponible,
        quantiteInitiale: publication.quantite_initiale,
        unite: publication.unite,
        prixUnitaire: publication.prix_unitaire,
        qualite: publication.qualite,
        localisation: publication.localisation,
        active: publication.active,
        statut: publication.statut,
        datePublication: publication.date_publication,
        dateExpiration: publication.date_expiration,
        dateRecolte: publication.date_recolte,
        description: publication.description,
        photoUrl: publication.photo_url,
        conditionsVente: publication.conditions_vente,
      };
      setPublications(prev => [newPublication, ...prev]);
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] createPublication failed:', error?.message);
      if (doitEnfilerProducteur(error)) {
        const id = await enfilerPublication(data, appUser?.id);
        setPublications(prev => [publicationLocale(id), ...prev]);
        return;
      }
      throw error;
    }
  };

  const updatePublication = async (id: string, data: UpdatePublicationData) => {
    try {
      const { publication } = await publicationsApi.updatePublication(id, data);
      setPublications(prev => prev.map(p => p.id === id ? {
        id: publication.id,
        cycleId: publication.cycle_id,
        recolteId: publication.recolte_id,
        produit: publication.produit,
        culture: publication.culture,
        quantiteDisponible: publication.quantite_disponible,
        quantiteInitiale: publication.quantite_initiale,
        unite: publication.unite,
        prixUnitaire: publication.prix_unitaire,
        qualite: publication.qualite,
        localisation: publication.localisation,
        active: publication.active,
        statut: publication.statut,
        datePublication: publication.date_publication,
        dateExpiration: publication.date_expiration,
        dateRecolte: publication.date_recolte,
        description: publication.description,
        photoUrl: publication.photo_url,
        conditionsVente: publication.conditions_vente,
      } : p));
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] updatePublication failed:', error?.message);
      throw error;
    }
  };

  const deletePublication = async (id: string) => {
    try {
      await publicationsApi.deletePublication(id);
      setPublications(prev => prev.filter(p => p.id !== id));
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] deletePublication failed:', error?.message);
      throw error;
    }
  };

  const togglePublication = async (id: string) => {
    try {
      const { publication } = await publicationsApi.togglePublication(id);
      setPublications(prev => prev.map(p => p.id === id ? {
        ...p,
        active: publication.active,
        statut: publication.statut,
      } : p));
      await refreshStats();
    } catch (error: any) {
      console.warn('[ProducteurContext] togglePublication failed:', error?.message);
      throw error;
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // STATS
  // ═══════════════════════════════════════════════════════════════════════════

  const getStats = async (): Promise<ProducteurStats> => {
    const n = (v: unknown) => Number(v) || 0;
    const todayStr = new Date().toISOString().slice(0, 10);
    const dateOf = (v: unknown) => String(v ?? '').slice(0, 10);
    try {
      setLoading(true);
      // Source AUTORITATIVE : endpoint stats producteur (calcul en base). Évite
      // le calcul client faux (kg = compte de récoltes ; revenus = récoltes
      // 'vendue' jamais atteint).
      const data = await apiRequest<any>(API_URL, '/producteur/stats', { method: 'GET' });
      if (data) {
        const newStats: ProducteurStats = {
          recoltesTotales: n(data.recoltesCount),
          recoltesVendues: recoltes.filter(r => r.statut === 'vendue').length,
          revenusTotal: n(data.revenusTotal),
          commandesEnCours: n(data.commandesEnCours),
          cyclesActifs: cycles.filter(c => c.status === 'active').length,
          publicationsActives: n(data.publicationsActives),
          recoltesKgTotal: n(data.recoltesKgTotal),
          recoltesKgJour: n(data.recoltesKgJour),
          stockDisponibleKg: n(data.stockDisponibleKg),
          stockVenduKg: n(data.stockVenduKg),
          stockLivreKg: n(data.stockLivreKg),
          commandesKg: n(data.commandesKg),
          livreesKg: n(data.livreesKg),
          revenusJour: n(data.revenusJour),
        };
        setStats(newStats);
        return newStats;
      }
      throw new Error('stats indisponibles');
    } catch {
      // Repli hors-ligne : calcul client CORRIGÉ à partir des données chargées.
      // kg = SOMME des quantités (jamais un compte) ; revenus = somme des
      // commandes du vendeur RÉELLEMENT PAYÉES (statut_paiement = 'paye', la
      // valeur posée par POST /commandes/:id/paiement) — BUG-010/C-10 : une
      // commande en_attente/confirmee/livree NON payée n'est PAS un revenu,
      // elle vit dans « en attente » (Revenus.tsx), pas dans le total encaissé.
      const payee = (c: CommandeProducteur) =>
        ((c.statutPaiement ?? c.statut_paiement) === 'paye');
      const revenusTotal = commandes
        .filter(payee)
        .reduce((s, c) => s + (Number(c.total) || 0), 0);
      const revenusJour = commandes
        .filter(c => payee(c) && dateOf(c.dateCommande) === todayStr)
        .reduce((s, c) => s + (Number(c.total) || 0), 0);
      const fallback: ProducteurStats = {
        recoltesTotales: recoltes.length,
        recoltesVendues: recoltes.filter(r => r.statut === 'vendue').length,
        revenusTotal,
        commandesEnCours: commandes.filter(c =>
          ['en_attente', 'confirmee', 'en_livraison'].includes(c.statut as string),
        ).length,
        cyclesActifs: cycles.filter(c => c.status === 'active').length,
        publicationsActives: publications.filter(p => p.statut === 'disponible' && p.active === true).length,
        recoltesKgTotal: recoltes.reduce((s, r) => s + (Number(r.quantite) || 0), 0),
        recoltesKgJour: recoltes.reduce(
          (s, r) => (dateOf((r as any).dateRecolte ?? (r as any).date_recolte) === todayStr
            ? s + (Number(r.quantite) || 0) : s),
          0,
        ),
        stockDisponibleKg: recoltes.reduce((s, r) => s + (Number((r as any).stockDisponible) || 0), 0),
        stockVenduKg: recoltes.reduce((s, r) => s + (Number((r as any).stockVendu) || 0), 0),
        stockLivreKg: recoltes.reduce((s, r) => s + (Number((r as any).stockLivre) || 0), 0),
        commandesKg: 0,
        livreesKg: 0,
        revenusJour,
      };
      setStats(fallback);
      return fallback;
    } finally {
      setLoading(false);
    }
  };


  const refreshStats = async () => {
    await getStats();
  };

  const fetchCommandesProducteurData = async () => {
    try {
      const data = await apiRequest<any>(API_URL, '/commandes?role=producteur', { method: 'GET' });
      if (data) {
        // GET /commandes rend `{ commandes, meta }` : lire `data.data` laissait
        // la liste du producteur toujours vide.
        const items = data.commandes || data.data || (Array.isArray(data) ? data : []);
        setCommandes(items.map((c: any) => ({
          id: c.id,
          acheteurId: c.acheteur_id || c.acheteurId || '',
          acheteurNom: c.acheteur_nom || c.acheteurNom || 'Acheteur',
          produit: c.produit || c.product || '',
          quantite: Number(c.quantite || c.quantity || 0),
          prixUnitaire: Number(c.prix_unitaire || c.prixUnitaire || 0),
          total: Number(c.total || c.montant || 0),
          statut: (c.statut || c.status || 'en_attente') as CommandeProducteur['statut'],
          // Statut de paiement RÉEL du backend ('paye' | 'non_paye') — sans lui,
          // le repli hors-ligne de getStats ne peut pas distinguer revenu
          // encaissé et commande en attente (BUG-010).
          statutPaiement: (c.statut_paiement || c.statutPaiement || 'non_paye') as CommandeProducteur['statutPaiement'],
          statut_paiement: c.statut_paiement || c.statutPaiement,
          dateCommande: c.created_at || c.dateCommande || new Date().toISOString(),
          recolteId: c.recolte_id || c.recolteId || undefined,
          recolte_id: c.recolte_id || undefined,
        })));
      }
    } catch (e: any) {
      console.warn('[ProducteurContext] fetchCommandesProducteurData failed:', e?.message);
    }
  };

  const refreshAllData = async () => {
    await Promise.allSettled([
      fetchCycles(),
      fetchRecoltes(),
      fetchPublications(),
    ]);
    await fetchCommandesProducteurData();
    await getStats();
  };

  // Chargement initial + re-fetch quand user change
  const { user: appUser } = useApp();
  useEffect(() => {
    if (!appUser?.id) return;
    const rolesProducteur = ['producteur', 'cooperateur'];
    if (!rolesProducteur.includes(appUser.role as string)) return;
    refreshAllData();
  }, [appUser?.id, appUser?.role]);

  // ── BUG-008 — LE REJEU : ce qui a survécu à la coupure PART au retour du réseau.
  //
  // Même discipline que la caisse (CaisseContext) : au montage (rattrape la
  // file laissée par une session précédente), sur `online`, quand la page
  // redevient VISIBLE (la WebView n'émet pas toujours `online`), et à CHAQUE
  // mise en file (la première entrée arme la relance). Le rejeu est le MÊME
  // code que l'argent : ordre préservé, clés d'idempotence, 4xx lettre morte,
  // transitoire compté. Une op qui part déclenche le rafraîchissement — la
  // copie locale marquée `horsLigne` laisse la place au serveur, qui fait foi.
  useEffect(() => {
    if (!appUser?.id) return;
    const rolesProducteur = ['producteur', 'cooperateur'];
    if (!rolesProducteur.includes(appUser.role as string)) return;

    const posterProducteur = async (
      endpoint: '/recoltes' | '/publications',
      payload: unknown,
      _method: 'POST' | 'PATCH',
    ): Promise<void> => {
      if (endpoint === '/recoltes') {
        await apiRequest(API_URL, '/recoltes', { method: 'POST', body: JSON.stringify(payload) });
        return;
      }
      await publicationsApi.createPublication(payload as CreatePublicationData);
    };

    let arrete = false;
    let minuterie: ReturnType<typeof setTimeout> | null = null;
    const DELAIS_MS = [5000, 15000, 60000];
    let essai = 0;

    const sync = async () => {
      if (arrete) return;
      if (minuterie) { clearTimeout(minuterie); minuterie = null; }
      try {
        const bilan = await synchroniserProducteur(posterProducteur, appUser.id);
        if (bilan.ok > 0) {
          // Le serveur a reçu : les listes reprennent la vérité du serveur —
          // les copies locales horsLigne s'effacent avec le rafraîchissement.
          if (DEV_MODE) console.log(`[ProducteurContext] hors-ligne : ${bilan.ok} écriture(s) producteur synchronisée(s)`);
          await Promise.allSettled([fetchRecoltes(), fetchPublications(), refreshStats()]);
        }
        // Il reste de la file : on retente, relance espacée — sans rien
        // demander à personne, comme la caisse.
        if (bilan.reste > 0 && essai < DELAIS_MS.length) {
          minuterie = setTimeout(() => { essai++; void sync(); }, DELAIS_MS[essai] ?? 60000);
        } else if (bilan.reste === 0) {
          essai = 0;
        }
      } catch {
        // Un échec complet de la sync ne doit pas abandonner la file :
        // la relance espacée retentera (même leçon que CaisseContext).
        if (!arrete && essai < DELAIS_MS.length) {
          minuterie = setTimeout(() => { essai++; void sync(); }, DELAIS_MS[essai] ?? 60000);
        }
      }
    };

    const desabonner = surMiseEnFileProducteur(() => { essai = 0; void sync(); });
    const surVisible = () => { if (document.visibilityState === 'visible') void sync(); };
    void sync(); // rattrape une file laissée par une session hors-ligne précédente — la SIENNE uniquement
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', surVisible);
    return () => {
      arrete = true;
      if (minuterie) clearTimeout(minuterie);
      desabonner();
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', surVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appUser?.id, appUser?.role]);

  const value: ProducteurContextType = {
    stats,
    loading,
    cycles,
    recoltes,
    commandes,
    alertes,
    publications,
    getStats,
    refreshStats,
    refreshAllData,
    
    // Cycles
    fetchCycles,
    createCycle,
    updateCycle,
    deleteCycle,
    completeCycle,
    
    // Récoltes
    fetchRecoltes,
    createRecolte,
    updateRecolte,
    deleteRecolte,
    
    // Publications
    fetchPublications,
    createPublication,
    updatePublication,
    deletePublication,
    togglePublication,
  };

  return <ProducteurContext.Provider value={value}>{children}</ProducteurContext.Provider>;
}

export function useProducteur() {
  const context = useContext(ProducteurContext);
  if (!context) {
    throw new Error('useProducteur must be used within ProducteurProvider');
  }
  return context;
}
