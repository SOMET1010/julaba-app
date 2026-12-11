/**
 * LE MICRO DE LA CAISSE — VOIX-01, lot B (voie 2, arbitrage du 20/09/2026).
 *
 * CE QU'ON FERME. La voix savait COMMENCER une vente et la remplir, jamais la
 * terminer : elle vivait dans `VenteVocaleModal`, un écran séparé qui, une
 * fois la ligne au panier, renvoyait vers la caisse — où il n'y avait plus
 * aucun micro. « On peut commencer avec la voix et, à l'étape suivante, ne
 * plus avoir de fonctionnalité vocale » (Patrick, terrain du 20/09/2026).
 *
 * LA VOIE RETENUE (2, et non l'extraction d'un hook partagé) : le moteur
 * vocal CONVERGE vers la caisse au lieu d'être abstrait pour continuer à
 * alimenter deux surfaces. Ce composant a donc UN SEUL appelant — `POSCaisse`
 * — et c'est volontaire. Le jour où il en aurait deux, la dette VOIX-01
 * serait en train de se reformer ailleurs.
 *
 * POURQUOI UN FICHIER, ET PAS DU CODE DANS POSCaisse. La caisse fait déjà mille
 * lignes d'argent : panier, coupures, monnaie, encaissement. Le moteur vocal y
 * tiendrait, mais plus personne ne verrait la frontière entre ce qui parle et
 * ce qui écrit de l'argent. Ici, la frontière est un fichier : ce composant
 * REMPLIT le panier (`addToCart`), il n'encaisse jamais.
 *
 * UN MICRO QUI MARCHE, PAS UN MICRO AFFICHÉ. `POSCaisse` portait ce
 * commentaire : « PAS DE MICROPHONE ICI, ET C'EST VOLONTAIRE » — il y en avait
 * eu un, décoratif ; la marchande parlait, rien n'arrivait. Le remède n'était
 * pas « aucun micro », c'était « un seul, et il marche ». Ce composant monte
 * le moteur ET le bouton ensemble : l'un ne peut pas exister sans l'autre.
 *
 * L'ENCAISSEMENT PASSE PAR ICI, MAIS NE S'Y FAIT PAS (VOIX-01, lot C). Le
 * moteur reconnaît aussi « encaisse », « combien elle doit », « oui valide »
 * et « non ». Ce composant les TRANSMET à la caisse (`onIntentionEncaissement`)
 * et s'arrête là : il ne connaît ni le total, ni le montant reçu, ni la
 * primitive de paiement. La machine qui relit le compte et la seule fonction
 * qui écrit de l'argent vivent dans POSCaisse — la frontière de ce fichier
 * reste : remplir le panier, jamais encaisser.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, AudioLines, CheckCircle, Hand, Loader, Mic, Volume2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { useLangPref } from '../../hooks/useLangPref';
import { useAudioUnlockFallback } from '../../hooks/useAudioUnlockFallback';
import { useVoiceCore, type VoiceProcessResponse } from '../../hooks/useVoiceCore';
import { useMarcheVoix } from './useMarcheVoix';
import { useApp } from '../../contexts/AppContext';
import { useCaisse } from '../../contexts/CaisseContext';
import { useRaccourcis } from '../../contexts/RaccourcisContext';
import { useObjectif } from '../../contexts/ObjectifContext';
import { useStock, type StockItem } from '../../contexts/StockContext';
import { extraire } from '../../voice-offline/extraction';
import { intentLocal, intentLocalCaisse } from '../../voice-offline/localIntent';
import { finDEcoute, afficheEcoute, libelleVenteComprise, elleParle, plancherDeBruit, seuilDeParole,
         NIVEAU_PAROLE, ECOUTE_PLANCHER_MS, ECOUTE_MAX_MS } from '../../services/ecouteCaisse';
import { gesteDuMicro, sortieVisible, type EtatVoix } from '../../services/gesteDuMicro';
import { INTENTIONS_ENCAISSEMENT, estIntentionEncaissement, type IntentionEncaissement } from '../../voice-offline/grammaireEncaissement';
import { apparierProduit, noterRefusCreation } from '../../services/venteVocale';
import { vendreVocalUnifie } from '../../services/vendreVocalUnifie';
import { interpreterReponse } from '../../services/grammaireCorrection';
import { confirmer, corrigerPrix, corrigerQuantite, ligneAReproposer, serialiser } from '../../services/ligneProvisoire';
import { produitPourVente } from '../../services/preselectionVente';
import { lireVenteAuCatalogue, nomProduitLibre, venteSansProduit } from '../../services/venteAuCatalogue';
import { useSpeakMessage } from '../../i18n/voice/speakMessage';
import { t } from '../../i18n/voice/runtime';
import type { LigneProvisoire } from '../../services/ligneProvisoire';
import { resumeQuantite } from '../../services/dialoguesTata';
import { info as traceVoix, ecoute as traceEcoute } from '../../utils/voiceTrace';
import { guidageVocal } from '../../utils/accessMode';
import { vibrerSucces, vibrerTic } from '../../utils/haptique';
import { SaisieGuidee } from './SaisieGuidee';
import { ConfirmationLigne } from './ConfirmationLigne';
import { AnneauxEcoute, Equaliseur } from './EcouteTantie';
import tataAccueil from '../../../assets/redesign/tata-accueil.webp';

// PLUS AUCUNE COULEUR EN DUR ICI (VOIX-01, lot F). Le lot B avait recopié
// l'orange et le vert de la planche dans ce fichier : deux sources de vérité
// pour une même valeur. La charte de la caisse vit dans styles/commerce.css
// (`--caisse-*`) — garde-fou : caisseCharte.test.mts.
//
// Les icônes lucide prennent une TAILLE en nombre (attribut SVG), pas une
// variable CSS : la planche dit 24 px, on le recopie ici, une fois.
const ICONE = 24;
// LE MICRO DOMINE LE PREMIER ÉCRAN (retour de Patrick, passe F2) : « dans la
// cible, la question et le micro orange dominent immédiatement ; dans le
// rendu, le micro ressemble encore à un contrôle parmi d'autres. Ce n'est
// pas cosmétique : c'est l'action principale. » Puis UI-03 : « conserver le
// micro comme action dominante, mais supprimer l'espace inutile autour » —
// 124 px de bouton dans un halo de 140, icône de 52 : toujours la plus grande
// chose de l'écran, sans que la zone voix dépasse 270 px. Des nombres
// (attributs SVG et animation motion), pas des variables CSS — c'est la seule
// raison de les écrire ici.
const MICRO = 124;
const MICRO_HALO = 140;
const MICRO_ICONE = 52;

export interface ProduitPreselectionne {
  nom: string;
  prix: number;
  unite?: string;
  image?: string;
}

interface Props {
  /** Produit déjà choisi ailleurs (fiche produit de « Mon stock ») : on ne lui
   * fait pas redire un nom qu'elle vient de toucher. Arrive par l'état de
   * route, jamais par une variable globale — voir POSCaisse. */
  produitPreselectionne?: ProduitPreselectionne | null;
  /** Une phrase d'encaissement a été reconnue : la caisse en fait ce qu'elle
   * veut (relire, annoncer, annuler, ou appeler SA primitive de paiement).
   * Obligatoire, et c'est voulu : sans destinataire, ces phrases seraient
   * reconnues puis avalées en silence — « elle parle, rien n'arrive ». */
  onIntentionEncaissement: (intention: IntentionEncaissement) => void;
}

/**
 * UNE VENTE COMPRISE DONT LE PRIX MANQUE (21/09/2026, terrain).
 *
 * Le produit dicté n'est pas au catalogue — et celui d'une nouvelle marchande
 * est VIDE — ou il y est sans prix de vente. Ce composant ne sait pas demander
 * un prix ; la caisse, elle, a déjà le chemin qui le fait (chercher la
 * référence, « Quel est ton prix ? », puis adopter l'article au catalogue ET
 * au panier). Elle s'abonne donc à cette demande, et l'ouvre PRÉ-REMPLIE.
 *
 * POURQUOI UN CONTEXTE ET PAS UNE PROP. Le micro est rendu SANS AUCUNE
 * CONDITION, sur une ligne que le garde-fou `caisseMicroPermanent.test.mts`
 * lit au caractère près — c'est ce qui garantit qu'il ne disparaît à aucun
 * moment de la vente. On ne touche donc pas à cette ligne : l'abonnement
 * passe par le fournisseur ci-dessous, que la caisse monte au-dessus du micro,
 * comme elle monte déjà les providers Raccourcis et Objectif.
 *
 * Sans fournisseur, rien ne change : Tata explique qu'elle n'a pas le prix
 * (comportement d'avant), et aucune ligne n'entre au panier.
 */
export type DemandePrixVocal = (demande: {
  nom: string; quantite: number; unite: string | null;
  /** Pourquoi l'écran s'ouvre : prix introuvable, unité qui ne concorde pas,
   *  ou montant dicté dont on ne sait pas s'il vaut pour un ou pour tous. */
  raison?: 'prix_manquant' | 'unite_incompatible' | 'ambiguite_prix';
  /** Son montant, pour le cas `ambiguite_prix` : on le lui relit. */
  montant?: number;
}) => void;

const CtxDemandePrix = createContext<DemandePrixVocal | null>(null);

export function FournisseurDemandePrix({ demander, children }: { demander: DemandePrixVocal; children: React.ReactNode }) {
  return <CtxDemandePrix.Provider value={demander}>{children}</CtxDemandePrix.Provider>;
}

export function MicroVenteCaisse({ produitPreselectionne = null, onIntentionEncaissement }: Props) {
  const demanderPrixAuParent = useContext(CtxDemandePrix);
  const { lang: selectedLang } = useLangPref();
  const navigate = useNavigate();
  const { user, currentSession, getTodayStats, speak, openDay } = useApp();
  // Les phrases de Tata sont des CLÉS du catalogue i18n (lot langues) : ce
  // composant ne connaît plus le français. `speakMessage` résout la clé dans
  // la langue active et la remet au rendu vocal (contrat-audio.ts), dont le
  // défaut est ce même `speak`.
  const speakMessage = useSpeakMessage();
  // `cart` en LECTURE SEULE (lot F) : sert au seul rappel « Dis "encaisser"
  // quand elle paie », affiché quand il y a quelque chose à encaisser. Ce
  // composant continue de REMPLIR le panier ; il ne le lit que pour le dire.
  const {
    enregistrerDepense, refreshTransactions, stats: caisseStats,
    products, addProduct, addToCart, cart,
  } = useCaisse();

  // Dernière phrase prononcée par Tata. Sert au bouton « réécouter » : si la
  // marchande n'a pas saisi ce qui a été compris, elle doit pouvoir le
  // réentendre — sinon son seul recours est de refaire la vente.
  const dernierePhraseRef = useRef<string>('');
  /**
   * LA DICTÉE QUE LE MOTEUR A DÉJÀ TRAITÉE AVEC LA PORTE DE LA CAISSE.
   *
   * Le moteur ne conclut plus à l'échec quand `lireLocal` comprend (voir
   * `useVoiceCore({ lireLocal })` plus bas). Mais l'effet de relecture de cet
   * écran, lui, tourne aussi sur `transcript` : sans ce marqueur, la même
   * phrase serait ajoutée DEUX fois au panier. Le marqueur est posé
   * SYNCHRONEMENT par `lireLocal`, avant tout rendu, donc l'effet le voit
   * toujours à temps.
   */
  const venteLueParLeMoteur = useRef('');
  const direEtRetenir = useCallback((texte: string) => {
    dernierePhraseRef.current = texte;
    traceVoix('VENTE_CONSIGNE', { etape: 'lecture', texte });
    speak(texte);
  }, [speak]);
  const direEtRetenirMessage = useCallback((id: string, vars?: Record<string, string | number>) => {
    dernierePhraseRef.current = speakMessage(id, vars).texte;
    traceVoix('VENTE_CONSIGNE', { etape: id, variables: vars || {} });
  }, [speakMessage]);

  const objectifCtx = useObjectif();
  const objectif = objectifCtx?.objectif ?? 0;
  const progression = objectifCtx?.progression ?? 0;
  const stockCtx = useStock();
  const topStocks = (stockCtx.stocks || []).slice(0, 3)
    .map((s: StockItem) => `${s.produit}:${s.quantite}${s.unite}`).join(', ');
  const dernierProduit = (stockCtx.stocks || []).slice()
    .sort((a: StockItem, b: StockItem) => ((b.updatedAt && Date.parse(b.updatedAt)) || 0) - ((a.updatedAt && Date.parse(a.updatedAt)) || 0))[0]?.produit || '';
  const raccourcisCtx = useRaccourcis();
  const matchRaccourci = raccourcisCtx?.matchRaccourci ?? null;
  const stats = getTodayStats();

  // « J'ajoute ce produit à ta boutique ? » : après une vente d'un produit
  // inconnu, Tata propose de le créer. Refus mémorisé PAR produit.
  const [propositionProduit, setPropositionProduit] = useState<{ nom: string; prix: number } | null>(null);
  const [creationEnCours, setCreationEnCours] = useState(false);
  // Repli tactile — ABSORBÉ dans cette surface (arbitrage n°3 du 20/09/2026) :
  // il ne renvoie plus vers un écran séparé, il s'ouvre ici même.
  const [saisieOuverte, setSaisieOuverte] = useState(false);
  // Une dictée comprise devient d'abord une ligne provisoire, jamais une
  // mutation directe du panier.
  const [ligneVocale, setLigneVocale] = useState<LigneProvisoire | null>(null);

  // ── REPRISE D'UNE LIGNE VOCALE (docs/SPEC_VENTE_VOCALE.md §3) ────────────
  //
  // « Une ligne provisoire CONFIRMÉE mais pas encore ajoutée (interruption,
  // fermeture) est PERSISTÉE localement et reproposée à la réouverture. Une
  // ligne NON confirmée est jetée sans bruit. »
  //
  // La machine PURE existait, testée et figée (ligneProvisoire.ts,
  // `test:provisoire`), mais n'avait AUCUN appelant en production — l'audit
  // AJOUT-PRODUIT-VOCAL du 19/10 classait ce branchement P1 (« non branchée »).
  // Le créneau réel : entre le « oui » de la marchande et l'écriture au
  // panier, l'app peut mourir (WebView tuée, batterie, appel entrant) — la
  // ligne confirmée disparaissait sans un mot.
  //
  // La clé suit la convention cartStorage R2 : elle ne dépend que de
  // l'utilisatrice — deux comptes sur l'appareil ne se partagent pas une
  // vente en attente.
  const cleLigneVocale = `julaba_ligne_vocale_${user?.id || 'anonyme'}`;
  const sauverLigneConfirmee = (l: LigneProvisoire) => {
    try {
      // Garde du module pur : `confirmer` refuse une ligne dont le prix n'est
      // pas résolu — rien ne se persiste alors, et le panier ne la recevra
      // pas non plus (même règle, même silence).
      const c = confirmer(l);
      if (c) window.localStorage.setItem(cleLigneVocale, serialiser(c));
    } catch { /* jamais bloquant — le panier reste la seule source de vérité */ }
  };
  const oublierLigneVocale = () => {
    try { window.localStorage.removeItem(cleLigneVocale); } catch { /* ignore */ }
  };

  // La ligne confirmée va au PANIER, jamais encaissée ici.
  //
  // IMPORTANT — un SEUL appel mutateur de panier par ajout. addToCart et
  // updateCartItemPrice recalculent tous deux depuis le `cart` figé de la
  // closure du render : les enchaîner dans le même handler fait écraser
  // l'ajout par le second (panier vidé). On fixe donc le prix DICTÉ
  // directement dans le produit passé à addToCart (le négoce prime → on
  // neutralise la promo catalogue), sans second appel.
  const ajouterLigneAuPanier = (l: LigneProvisoire) => {
    traceVoix('VENTE_ETAPE', {
      etape: 'ajout_panier',
      produit: l.nomAffiche,
      quantite: l.quantite,
      unite: l.unite,
      prixUnitaire: l.prixUnitaire,
      total: l.total,
    });
    // REPRISE (§3) — la version CONFIRMÉE est persistée AVANT l'écriture au
    // panier : si l'appareil meurt dans ce créneau, la ligne est reproposée
    // à la réouverture au lieu de disparaître entre le « oui » et le panier.
    sauverLigneConfirmee(l);
    const prixU = l.prixUnitaire ?? 0;
    // Total EXACT résolu par la ligne provisoire — en FCFA, 500/3 ne retombe
    // pas juste : `prixU` n'est qu'un unitaire arrondi, c'est `l.total` qui
    // doit faire foi pour le panier (CartItem.totalExact).
    const totalExact = l.total ?? undefined;
    const prod = l.produitId ? products.find(p => p.id === l.produitId) : null;
    if (prod) {
      // Produit APPARIÉ : vrai produit (prix d'achat → marge réelle, stock
      // décrémenté à l'encaissement), au prix dicté.
      addToCart({ ...prod, prix: prixU > 0 ? prixU : prod.prix, prix_promo: null, promo_fin: null }, l.quantite, totalExact, 'vocal');
    } else {
      // Produit inconnu → ligne libre (comme « Autre article »).
      addToCart({ id: 'libre-' + l.id, nom: l.nomAffiche, prix: prixU, categorie: 'Autre', stock: 0, unite: l.unite }, l.quantite, totalExact, 'vocal');
    }
    vibrerSucces();
    // CE QUI EST DIT DOIT AUSSI ÊTRE ÉCRIT — retour terrain du 24/09.
    // Ici on composait `${l.quantite} × ${l.nomAffiche}` à la main : « 2 tas de
    // piments » revenait « 2 × piment ». L'unité ÉTAIT connue (`l.unite`), elle
    // était jetée au dernier mètre, et Tata la disait pourtant à voix haute.
    // Entendre une chose et en voir une autre, c'est l'écran qui la contredit
    // sur sa propre vente. `resumeQuantite` compose déjà, avec l'accord.
    toast.success(`C'est dans le panier : ${resumeQuantite(l)}`);
    if (guidageVocal()) speakMessage('TATA_AJOUT_PANIER');
    setSaisieOuverte(false);
    setLigneVocale(null);
    // La ligne a pris place dans le panier (persisté de son côté par
    // cartStorage) : la clé de reprise n'a plus de raison d'exister.
    oublierLigneVocale();
    // Un produit inconnu n'est proposé au catalogue qu'après la confirmation
    // de sa ligne et son entrée effective dans le panier.
    if (!l.produitId && navigator.onLine !== false) {
      setPropositionProduit({ nom: l.nomAffiche, prix: prixU });
    }
  };

  const proposerLigneVocale = (produit: { id: string; nom: string; prix: number; unite?: string }, quantite: number, totalExact?: number, _origine?: 'vocal', interpretationPrix: 'unitaire' | 'total' = 'unitaire') => {
    const qte = Math.max(1, Math.floor(quantite || 1));
    const total = totalExact ?? produit.prix * qte;
    setLigneVocale({
      id: `lp-${crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
      nomParle: produit.nom,
      produitId: produit.id.startsWith('libre-') ? null : produit.id,
      nomAffiche: produit.nom,
      quantite: qte,
      unite: produit.unite || 'unité',
      prixUnitaire: Math.round(total / qte),
      total,
       interpretationPrix,
      statut: 'a_confirmer',
      creeLe: new Date().toISOString(),
    });
    setSaisieOuverte(true);
  };

  /**
   * LA VENTE DICTÉE PART AU PANIER — un seul chemin, deux appelants.
   *
   * `uniteParlee` : l'unité RÉELLEMENT prononcée (« un TAS de piment »). Sans
   * elle, reprendre le prix du catalogue peut être faux — un tas n'est pas un
   * kilo, et l'écart se paie sur l'argent de la marchande.
   *
   * Hissée hors de `onAction` (21/09/2026) : la relecture de caisse (voir
   * l'effet plus bas) l'appelle aussi, et il ne doit exister qu'UNE façon
   * d'ajouter une vente dictée au panier.
   */
  const vendreUnifie = (nomParle: string | undefined, quantite: number, montant: number, uniteParlee?: string | null, lectureDictee?: 'unitaire' | 'total' | null) => {
    traceVoix('VENTE_ETAPE', {
      etape: 'interpretation', produit: nomParle || null, quantite, unite: uniteParlee || null,
      prixPresent: montant > 0, lecturePrix: lectureDictee || null,
    });
    return vendreVocalUnifie(nomParle, quantite, montant, {
      products,
      // Capture d'abord la ligne : `addToCart` réel ne doit arriver qu'après
      // la confirmation visuelle/vocale de `ConfirmationLigne`.
      addToCart,
      proposerLigne: proposerLigneVocale,
      speak: direEtRetenir,
      vibrerSucces,
      notifierAjoutPanier: (message) => toast.success(message),
      proposerCreationProduit: (p) => setPropositionProduit(p),
      stockage: window.localStorage,
      estEnLigne: () => navigator.onLine !== false,
      planifier: (effet, delaiMs) => setTimeout(effet, delaiMs),
      guidageVocalActif: () => guidageVocal(),
      creerIdLigne: () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(36).slice(2)}`),
      // AUCUN PRIX TROUVÉ → ON LE DEMANDE, on ne se tait pas. La caisse ouvre
      // son écran « Autre article » PRÉ-REMPLI (nom et quantité dits) et pose
      // la question ; la ligne n'entrera au panier qu'une fois le prix donné.
      // Voir FournisseurDemandePrix, plus haut dans ce fichier.
      demanderPrix: demanderPrixAuParent
        ? ({ nom, quantite: qteDite, unite, raison, montant: montantDit }) => {
          traceVoix('VENTE_ETAPE', {
            etape: 'demande_prix', nom, quantite: qteDite, unite, raison,
            prixPresent: typeof montantDit === 'number' && montantDit > 0,
          });
          setSaisieOuverte(false);
          demanderPrixAuParent({ nom, quantite: qteDite, unite, raison, montant: montantDit });
        }
        : undefined,
      // AUCUN ÉCRAN DE PRIX AU-DESSUS → ON NE SE TAIT PAS POUR AUTANT.
      // Sans fournisseur (caisse montée sans `FournisseurDemandePrix`) et avec
      // le guidage vocal coupé, cette vente comprise se terminait en silence
      // absolu sous le bandeau « J'ai compris ». Ici, le repli tactile de
      // CETTE surface s'ouvre et la phrase — celle du catalogue i18n, résolue
      // par vendreVocalUnifie, jamais réécrite ici — s'affiche.
      signalerBlocage: ({ texte }) => {
        traceVoix('VENTE_BLOCAGE', { etape: 'prix_manquant', texte });
        setSaisieOuverte(true);
        toast.warning(texte);
        dernierePhraseRef.current = texte; // « réécouter » la dit, même différée
      },
    }, uniteParlee, lectureDictee);
  };

  const {
    state, response, pendingResponse, transcript, liveTranscript, error, volume,
    handleMicClick, reset, confirmAction, cancelAction, isSpeaking, stopSpeaking, startRecording, sendText,
  } = useVoiceCore({
    // VOX-01 — 60 s était la cause directe du paragraphe de six lignes que
    // Patrick a vu à l'écran : le micro accumulait une minute de tout ce qui
    // passait. Une vente au marché se dit en quelques secondes. C'est un
    // FILET : la fin de phrase, elle, se détecte au silence (voir plus bas).
    maxRecordingSeconds: Math.ceil(ECOUTE_MAX_MS / 1000),
    context: {
      caisse: stats.caisse || 0, ventes: stats.ventes || 0, depenses: caisseStats?.cahierJour || 0,
      sessionOpen: !!(currentSession?.opened),
      prenom: user?.firstName || user?.prenoms || 'ma chere',
      genre: user?.genre || 'femme',
      userId: user?.id || '', lang: selectedLang, module: 'caisse',
      objectif: objectif || 0,
      progression: Math.round(progression || 0),
      nombreVentes: stats.nombreVentes || 0,
      topStocks: topStocks || '',
      dernierProduit: dernierProduit || '',
    },
    // « vendre » n'encaisse rien : il capture une ligne provisoire relue dans
    // `ConfirmationLigne`. L'encaissement reste le bloc « Payer en espèces »;
    // le panier n'est muté qu'après confirmation explicite.
    //
    // Les intentions d'ENCAISSEMENT (lot C) sont dans les deux listes pour les
    // mêmes raisons, à une nuance près : elles ont bien une confirmation,
    // mais c'est celle de la machine (relecture du compte, puis « oui
    // valide »), pas le « oui/non » du moteur — les deux empilées, Tata
    // demanderait deux fois. Et elles n'écrivent rien elles-mêmes : quand
    // « oui valide » aboutit, c'est `handlePay` → `enregistrerVente` qui
    // écrit, avec sa propre file hors ligne, exactement comme le bouton.
    confirmationBypassIntents: ['vendre', ...INTENTIONS_ENCAISSEMENT],
    offlineLocalIntents: ['vendre', ...INTENTIONS_ENCAISSEMENT],
    // LES REFUS DU MICRO S'ENTENDENT — reproduction navigateur du 27/10/2026.
    //
    // useVoiceCore est inégal devant l'échec : les chemins « moteur » disent
    // leur cause (le catch de processAudio, l'erreur d'enregistrement), mais
    // les chemins MICRO — micro refusé, réseau indisponible, micro non
    // accessible, micro introuvable — ne font qu'écrire (`setError` + le seul
    // `if (onError) onError(message)`), et personne ne branchait `onError`
    // ici : micro refusé = bandeau visible, ZÉRO mot dit.
    //
    // Le remède est l'extension point prévue par le hook (`onError?`, ligne
    // des options) — pas une entaille dans le fichier gelé. Même motif que
    // `DepenseForm` (onError → speak) ; `direEtRetenir` garde en plus la
    // phrase pour le bouton « réécouter ». La cause est celle du code : on ne
    // dit jamais « vérifie le réseau » quand c'est le micro qui manque.
    //
    // Preuve navigateur (harnais webReco faux, onerror('network') injecté) :
    // AVANT — l'erreur s'affiche ([role=alert]) et aucun TTS_APPEL ne part ;
    // APRÈS — le journal voix enregistre TTS_APPEL « La voix sur le navigateur
    // a besoin d'internet… » → TTS_DEMANDE → TTS_DEBUT → TTS_FIN (dit, vraiment).
    onError: (message) => direEtRetenir(message),
    // LA PORTE DE LA CAISSE SERT AUSSI AU MOTEUR — VOICE-01 levé pour ce seul
    // point d'extension, décision du 12/11/2026.
    //
    // LE DÉFAUT QU'ON FERME, mesuré sur navigateur de bureau. « Orange 500 »
    // (produit + prix, sans verbe) : `intentLocal` rend `null`, le moteur lance
    // « Je n'ai pas bien compris… », PUIS la relecture de cet écran comprend la
    // vente et dit « J'ai compris : 1 Orange… » — que le premier message vient
    // de couper. Deux vérités pour la même phrase, et c'est la fausse qui parle
    // en dernier. La marchande n'entend que « il ne comprend pas ».
    //
    // Ce que ce lecteur N'EST PAS : un assouplissement d'`intentLocal`, ni une
    // seconde règle métier. C'est EXACTEMENT la relecture qui existait déjà
    // dans l'effet plus bas — la porte `intentLocalCaisse`, puis le catalogue
    // de la marchande —, simplement consultée AVANT que le moteur ne conclue à
    // l'échec, et seulement par CETTE instance. Les autres écrans n'en voient
    // rien : le moteur garde `intentLocal` tel quel pour eux.
    lireLocal: (texte) => {
      const dit = (texte || '').trim();
      if (!dit) return undefined;
      // Le hook ne l'appelle qu'après `intentLocal`. Cette garde refait la
      // règle de l'écran (« jamais par-dessus le moteur ») au cas où l'ordre
      // changerait un jour : elle ne peut rien recouvrir ni doubler.
      if (intentLocal(dit)) return undefined;
      const local = intentLocalCaisse(dit);
      if (local?.action?.type === 'vendre') {
        venteLueParLeMoteur.current = dit; // l'effet de relecture s'effacera
        return local as Partial<VoiceProcessResponse>;
      }
      // « JE VEUX ENREGISTRER UNE VENTE » : la caisse répond par SA question
      // d'ouverture (« Que veux-tu vendre ? »), au lieu de laisser le moteur
      // conclure « je n'ai pas bien compris » sur une demande qu'il a lue.
      // Aucune ligne, aucun argent : c'est une invitation à dicter la vente.
      if (local?.action?.type === 'demander_vente') {
        return local as Partial<VoiceProcessResponse>;
      }
      // CAT-01 — son catalogue peut nommer ce que le lexique ignore (« deux
      // maniocs »). Même relecture que l'effet, même point d'entrée : le
      // moteur ne dit pas « pas compris » sur une vente que l'écran sait lire.
      const vente = lireVenteAuCatalogue(dit, products, true);
      if (!vente) return undefined;
      venteLueParLeMoteur.current = dit;
      return {
        transcript: dit,
        normalizedText: dit,
        intent: 'vendre',
        action: vente,
        response: '',
        needsConfirmation: true,
        audioBase64: null,
      } as Partial<VoiceProcessResponse>;
    },
    onAction: async (data) => {
      traceVoix('VENTE_TRANSCRIPTION', {
        etat: state,
        texte: data.transcript || '',
        intention: data.intent || null,
        action: data.action?.type || null,
        produit: data.action?.produit || null,
        quantite: data.action?.quantite || null,
        prixPresent: typeof data.action?.montant === 'number' && data.action.montant > 0,
      });
      // L'ENCAISSEMENT N'EST PAS À MOI. Transmis à la caisse, et on s'arrête :
      // pas de vente, pas de rafraîchissement, rien. Tout ce qui suit dans ce
      // gestionnaire remplit le panier ; une phrase d'encaissement n'y
      // touche pas.
      if (data.action?.type && estIntentionEncaissement(data.action.type)) { onIntentionEncaissement(data.action.type); return; }

      const action = data.action;
      // Tant qu'une ligne vocale attend confirmation, la réponse est une
      // correction de cette ligne, jamais une nouvelle vente.
      if (ligneVocale) {
        const reponse = interpreterReponse(data.transcript || '');
        if (reponse.type === 'confirmation') ajouterLigneAuPanier(ligneVocale);
        else if (reponse.type === 'annulation' || reponse.type === 'suppression') {
          setLigneVocale(null); setSaisieOuverte(false);
          // « annule » / « enlève » : la ligne meurt ici, sa trace de reprise aussi.
          oublierLigneVocale();
        } else if (reponse.type === 'correction-quantite') {
          setLigneVocale(corrigerQuantite(ligneVocale, reponse.quantite));
        } else if (reponse.type === 'correction-prix') {
          setLigneVocale(corrigerPrix(ligneVocale, reponse.montant, reponse.mode));
        } else if (reponse.type === 'refus') {
          speakMessage('TATA_QUESTION_CORRECTION');
        }
        return;
      }
      if (action?.type === 'vendre') {
        /**
         * CAT-01 — C'EST ICI QUE ÇA SE JOUE, ET NULLE PART AILLEURS.
         *
         * Trouvé en JOUANT la recette dans un vrai navigateur, pas en lisant
         * le code : le panier recevait « 1 × Produit vocal = 2 F » alors que
         * les tests purs de CAT-01 étaient verts.
         *
         * POURQUOI. La relecture au catalogue avait été branchée sur l'effet
         * de SECOURS — celui qui ne tourne que si `intentLocal` n'a RIEN
         * compris. Or `intentLocal` comprend, et comprend mal : sans produit
         * dans son lexique, il rend { vendre, montant: 2 } où « deux » est
         * devenu DEUX FRANCS. Le moteur agit donc en premier, par ce
         * gestionnaire-ci, et le secours n'est jamais atteint.
         *
         * Une porte de plus en aval ne sert à rien quand l'amont répond déjà.
         *
         * SON CATALOGUE PASSE DEVANT. La relecture ne rend quelque chose que
         * si le nom d'un de SES produits est prononcé en entier : c'est une
         * preuve plus forte que le mot canonique du lexique, et elle rend
         * `null` au moindre doute — auquel cas le moteur garde la main.
         */
         const reluAuCatalogue = lireVenteAuCatalogue(data.transcript || '', products, true);
        /**
         * CAT-02 — ET QUAND ELLE NOMME CE QU'ELLE NE VEND PAS.
         *
         * « vends deux mangues séchées », produit absent de sa boutique : le
         * moteur rend { vendre, montant: 2 } et une ligne « Produit vocal » à
         * DEUX FRANCS partait au panier, en silence. Arbitrage de Patrick,
         * 28/09 : « ferme le produit vocal hors catalogue ».
         *
         * L'ARTICLE LIBRE VOCAL N'EST PAS TOUCHÉ : « vends 500 », « vends pour
         * 500 », « vends à 500 » continuent de poser leur ligne. Le
         * discriminant n'est pas la taille du nombre — ce serait une devinette
         * et « vends 50 » deviendrait cinquante articles — c'est qu'elle a
         * NOMMÉ quelque chose après le nombre.
         */
        const corrige = reluAuCatalogue ? null : venteSansProduit(action, data.transcript || '');
        const nomLibre = reluAuCatalogue ? null : nomProduitLibre(data.transcript || '');
        const venteBase = reluAuCatalogue ?? (corrige ? { ...action, ...corrige } : action);
        // Le vocabulaire statique n'est pas une liste autorisée de produits.
        // Si la marchande nomme un article absent de cette liste, on conserve
        // son nom pour le chemin ligne libre/prix, puis l'ajout au catalogue.
        const vente = !venteBase.produit && nomLibre
          ? { ...venteBase, produit: nomLibre }
          : venteBase;
        // MONTANT FACULTATIF : le prix est résolu en aval par
        // vendreVocalUnifie, seul à disposer du catalogue. `0` y signifie
        // « rien n'a été dicté » ; un montant réellement prononcé prime.
        const brut = Number(vente.montant);
        const montant = Number.isFinite(brut) && brut > 0 ? brut : 0;
        // MÊME lecture, MÊME phrase : l'unité prononcée et ce que le montant
        // veut dire (« à » / « pour » / négociation) viennent de la même
        // extraction, jamais de deux relectures qui pourraient diverger.
        const lu = extraire(data.transcript || '');
        const produitCatalogue = apparierProduit(vente.produit || '', products);
        const prixCatalogue = Number(produitCatalogue?.prix);
        // « Banane 2000 francs » exprime le total quand aucun nombre d'articles
        // ni marqueur unitaire n'est prononcé. Avec un régime à 100 F, cela
        // signifie 20 régimes, pas un régime vendu 2 000 F.
        const totalCatalogue = lu.quantite == null
          && lu.lecturePrix !== 'unitaire'
          && montant > 0
          && prixCatalogue > 0
          && montant !== prixCatalogue
          && Number.isInteger(montant / prixCatalogue);
        const quantite = lu.quantite ?? (totalCatalogue ? montant / prixCatalogue : (vente.quantite || 1));
        // LE PRODUIT DÉJÀ TOUCHÉ N'EST PAS À REDIRE (lot B2). Elle vient de
        // toucher « Tomate » dans Mon stock et dit « trois tas » : sans ce
        // repli, le moteur recevait `undefined`, n'appariait rien, et Tata
        // redemandait un prix que l'application connaissait déjà — panier
        // vide. La parole prime toujours : « deux kilos d'oignons » vend des
        // oignons. Seul le NOM est repris ; l'unité et le prix restent
        // l'affaire de resoudrePrixVocal (voir preselectionVente.ts).
        {
          // MÊME lecture, MÊME phrase : l'unité prononcée et ce que le montant
          // veut dire (« à » / « pour » / négociation) viennent de la même
          // extraction, jamais de deux relectures qui pourraient diverger.
          const lu = extraire(data.transcript || '');
          vendreUnifie(produitPourVente(vente.produit, produitPreselectionne), quantite, montant, lu.uniteParlee, lu.lecturePrix);
        }
      } else if (action?.type === 'demander_vente') {
        // Tata vient de poser « Que veux-tu vendre ? » (le moteur l'a dite) :
        // rien à écrire, aucun panier à toucher. On la redit explicitement :
        // selon le navigateur, la réponse du moteur peut être reçue sans
        // synthèse, alors que cette transition doit toujours inviter la
        // marchande à dicter le produit et la quantité.
        direEtRetenirMessage('TATA_QUE_VENDRE');
      } else if (action?.type === 'utiliser_raccourci') {
        const r = matchRaccourci ? matchRaccourci(action.declencheur || data.transcript || '') : null;
        if (r?.action?.type === 'vendre') {
          // Même sémantique panier que le « vendre » direct. Un raccourci qui
          // ne porte pas de prix laisse le catalogue le fournir, au lieu
          // d'être ignoré.
          const brutR = Number(r.action.montant);
          const montant = Number.isFinite(brutR) && brutR > 0 ? brutR : 0;
          const quantite = r.action.quantite || 1;
          // Même repli que la vente directe : un raccourci résolu en vente est
          // le même acte métier, il n'y a aucune raison qu'il oublie le
          // produit touché quand la vente directe s'en souvient.
          vendreUnifie(produitPourVente(r.action.produit, produitPreselectionne), quantite, montant);
        } else if (r?.action?.type === 'depense') {
          const montant = r.action.montant || 0;
          if (!montant || montant <= 0 || isNaN(montant)) {
            direEtRetenirMessage('TATA_DEPENSE_MONTANT_INCOMPRIS');
            return;
          }
          await enregistrerDepense(montant, r.action.description || r.nom);
        }
      } else if (action?.type === 'depense') {
        const montant = action.montant || 0;
        if (!montant || montant <= 0 || isNaN(montant)) {
          // LE SILENCE N'EST PAS UNE RÉPONSE. Elle dit « j'ai dépensé pour le
          // transport » sans chiffre, ou le bruit du marché couvre le
          // montant : sans cette phrase, rien ne s'affiche, rien ne se dit,
          // rien ne vibre — elle croit sa dépense notée. Aucun catalogue ne
          // peut fournir le prix d'une dépense : on ne peut que le redemander.
          direEtRetenirMessage('TATA_DEPENSE_MONTANT_INCOMPRIS');
          return;
        }
        await enregistrerDepense(montant, action.description || 'Dépense vocale');
      } else if (action?.type === 'consulter_ventes' || data.intent === 'consulter_ventes') {
        navigate('/marchand/ventes-passees'); // `/marchand/ventes` n'existe pas (404)
      } else if (action?.type === 'ajouter_stock' || data.intent === 'ajouter_stock') {
        navigate('/marchand/stock');
      } else if (action?.type === 'ouvrir_journee' && typeof action.montant === 'number') {
        // L'OUVERTURE DITE D'UN COUP, DEPUIS LA CAISSE (merge azure/dev 06/11,
        // commit b9321d97) : « ouvre la caisse avec 5 000 francs » est comprise
        // localement (intent ouvrir_journee) et CONFIRMÉE avant d'arriver ici
        // (needsConfirmation strict, le doute ne profite pas au oui). Avant ce
        // câblage, le oui de la marchande tombait dans le no-op ci-dessous :
        // confirmation dite, rien d'écrit — une impasse vocale. Le chemin
        // d'écriture est LE MÊME openDay que partout (réponse serveur faisant
        // foi, optimiste hors ligne) ; le flux INTERACTIF (question → montant →
        // confirmation) reste la porte de l'accueil (OuvertureCaisseVoix).
        await openDay(action.montant);
        speakMessage('MARCHAND_007', { montant: action.montant });
      }
      // `consulter_solde` et `fermer_journee` menaient à `/marchand/caisse` :
      // on y EST déjà. Naviguer vers la page courante remonterait l'écran en
      // haut sans rien changer — on ne fait rien.
      try { await refreshTransactions(); } catch (e: any) { console.warn('[MicroVenteCaisse] refreshTransactions failed:', e?.message); }
    },
    onNavigate: (path) => { navigate(path); },
  });

  // Le navigateur suit le même chemin vocal que le Marché virtuel. Le moteur
  // historique reste disponible pour Sherpa/Capacitor et les navigateurs sans
  // SpeechRecognition.
  const navigateurReconnaissance = typeof window !== 'undefined'
    && Boolean((window as unknown as Record<string, unknown>).SpeechRecognition
      || (window as unknown as Record<string, unknown>).webkitSpeechRecognition);
  const {
    enEcoute: marcheEnEcoute,
    transcript: marcheTranscript,
    erreur: erreurMarche,
    ecouter: ecouterMarche,
    arreter: arreterMarche,
  } = useMarcheVoix({
    onCommande: (texte) => {
      traceVoix('VENTE_TRANSCRIPTION', { source: 'useMarcheVoix', texte });
      void sendText(texte);
    },
  });

  /**
   * LES ÉCHECS DE LA DICTÉE NAVIGATEUR S'ENTENDENT COMME CEUX DU MOTEUR.
   *
   * `useMarcheVoix` dit ses propres refus (micro non autorisé, rien entendu,
   * service muet) dans son état `erreur` — et personne ne le lisait ici : un
   * micro qui s'ouvre, se referme, sans un mot ni un écran, c'est exactement
   * « on dirait que rien n'enregistre ». Le marché affiche cette même phrase
   * au même endroit ; la caisse la dit (direEtRetenir, donc « réécouter » la
   * garde) ET l'affiche dans la carte d'alerte ci-dessous — une seule
   * vérité, écrite et dite, jamais un silence.
   */
  const [erreurMicro, setErreurMicro] = useState('');
  useEffect(() => {
    if (!erreurMarche) { setErreurMicro(''); return; }
    traceVoix('VENTE_MICRO_ERREUR', { texte: erreurMarche });
    setErreurMicro(erreurMarche);
    direEtRetenir(erreurMarche);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule phrase par échec de dictée ; direEtRetenir est stable
  }, [erreurMarche]);

  // Retour terrain : la marchande ne comprenait ni qu'il fallait appuyer, ni
  // pourquoi parler. Un mot dit à voix haute vaut mieux que la même
  // explication écrite en haut de l'écran — qu'elle ne lit pas.
  // Une clé et ses variables ; le texte résolu sert aussi à « réécouter ».
  const introMessage = useCallback((): [string, Record<string, string | number>] => (
    produitPreselectionne
      ? ['TATA_MICRO_INTRO_PRESELECTION', { produit: produitPreselectionne.nom }]
      : ['TATA_QUE_VENDRE', {}]
  ), [produitPreselectionne]);
  const introLigne = useCallback(() => t(...introMessage()), [introMessage]);
  const direIntro = useCallback(() => {
    if (guidageVocal()) {
      const [id, vars] = introMessage();
      traceVoix('VENTE_CONSIGNE', { etape: 'ouverture', id, variables: vars });
      speakMessage(id, vars);
    }
  }, [introMessage, speakMessage]);

  useEffect(() => {
    direIntro();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois à l'arrivée sur la caisse, pas à chaque re-render
  }, []);
  // Le montage peut être le premier affichage d'une WebView : le navigateur
  // bloque alors la synthèse automatique. Le premier toucher la rejoue, sans
  // filtrer la cible (micro, produit ou autre bouton).
  useAudioUnlockFallback(direIntro, guidageVocal());

  // REPRISE (§3, suite) — à l'arrivée sur la caisse : une ligne CONFIRMÉE et
  // résolue qui n'est jamais entrée au panier est REPROPOSÉE — remise en
  // `a_confirmer`, car l'application ne rejoue jamais seule un argent qui a
  // été confirmé avant la coupure : elle redit la ligne et attend un nouveau
  // « oui » (bouton vert ou voix). Une ligne non confirmée — ou une clé vide,
  // corrompue, d'un autre profil — est jetée SANS BRUIT, exactement comme le
  // fige le contrat du module pur (`ligneAReproposer`) et son test.
  useEffect(() => {
    let reproposable: LigneProvisoire | null = null;
    try { reproposable = ligneAReproposer(window.localStorage.getItem(cleLigneVocale)); } catch { reproposable = null; }
    if (reproposable) {
      setLigneVocale({ ...reproposable, statut: 'a_confirmer' });
      setSaisieOuverte(true);
    } else {
      oublierLigneVocale();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule reprise à l'arrivée sur la caisse, clé stable pour la session
  }, []);

  /**
   * LA RELECTURE DE CAISSE — « cinq tomates » est une vente ici (21/09/2026).
   *
   * LE DÉFAUT, vu sur un vrai téléphone : Patrick dicte « cinq tomates ». Le
   * bandeau vert affiche « J'ai compris : Cinq tomates »… et il ne se passe
   * plus RIEN. La raison est dans `intentLocal` : l'extraction a bien vu le
   * produit et la quantité, mais aucun VERBE (« vends », « vendu ») n'a été
   * prononcé, alors l'énoncé est rendu `null` et jeté. Ses mots : « il ne
   * fais que ecrire ce que jai dis 3 tomates et cest tout ».
   *
   * Or une marchande ne dit pas « vends trois tomates ». Elle dit « trois
   * tomates » : sur CET écran, le verbe, c'est le geste d'avoir appuyé sur le
   * micro de sa caisse. C'est vrai ici et nulle part ailleurs — dans « Mon
   * stock » ou chez l'assistante, la même phrase ne veut pas dire vendre.
   *
   * POURQUOI ICI, ET PAS DANS LE MOTEUR. `intentLocal` sert toutes les
   * surfaces et son comportement est gelé par l'empreinte d'argent du lot
   * i18n ; `useVoiceCore` l'est par le garde-fou d'observabilité (seules des
   * lignes de journal peuvent y entrer). Cet écran-ci, lui, est fait pour
   * bouger — et c'est lui, et lui seul, qui porte cette lecture. Elle ne
   * s'applique QU'À CE QUE LE MOTEUR N'A PAS COMPRIS (`intentLocal` nul),
   * donc elle ne peut rien recouvrir ni doubler.
   *
   * ELLE N'ÉCRIT AUCUN ARGENT. Elle aboutit au même `vendreUnifie` que la
   * dictée ordinaire : sans montant dicté, le prix vient du catalogue, et
   * à défaut il est DEMANDÉ. Jamais une ligne à 0 F.
   */
  // ── VOX-01 — LE MICRO S'ARRÊTE QUAND ELLE S'ARRÊTE ───────────────────────
  //
  // `useVoiceCore` est FIGÉ par VOICE-01 : on ne lui ajoute rien. Mais il
  // expose déjà ce qu'il faut — `liveTranscript` qui grandit, et
  // `handleMicClick` qui referme. La détection de fin vit donc ICI, dans
  // l'écran, et la règle elle-même dans un module pur (services/ecouteCaisse).
  //
  // L'écran du NUMÉRO avait ce mécanisme depuis toujours (« minuteur
  // d'apaisement »). L'écran de l'ARGENT n'avait rien : c'est ce qui a produit
  // le paragraphe de six lignes.
  //
  // MIC-01 — CE QUI PROUVE QU'ELLE PARLE, C'EST LE SON. Cette boucle lisait
  // `liveTranscript`, que `useVoiceCore` ne remplit JAMAIS pendant l'écoute :
  // `aParle` valait toujours faux et le micro se fermait à 6 000 s'écoulées
  // avec la raison « elle n'a rien dit », en pleine phrase. C'est le défaut
  // terrain de l'APK 0459dc0. Le NIVEAU du micro, lui, est vivant en direct.
  const ouvertureRef = useRef(0);
  const dernierSonRef = useRef(0);
  const aParleRef = useRef(false);
  /** MIC-02B — le seuil de CETTE écoute. Posé une fois, jamais recalculé. */
  const seuilRef = useRef(NIVEAU_PAROLE);
  /** Les niveaux du FOND, relevés avant qu'elle parle. Vidé à chaque écoute. */
  const fondRef = useRef<number[]>([]);
  // Le niveau change à chaque image : on le lit dans un ref, JAMAIS dans les
  // dépendances de l'effet — sinon l'intervalle serait détruit et recréé
  // soixante fois par seconde, et la mesure du silence repartirait à zéro.
  const niveauRef = useRef(0);
  niveauRef.current = volume;
  // MIC-01 complété — le SECOND organe de la preuve de parole, WEB : la
  // dictée du navigateur grandit en direct (`liveTranscript`, interim de
  // webReco) là où le niveau reste mort (aucun stream en web). Même motif
  // que le niveau ci-dessus : un ref, jamais une dépendance d'effet.
  const dicteeRef = useRef('');
  dicteeRef.current = liveTranscript;
  // `isRecording` est déclaré plus bas ; on lit la source, pas son alias.
  const ecouteEnCours = state === 'listening';
  useEffect(() => {
    if (!ecouteEnCours) {
      ouvertureRef.current = 0;
      aParleRef.current = false;
      seuilRef.current = NIVEAU_PAROLE;   // l'écoute suivante remesurera son fond
      fondRef.current = [];
      return;
    }
    const maintenant = Date.now();
    if (!ouvertureRef.current) {
      ouvertureRef.current = maintenant;
      dernierSonRef.current = maintenant;
      aParleRef.current = false;
      seuilRef.current = NIVEAU_PAROLE;
      fondRef.current = [];
    }

    /**
     * MIC-02B — ON ÉCOUTE LE FOND AVANT D'ÉCOUTER LA VOIX.
     *
     * Ce relevé-ci bat à 40 ms, pas à 250 : sur `ECOUTE_PLANCHER_MS` (400 ms),
     * la boucle de décision ne donnerait qu'UNE OU DEUX mesures, et une médiane
     * sur deux points n'est pas une médiane. Il s'arrête de lui-même dès le
     * plancher posé — il ne tourne donc que pendant la demi-seconde du début.
     */
    const releveFond = setInterval(() => {
      const t0 = ouvertureRef.current;
      if (!t0) { clearInterval(releveFond); return; }
      if (Date.now() - t0 < ECOUTE_PLANCHER_MS) {
        fondRef.current.push(niveauRef.current);
        return;
      }
      // LE SEUIL EST POSÉ ICI, UNE SEULE FOIS, ET PLUS RIEN NE LE TOUCHE.
      // Le recalculer en continu le ferait monter avec la voix de la marchande
      // elle-même, jusqu'à passer au-dessus d'elle : le micro se fermerait au
      // milieu de sa phrase, d'autant plus vite qu'elle parle fort.
      seuilRef.current = seuilDeParole(plancherDeBruit(fondRef.current));
      clearInterval(releveFond);
    }, 40);

    const t = setInterval(() => {
      const t0 = ouvertureRef.current;
      if (!t0) return;
      // Tant que le fond n'est pas mesuré, on ne déclare pas qu'elle parle :
      // ces 400 ms-là sont du bruit par construction.
      if (Date.now() - t0 >= ECOUTE_PLANCHER_MS) {
        // Échantillonné toutes les 250 ms : il faut neuf mesures consécutives
        // sous le seuil pour atteindre SILENCE_FIN_MS, ce qui laisse passer les
        // creux entre deux syllabes sans couper au milieu d'un mot.
        // MIC-01 complété — deux organes : le niveau (APK, stream vivant)
        // ET la dictée qui grandit (web, interim de webReco). Sur le web le
        // niveau est mort à zéro : sans la dictée, le filet fermait le micro
        // à 6 s avec « elle n'a rien dit » PENDANT qu'elle parlait — c'est
        // exactement « il n'entend pas, il capte pas ce que je dis ».
        if (elleParle(niveauRef.current, seuilRef.current, dicteeRef.current)) {
          /**
           * VOX-06 — RIEN DANS SA MAIN NE LUI DISAIT QU'ON L'ENTEND.
           *
           * Entre le moment où elle parle et la réponse de Tantie, il ne se
           * passait RIEN : pas de son (le micro est ouvert, Tantie se tait
           * exprès), pas de texte (elle ne lit pas, et `afficheEcoute` rend
           * `{type:'ecoute'}` sans un mot — « PENDANT L'ÉCOUTE, AUCUN TEXTE »),
           * pas de vibration. Plusieurs secondes de vide. Devant un appareil
           * qui ne répond pas, le réflexe humain est de répéter ou de CRIER —
           * ce qui dégrade la reconnaissance et creuse le trou qu'on décrit.
           *
           * Le franchissement du seuil était DÉJÀ calculé ici, pour savoir
           * quand fermer le micro. Personne ne s'en servait pour sa main.
           *
           * UNE SEULE FOIS PAR ÉCOUTE. Ce relevé bat toutes les 250 ms tant
           * qu'elle parle : vibrer à chaque passage ferait trembler le
           * téléphone en continu, et un signal qui ne s'arrête plus n'est plus
           * un signal, c'est une panne.
           *
           * LE DRAPEAU EST `aParleRef`, PAS UN SECOND REF ET SURTOUT PAS UN
           * `useState`. Il porte exactement le fait qu'on cherche — « a-t-elle
           * déjà franchi le seuil dans cette écoute ? » — et il est remis à
           * faux aux DEUX remises à zéro plus haut (micro refermé, micro
           * rouvert), donc chaque nouvelle écoute a droit à son accusé de
           * réception. Un `useState` serait la régression déjà vécue sur
           * `BoutonDirePrix` : deux relevés espacés de 30 ms liraient tous les
           * deux l'ancienne valeur, et le téléphone vibrerait deux fois.
           *
           * LE TIC, ET PAS UN AUTRE MOTIF. 15 ms, le plus court du répertoire :
           * il dit « je t'ai entendue », jamais « c'est passé » (succès,
           * 35-60-35) ni « attention » (erreur, 180). Il ne promet aucune
           * vente — à cet instant, rien n'est encore compris.
           */
          if (!aParleRef.current) {
            // Un appareil sans vibreur (iOS Safari, desktop) ne doit pas
            // emporter avec lui la boucle qui ferme le micro.
            try { vibrerTic(); } catch { /* jamais bloquant */ }
          }
          aParleRef.current = true;
          dernierSonRef.current = Date.now();
        }
      } else {
        // Le compteur de silence ne court pas pendant qu'on écoute le fond :
        // sinon ces 400 ms s'imputeraient à son hésitation.
        dernierSonRef.current = Date.now();
      }
      const fin = finDEcoute({
        ecoute: true,
        aParle: aParleRef.current,
        msDepuisDernierMot: Date.now() - dernierSonRef.current,
        msDepuisOuverture: Date.now() - t0,
      });
      if (!fin.cesser) return;
      ouvertureRef.current = 0;   // une seule fermeture par écoute
      handleMicClick();
    }, 250);
    return () => { clearInterval(t); clearInterval(releveFond); };
  }, [ecouteEnCours, handleMicClick]);

  /**
   * CE QUE LE MOTEUR A TIRÉ DE LA PHRASE — une seule lecture, deux usages.
   *
   * ENC-01 : `intentLocalCaisse` était appelée ici pour la vente, et une
   * seconde fois plus bas pour la relecture. Le bandeau, lui, ne connaissait
   * que la vente — d'où « Je n'ai pas compris » sur un « encaisser »
   * parfaitement reconnu. La lecture rend maintenant DEUX faits au bandeau :
   * qu'une intention est sortie (`analyse`), et la vente mise en mots
   * (`compris`). L'effet de relecture plus bas garde son propre appel : il ne
   * juge pas ce qui s'affiche, il décide d'une écriture au panier.
   */
  const analyse = useMemo(() => intentLocalCaisse((transcript || '').trim()), [transcript]);
  /**
   * CAT-01 — SON CATALOGUE, RELU PAR L'ÉCRAN.
   *
   * 111 des 198 produits du catalogue maître sont absents du lexique du
   * moteur. Cette relecture ne s'applique qu'à ce qu'il n'a pas su nommer, et
   * elle n'écrit rien : elle rend une intention au même format, que le même
   * `vendreUnifie` traite ensuite, prix du catalogue compris.
   */
  const venteCatalogue = useMemo(
     () => lireVenteAuCatalogue((transcript || '').trim(), products, true),
    [transcript, products],
  );
  /** CE QUE LE MOTEUR A RÉELLEMENT EXTRAIT — jamais ce qu'il a entendu.
   *  `null` tant qu'aucune VENTE n'est sortie de la phrase. Le catalogue de
   *  la marchande passe avant le lexique en dur : quand il a reconnu un de
   *  SES produits, c'est son nom à elle qui s'affiche. */
  const actionVente = useMemo(
    () => (analyse?.action?.type === 'vendre' || !analyse ? (venteCatalogue ?? analyse?.action) : analyse.action),
    [analyse, venteCatalogue],
  );
  const compris = useMemo(() => libelleVenteComprise(actionVente), [actionVente]);

  const dernierRelu = useRef<string>('');
  useEffect(() => {
    const texte = (transcript || '').trim();
    if (!texte || texte === dernierRelu.current) return;
    dernierRelu.current = texte;
    // Le moteur a compris : il a déjà agi, on ne repasse pas derrière lui.
    if (intentLocal(texte)) return;
    // MÊME RÈGLE POUR LA PORTE DE LA CAISSE. Depuis le 12/11, `lireLocal`
    // donne cette lecture AU MOTEUR avant qu'il ne conclue à l'échec : quand
    // c'est lui qui a lu, son `onAction` a déjà ajouté la ligne (ou ouvert la
    // question de prix). Repasser ici la doublerait.
    if (venteLueParLeMoteur.current === texte) return;
    const local = intentLocalCaisse(texte);
    // Une intention qui n'est PAS une vente (encaissement, dépense) est
    // traitée ailleurs : on ne la relit pas en vente.
    if (local && local.action?.type !== 'vendre') return;
    // CAT-01 — son catalogue d'abord, le lexique du moteur ensuite.
    const vente = lireVenteAuCatalogue(texte, products, true) ?? (local?.action?.type === 'vendre' ? local.action : null);
    if (!vente) return;
    const brut = Number(vente.montant);
    const montant = Number.isFinite(brut) && brut > 0 ? brut : 0;
    const lu = extraire(texte);
    // P4 (rapport 17/11/2026) : la quantité dite ne se perd plus en route.
    // Si le moteur/le catalogue n'a pas lu de quantité mais que la même
    // phrase en porte une pour l'extraction, c'est ELLE qui gagne — le « 1 »
    // ne vient que quand AUCUN nombre n'a été dit (F4NT-B intact).
    const produitCatalogue = apparierProduit(vente.produit || '', products);
    const prixCatalogue = Number(produitCatalogue?.prix);
    const totalCatalogue = lu.quantite == null
      && lu.lecturePrix !== 'unitaire'
      && montant > 0
      && prixCatalogue > 0
      && montant !== prixCatalogue
      && Number.isInteger(montant / prixCatalogue);
    vendreUnifie(
      produitPourVente(vente.produit, produitPreselectionne),
      vente.quantite && lu.quantite != null
        ? vente.quantite
        : (lu.quantite ?? (totalCatalogue ? montant / prixCatalogue : (vente.quantite || 1))),
      montant,
      lu.uniteParlee,
      lu.lecturePrix,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une relecture par transcription, pas à chaque rendu
  }, [transcript]);

  // Oui → création au prix unitaire DICTÉ (elle le corrigera dans Mon stock si
  // besoin) ; stock 0. Non → refus mémorisé pour CE produit.
  const accepterCreation = async () => {
    if (!propositionProduit || creationEnCours) return;
    setCreationEnCours(true);
    try {
      await addProduct({ nom: propositionProduit.nom, prix: propositionProduit.prix, categorie: 'Autre', stock: 0, unite: 'unité' });
      vibrerSucces();
      if (guidageVocal()) speakMessage('TATA_PRODUIT_AJOUTE_BOUTIQUE', { produit: propositionProduit.nom });
    } catch {
      // T7 : l'échec s'écrit aussi — en mode lecture, l'écran reste le seul
      // canal ; la phrase écrite est celle du catalogue.
      toast.error("Ça n'a pas marché. Tu pourras l'ajouter depuis Mon stock.");
      if (guidageVocal()) speakMessage('TATA_AJOUT_BOUTIQUE_ECHEC');
    } finally {
      setCreationEnCours(false);
      setPropositionProduit(null);
    }
  };
  const refuserCreation = () => {
    if (!propositionProduit) return;
    try { noterRefusCreation(window.localStorage, propositionProduit.nom); } catch { /* ignore */ }
    if (guidageVocal()) speakMessage('TATA_ON_NE_CHANGE_RIEN');
    setPropositionProduit(null);
  };

  const isRecording = navigateurReconnaissance ? marcheEnEcoute : state === 'listening';
  /** VOX-01 — ce que la bulle a le droit d'afficher. La règle est pure
   *  (services/ecouteCaisse) et garantit que la phrase entendue ne ressort
   *  jamais ici. Calculée AVANT le rendu, et non dans une fonction anonyme
   *  glissée dans le JSX : `caisseMicroPermanent` interdit à ce fichier de
   *  rendre un vide, et il a raison — le micro ne se retire jamais de
   *  lui-même. Le garde-fou lit le source brut, commentaires compris, donc
   *  l'expression qu'il cherche ne s'écrit nulle part ici. */
  // CAI-07 — `saisieOuverte` entre dans les faits : tant que la saisie guidée
  // est ouverte, c'est ELLE qui parle, et son `ConfirmationLigne` porte le
  // seul « J'ai compris » qui engage l'argent. Le bandeau du micro se retire.
  // ENC-01 — `intentionComprise` entre dans les faits : une phrase comprise
  // qui n'est pas une vente (les quatre commandes d'encaissement, une
  // dépense) a déjà sa réponse ailleurs, et le bandeau se retire au lieu de
  // démentir le moteur.
  // La caisse doit montrer la dictée en direct comme le marché. `transcript`
  // n'est rempli qu'après la conclusion ; pendant l'écoute, la seule source
  // visible est `liveTranscript` (intermédiaire navigateur).
  const vueEcoute = afficheEcoute({ ecoute: isRecording, transcription: navigateurReconnaissance ? marcheTranscript : (liveTranscript || transcript || ''), compris, saisieOuverte, intentionComprise: !!(analyse || venteCatalogue) });
  const isLoading = state === 'processing' || state === 'thinking';
  /**
   * VOX-02 — L'APPUI SUR LE MICRO RÉPOND DANS LES SEPT ÉTATS.
   *
   * `handleMicClick` (dans `useVoiceCore`, FIGÉ par VOICE-01) ne traite pas
   * `confirming` : l'appui n'y faisait RIEN. Et vendre est une intention
   * financière, donc le piège se refermait sur le geste le plus courant.
   *
   * On ne touche pas au fichier figé : l'écran DÉCIDE avant d'appeler, avec
   * une règle exhaustive que le compilateur tient.
   */
  const toucherLeMicro = () => {
    const actionMicro = gesteDuMicro(state as EtatVoix);
    traceVoix('VENTE_MICRO_ACTION', { etat: state, action: actionMicro });
    if (navigateurReconnaissance && marcheEnEcoute) {
      traceEcoute('fin', 'MicroVenteCaisse', { raison: 'appui_utilisateur' });
      arreterMarche();
      return;
    }
    if (actionMicro === 'reprendre') {
      // Une question attend, et elle appuie pour PARLER : on abandonne la
      // question et on rouvre l'oreille dans le même geste.
      cancelAction();
      traceEcoute('debut', 'MicroVenteCaisse', { etat: state, raison: 'reprise' });
      if (navigateurReconnaissance) ecouterMarche();
      else void startRecording();
      return;
    }
    // Au repos, le premier geste doit d'abord faire entendre la consigne. Si
    // l'écoute démarre dans le même événement, le verrou anti-écho coupe la
    // synthèse ou transcrit la question de Tantie. `AppContext.speak` rend une
    // promesse : on ouvre le micro uniquement après la fin réelle de la phrase.
    if (state === 'idle' && guidageVocal()) {
      const parole = speak(introLigne()) as unknown as void | Promise<void>;
      if (parole && typeof (parole as Promise<void>).then === 'function') {
        void (parole as Promise<void>).then(() => {
          traceEcoute('debut', 'MicroVenteCaisse', { etat: state, raison: 'consigne_terminee' });
          if (navigateurReconnaissance) ecouterMarche();
          else void startRecording();
        });
      } else {
        window.setTimeout(() => {
          traceEcoute('debut', 'MicroVenteCaisse', { etat: state, raison: 'consigne_terminee_repli' });
          if (navigateurReconnaissance) ecouterMarche();
          else void startRecording();
        }, 1200);
      }
      return;
    }
    // LA MÊME DICTÉE QUE LE MARCHÉ, SUR TOUS LES CHEMINS D'OUVERTURE. Avant ce
    // retour, seul le chemin « consigne puis écoute » passait par la
    // reconnaissance du navigateur : au repos sans guidage vocal (profil
    // « je lis »), après une erreur, ou pendant que Tantie parlait, l'appui
    // retombait sur le moteur historique — une DEUXIÈME stack de dictée
    // (écoute continue + filet de silence), avec ses propres silences. Une
    // seule stack, une seule expérience de la voix : celle du marché, qui
    // marche. Les autres gestes (interrompre, refermer l'écoute du moteur)
    // restent au moteur.
    if (navigateurReconnaissance && actionMicro === 'ecouter') {
      // Tantie parle : l'appui la coupe d'abord, sinon la dictée transcrit
      // sa propre voix (même verrou anti-écho que startRecording).
      if (state === 'speaking' || isSpeaking) stopSpeaking();
      traceEcoute('debut', 'MicroVenteCaisse', { etat: state, raison: 'dictee_marche' });
      ecouterMarche();
      return;
    }
    if (!navigateurReconnaissance && (state === 'idle' || state === 'error')) {
      console.warn('[JULABA][VENTE_VOIX] API SpeechRecognition absente, repli useVoiceCore', {
        speechRecognition: typeof (window as any).SpeechRecognition,
        webkitSpeechRecognition: typeof (window as any).webkitSpeechRecognition,
        capacitor: typeof (window as any).Capacitor,
      });
    }
    handleMicClick();
  };

  const isConfirming = state === 'confirming';
  const isError = state === 'error';
  const isDone = state === 'idle' && !!response;

  // La bulle de Tata : une INVITATION à répondre, pas une annonce (arbitrage
  // du 20/09/2026, maquette verte). Au repos elle ne répète pas le grand titre
  // qui est juste au-dessus (UI-02) : « Dis-moi ce que tu vends » — et non
  // « Je t'écoute », parce que le micro n'écoute pas encore ; ce qui est DIT
  // à l'arrivée reste la question du titre (introLigne).
  // CAI-02 : Tantie TUTOIE. Le catalogue vocal ne porte pas un vouvoiement ;
  // cette bulle en portait un, seule de tout l'écran avec le grand titre.
  const bulle = isRecording ? 'Je t’écoute'
    : isLoading ? 'Un instant…'
    : isSpeaking ? 'Tantie parle…'
    // LA PHRASE DE L'ÉCHEC EST CELLE QU'ON FERA ENREGISTRER — 25/09/2026.
    //
    // Elle disait « Je n'ai pas compris » : trois mots, AUCUN clip, donc
    // AUCUNE VOIX. Une marchande qui ne lit pas se retrouvait devant un écran
    // muet et ne savait pas quoi faire.
    //
    // Le seul clip existant qui en approche porte « Je n'ai pas compris. Tape
    // ton numéro, ou réessaie. » — la phrase du LOGIN, qui n'a aucun sens dans
    // la caisse. Deux formulations de la même idée, une seule a une voix.
    //
    // Texte choisi par Patrick le 25/09. Il dit à la marchande CE QU'ELLE
    // DOIT FAIRE, pas seulement que ça a raté. La phrase affichée est
    // désormais MOT POUR MOT celle à enregistrer en ui-138.mp3 : le jour où
    // le fichier arrive, `tataUiClipForText` l'associe sans qu'on touche à
    // rien. Le contrat est figé par `clipEchecCaisse.test.mts`.
    //
    // CAI-09 — LA BULLE NE MENT PLUS SUR LA CAUSE (13/11/2026). Cette phrase
    // répond à un échec de COMPRÉHENSION : elle a parlé, l'écran n'a rien
    // saisi. Or `state === "error"` couvre AUSSI les échecs AVANT d'avoir
    // écouté : micro refusé ou occupé (« Micro introuvable ou déjà utilisé… »),
    // moteur absent (web : « La dictée n'est disponible que dans
    // l'application… »). Dans ces cas-là, « Je n'ai pas compris » est un
    // mensonge — elle n'a pas encore pu parler. Le message RÉEL porté par
    // `error` (le même que la carte d'erreur plus bas) prend sa place : une
    // seule vérité, écran et bulle. La phrase de Patrick reste le repli quand
    // l'échec est bien une phrase non comprise.
    : isError ? (error || "Je n'ai pas compris. Touche le micro et redis-moi.")
    : produitPreselectionne ? `Dis ce que tu as vendu de ${produitPreselectionne.nom}`
    : 'Dis-moi ce que tu vends';

  return (
    <section
      aria-label="Vendre à la voix"
      className="caisse-voice-guide"
      style={{ marginBottom: 'var(--caisse-esp-4)' }}
    >
      {/* LA QUESTION — écrite ET dite. Elle est écrite pour celle qui lit, et
          prononcée à l'arrivée pour celle qui ne lit pas : aucune information
          importante ne doit exister uniquement sous forme de texte.
          C'est le GRAND TITRE de la maquette (Inter semibold 28/34) : la seule
          question de l'écran, en plus gros que tout le reste. La marge
          question est posée sur une PASTILLE claire (.caisse-voice-question),
          détachée du fond de marché de la carte : à 390 px elle tient sur une
          ligne ; plus étroit, elle se coupe en deux lignes équilibrées
          (text-wrap: balance), jamais avec le « ? » orphelin. */}
      <h1 className="caisse-voice-question" style={{ font: 'var(--caisse-font-h1)', textWrap: 'balance' }}>
        {/* CAI-02 — LA QUESTION N'EST PLUS ÉCRITE DEUX FOIS. Elle vivait ici en
            dur ET dans le catalogue (`TATA_QUE_VENDRE`), qui est ce qui se DIT
            au montage. Deux copies d'une même phrase finissent toujours par
            diverger — et c'est par là que le vouvoiement a survécu à l'oral
            après avoir été vu à l'écran. Une seule source, désormais. */}
        {produitPreselectionne ? produitPreselectionne.nom : t('TATA_QUE_VENDRE')}
      </h1>

      <div className="caisse-voice-row">
        {/* LE MICRO. Énorme, orange, au centre, et PERMANENT : il ne rétrécit
            pas, ne se déplace pas et ne disparaît à aucun moment de la vente
            — ni panier vide, ni panier plein, ni pendant l'encaissement. Un
            micro visible est une instruction fonctionnelle, pas une
            décoration ; celui-ci est câblé à `handleMicClick` du moteur monté
            juste au-dessus. Le halo clair autour (maquette) est un disque
            orange à faible opacité : la même variable, aucune teinte dérivée
            écrite en dur. */}
        <div style={{ position: 'relative', width: MICRO_HALO, height: MICRO_HALO, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--caisse-orange-voix)', opacity: 0.18 }} />
          {(isRecording || isSpeaking) && [1, 2, 3].map(ring => (
            <motion.div key={ring} style={{ position: 'absolute', borderRadius: '50%', width: MICRO + ring * 12, height: MICRO + ring * 12, border: '2px solid var(--caisse-orange-voix)' }}
              animate={{ scale: [1, 1.14, 1], opacity: [0.5, 0, 0.5] }}
              transition={{ duration: 1.5, repeat: Infinity, delay: ring * 0.25, ease: 'easeOut' }} />
          ))}
          <motion.button
            type="button"
            onClick={toucherLeMicro}
            disabled={isLoading}
            aria-label={isRecording ? 'Appuie pour terminer' : 'Appuie pour parler'}
            whileTap={{ scale: 0.93 }}
            onTouchStart={() => { try { const AC = window.AudioContext || (window as any).webkitAudioContext; const a = new AC(); if (a.state === 'suspended') a.resume(); } catch (e) { void e; } }}
            animate={isRecording ? { scale: [1, 1.04, 1] } : { scale: 1 }}
            transition={{ duration: 0.9, repeat: isRecording ? Infinity : 0 }}
            style={{
              width: MICRO, height: MICRO, borderRadius: '50%', border: 'none', padding: 0,
              background: isRecording ? 'var(--caisse-alerte)' : 'var(--caisse-orange-voix)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: isLoading ? 'not-allowed' : 'pointer', position: 'relative', zIndex: 2,
              boxShadow: '0 8px 24px var(--caisse-sable)',
            }}>
            {isLoading ? (
              <motion.span animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }} style={{ display: 'flex' }}>
                <Loader size={MICRO_ICONE} color="white" />
              </motion.span>
            ) : isDone ? <CheckCircle size={MICRO_ICONE} color="white" />
              : isError ? <AlertCircle size={MICRO_ICONE} color="white" />
              : <Mic size={MICRO_ICONE} color="white" strokeWidth={2.25} />}
          </motion.button>
        </div>

        {/* Tata — le visage et la bulle, comme la maquette : l'avatar en haut
            à droite, la bulle dessous avec son haut-parleur. Le haut-parleur
            DIT ce que la bulle affiche : la bulle n'est pas une légende à lire. */}
        <div className="caisse-voice-tata-side">
          {/* Tata en portrait DÉTOURÉ (92 × 102), et non plus en pastille de
              48 px : à la taille d'une icône, une photo de visage n'est plus
              un visage. Pendant l'écoute, les anneaux disent qu'elle est
              présente — le même dessin que le médaillon de l'ouverture. */}
          <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
            {isRecording && <AnneauxEcoute teinte="var(--caisse-orange-voix)" rayon="32px" />}
            <img src={tataAccueil} alt="" aria-hidden="true" className="caisse-voice-tata"
              style={{ position: 'relative', zIndex: 1 }} />
          </span>
          <button type="button" onClick={() => speak(dernierePhraseRef.current || introLigne())}
            aria-label={dernierePhraseRef.current ? "Réécouter ce que Tantie a compris" : 'Réécouter la question'}
            className="caisse-voice-bubble"
            style={{ gap: 'var(--caisse-esp-2)', borderRadius: 'var(--caisse-rayon-4)', borderTopRightRadius: 'var(--caisse-rayon-1)', padding: 'var(--caisse-esp-2) var(--caisse-esp-3)', minHeight: 'var(--caisse-cible-tactile)' }}>
            <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: '50%', background: isRecording ? 'var(--caisse-orange-voix)' : 'var(--caisse-succes)', color: isRecording ? 'white' : 'var(--caisse-vert)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {isRecording ? <Equaliseur hauteur={18} largeur={3} /> : <Volume2 size={ICONE} />}
            </span>
            <span style={{ font: 'var(--caisse-font-texte)', fontWeight: 600, color: 'var(--encre)' }}>{bulle}</span>
          </button>
          {/* LE REPLI, SUR LA MÊME SURFACE (arbitrage n°3). Il n'envoie plus vers
              un autre écran : la saisie guidée s'ouvre ici, et les photos des
              produits sont déjà juste en dessous, dans la grille de cette page.
              SECONDAIRE (UI-03) : un lien discret sous la bulle, sans cadre —
              44 px de haut quand même, c'est un doigt qui le touche.

              CAI-08 — « TOUCHER LES PRODUITS », arbitrage de Patrick du 22/09.
              Ce bouton disait « Choisir à l'écran », et ses mots à lui :
              « j'ai mis deux heures à comprendre ce que ça voulait dire ».
              Deux fautes dans quatre mots. « Choisir » ne nomme aucun geste —
              on choisit avec la tête, pas avec la main. Et « à l'écran » ne
              distingue rien : la voix aussi part d'un bouton à l'écran.
              Surtout, l'accueil annonce DÉJÀ la caisse par « Parler ou toucher
              les produits » : le même geste avait deux langues, et une
              marchande qui ne lit pas se fait lire l'accueil, retient
              « toucher les produits », et ne le retrouvait nulle part.
              L'étiquette lue et le texte vu sont désormais LA MÊME phrase :
              deux libellés pour un bouton, c'est deux boutons pour qui ne voit
              pas la même chose que qui n'entend pas.

              CAI-10 — ET L'ICÔNE EST UN NOM, ELLE AUSSI. Elle est restée un
              CLAVIER après CAI-08 : la phrase disait « toucher », l'image
              disait « écrire », et le bouton ouvre une grille de photos où
              l'on n'écrit rien. Pour une marchande qui ne lit pas, l'icône
              n'accompagne pas le message — elle EST le message, et c'est le
              seul qu'elle reçoive. Une main, donc : le geste de son corps,
              celui que la phrase nomme déjà. */}
          <button type="button" onClick={() => setSaisieOuverte(v => !v)}
            aria-label="Toucher les produits"
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--caisse-esp-1)', minHeight: 'var(--caisse-cible-tactile)', background: saisieOuverte ? 'var(--caisse-orange-voix)' : 'transparent', border: 'none', borderRadius: 'var(--caisse-rayon-3)', padding: '0 var(--caisse-esp-2)', cursor: 'pointer', fontFamily: 'inherit' }}>
            <Hand size={20} color={saisieOuverte ? 'white' : 'var(--caisse-gris-texte)'} />
            <span style={{ font: 'var(--caisse-font-legende)', fontSize: 14, lineHeight: '18px', fontWeight: 600, color: saisieOuverte ? 'white' : 'var(--caisse-gris-texte)', textDecoration: 'underline', textUnderlineOffset: 3 }}>Toucher les produits</span>
          </button>
        </div>
      </div>

      {/* CE QUE TATA A COMPRIS — visible, et déjà dit par le moteur. Le chip
          vert « J'ai compris : … » de la maquette. */}
      {/* VOX-01 — CE QUE CETTE BULLE A LE DROIT DE DIRE.
          Elle affichait la TRANSCRIPTION BRUTE sous un « J'ai compris », et
          Patrick y a lu six lignes de sa propre voix pendant qu'aucune vente
          ne partait. Deux fautes en une : « compris » voulait dire
          « entendu », et la sortie de la machine passait pour de l'interface.
          La règle vit dans services/ecouteCaisse — pure, et tenue par un test
          qui vérifie que la phrase entendue ne ressort JAMAIS d'ici. */}
      {vueEcoute.type === 'compris' && (
        <div style={{ marginTop: 'var(--caisse-esp-3)', background: 'var(--caisse-succes)', borderRadius: 'var(--caisse-rayon-4)', padding: 'var(--caisse-esp-2) var(--caisse-esp-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--caisse-esp-2)' }}>
          <CheckCircle size={ICONE} color="var(--caisse-vert)" style={{ flexShrink: 0 }} />
          <span style={{ font: 'var(--caisse-font-texte)', fontWeight: 600, color: 'var(--encre)' }}>J'ai compris : {vueEcoute.libelle}</span>
        </div>
      )}
      {vueEcoute.type === 'incompris' && (
        <div role="status" style={{ marginTop: 'var(--caisse-esp-3)', background: 'var(--caisse-sable)', borderRadius: 'var(--caisse-rayon-4)', padding: 'var(--caisse-esp-2) var(--caisse-esp-3)', textAlign: 'center' }}>
          <span style={{ font: 'var(--caisse-font-texte)', fontWeight: 600, color: 'var(--encre)' }}>Je n’ai pas compris. Redis-moi.</span>
        </div>
      )}
      {isError && error && (
        <div role="alert" style={{ marginTop: 'var(--caisse-esp-3)', background: 'white', border: '1px solid var(--caisse-alerte)', borderRadius: 'var(--caisse-rayon-4)', padding: 'var(--caisse-esp-2) var(--caisse-esp-3)' }}>
          <p style={{ font: 'var(--caisse-font-texte)', fontWeight: 600, color: 'var(--caisse-alerte)', margin: 0 }}>{error}</p>
        </div>
      )}
      {/* L'ÉCHEC DE LA DICTÉE NAVIGATEUR, MÊME CARTE QUE CELLE DU MOTEUR — le
          marché affiche cette phrase au même endroit ; la caisse la dit déjà
          (direEtRetenir), elle doit aussi s'ÉCRIRE pour celle qui lit. Une
          seule charte (caisseCharte.test.mts) : que des jetons, aucune couleur
          en dur. */}
      {erreurMicro && !isError && (
        <div role="alert" style={{ marginTop: 'var(--caisse-esp-3)', background: 'white', border: '1px solid var(--caisse-alerte)', borderRadius: 'var(--caisse-rayon-4)', padding: 'var(--caisse-esp-2) var(--caisse-esp-3)' }}>
          <p style={{ font: 'var(--caisse-font-texte)', fontWeight: 600, color: 'var(--caisse-alerte)', margin: 0 }}>{erreurMicro}</p>
        </div>
      )}

      {/* « Dis "encaisser" quand elle paie » — le rappel de la maquette
          (A3, terrain PIE 07/10 : « pour terminer » ne disait pas QUAND), dès
          qu'il y a quelque chose à encaisser. Lecture seule du panier : ce
          composant ne décide rien de l'argent, il rappelle le mot qui le fait
          relire par la caisse (lot C). */}
      {cart.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 'var(--caisse-esp-1)' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--caisse-esp-2)', background: 'var(--caisse-ivoire)', border: '1px solid var(--commerce-line)', borderRadius: 'var(--caisse-rayon-3)', padding: 'var(--caisse-esp-1) var(--caisse-esp-3)', font: 'var(--caisse-font-texte)', color: 'var(--encre)' }}>
            <AudioLines size={ICONE} color="var(--caisse-vert)" aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>Dis <strong>« encaisser »</strong> quand elle paie</span>
          </div>
        </div>
      )}

      {/* Confirmation d'une action qui n'est PAS une vente (une dépense, par
          exemple) : « vendre » ne passe jamais par ici (bypass). */}
      <AnimatePresence>
        {isConfirming && pendingResponse && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            style={{ marginTop: 'var(--caisse-esp-3)', background: 'white', border: '2px solid var(--caisse-orange-voix)', borderRadius: 'var(--caisse-rayon-4)', padding: 'var(--caisse-esp-4)' }}>
            <p style={{ font: 'var(--caisse-font-texte)', fontWeight: 600, color: 'var(--encre)', marginBottom: 'var(--caisse-esp-3)' }}>{pendingResponse.response || pendingResponse.reponse}</p>
            <div style={{ display: 'flex', gap: 'var(--caisse-esp-2)' }}>
              <button type="button" onClick={cancelAction}
                style={{ flex: 1, minHeight: 'var(--caisse-cible-tactile)', padding: 'var(--caisse-esp-3) 0', borderRadius: 'var(--caisse-rayon-3)', font: 'var(--caisse-font-bouton)', border: '2px solid var(--caisse-orange-voix)', color: 'var(--caisse-orange-voix)', background: 'white', cursor: 'pointer', fontFamily: 'inherit' }}>Non</button>
              <button type="button" onClick={confirmAction}
                style={{ flex: 1, minHeight: 'var(--caisse-cible-tactile)', padding: 'var(--caisse-esp-3) 0', borderRadius: 'var(--caisse-rayon-3)', font: 'var(--caisse-font-bouton)', color: 'white', background: 'var(--caisse-orange-voix)', cursor: 'pointer', border: 'none', fontFamily: 'inherit' }}>Oui</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* « J'ajoute ce produit à ta boutique ? » */}
      <AnimatePresence>
        {propositionProduit && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            style={{ marginTop: 'var(--caisse-esp-3)', background: 'white', border: '2px solid var(--caisse-orange-voix)', borderRadius: 'var(--caisse-rayon-4)', padding: 'var(--caisse-esp-4)' }}>
            <p style={{ font: 'var(--caisse-font-texte)', fontWeight: 600, color: 'var(--encre)', marginBottom: 'var(--caisse-esp-3)' }}>
              J'ajoute « {propositionProduit.nom} » à ta boutique à {propositionProduit.prix.toLocaleString('fr-FR')} F ?
            </p>
            <div style={{ display: 'flex', gap: 'var(--caisse-esp-2)' }}>
              <button type="button" onClick={refuserCreation} disabled={creationEnCours}
                style={{ flex: 1, minHeight: 'var(--caisse-cible-tactile)', padding: 'var(--caisse-esp-3) 0', borderRadius: 'var(--caisse-rayon-3)', font: 'var(--caisse-font-bouton)', border: '2px solid var(--caisse-orange-voix)', color: 'var(--caisse-orange-voix)', background: 'white', cursor: 'pointer', fontFamily: 'inherit' }}>Non</button>
              <button type="button" onClick={accepterCreation} disabled={creationEnCours}
                style={{ flex: 1, minHeight: 'var(--caisse-cible-tactile)', padding: 'var(--caisse-esp-3) 0', borderRadius: 'var(--caisse-rayon-3)', font: 'var(--caisse-font-bouton)', color: 'white', background: creationEnCours ? 'var(--caisse-gris-texte)' : 'var(--caisse-orange-voix)', cursor: creationEnCours ? 'wait' : 'pointer', border: 'none', fontFamily: 'inherit' }}>
                {creationEnCours ? 'Un instant…' : 'Oui, ajoute'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* VOX-02 — UNE SORTIE EXISTE DÈS QUE L'ÉCRAN ATTEND QUELQUE CHOSE.
          Elle ne s'affichait que si `isDone || isError` : deux états sur sept.
          Partout ailleurs, aucun geste ne remettait l'écran à zéro — et avec un
          micro inerte en `confirming`, l'écran était mort. Patrick, 23/09 :
          « Je dois sortir mais il n'y a pas de vrai bouton pour sortir. » */}
      {sortieVisible(state as EtatVoix, !!response) && (
        <button type="button" onClick={reset}
          style={{ width: '100%', marginTop: 'var(--caisse-esp-3)', minHeight: 'var(--caisse-cible-tactile)', padding: 'var(--caisse-esp-3) 0', borderRadius: 'var(--caisse-rayon-4)', font: 'var(--caisse-font-bouton)', color: 'white', background: 'var(--caisse-orange-voix)', cursor: 'pointer', border: 'none', fontFamily: 'inherit' }}>
          Parler encore à Tantie
        </button>
      )}

      {saisieOuverte && (
        <div style={{ marginTop: 'var(--caisse-esp-3)' }}>
          {ligneVocale ? (
            <ConfirmationLigne
              ligne={ligneVocale}
              onLigneChange={setLigneVocale}
              onAnnuler={() => { setLigneVocale(null); setSaisieOuverte(false); oublierLigneVocale(); }}
              onConfirmer={ajouterLigneAuPanier}
              onPretAConfirmer={() => {
                traceEcoute('debut', 'MicroVenteCaisse', { raison: 'confirmation_ligne_dite' });
                if (navigateurReconnaissance) ecouterMarche();
                else void startRecording();
              }}
            />
          ) : <SaisieGuidee
            etal={products}
            onValider={ajouterLigneAuPanier}
            apparier={(nom) => {
              const p = apparierProduit(nom, products);
              return p ? { produitId: p.id, nomCatalogue: p.nom, prixCatalogue: p.prix ?? null, unite: p.unite || 'unité' } : null;
            }}
            initialProduit={produitPreselectionne?.nom}
            initialPrix={produitPreselectionne?.prix}
          />}
        </div>
      )}
    </section>
  );
}
