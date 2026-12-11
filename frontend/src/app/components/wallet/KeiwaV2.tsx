/**
 * KEIWA — portefeuille V2, proposition « un portefeuille qui rassure ».
 *
 * La maquette appliquée : un solde disponible qui se lit d'emblée, les
 * gestes essentiels en une touche (envoyer, recharger, retirer, tout
 * voir), les mouvements entrants/sortants reconnaissables au premier
 * coup d'œil, et chaque geste irréversible isolé derrière une RELECTURE
 * puis le PIN — jamais l'inverse. La recharge garde un état d'attente
 * explicite tant que l'opérateur n'a pas confirmé ; l'épargne (Banque)
 * reste séparée de la caisse ; la carte est virtuelle et verrouillable ;
 * le QR identifie sans jamais montrer le solde ; le scanner prépare le
 * paiement sans l'exécuter.
 *
 * Deux modes :
 *   · `demo` (aperçu `/apercu-keiwa` et captures) : données de la
 *     maquette (Awa Kouassi, 42 500 F), actions simulées, aucun réseau,
 *     aucun micro ouvert — l'écoute est simulée ;
 *   · réel (routes `keiwa`) : solde et mouvements du serveur
 *     (WalletContext), destinataire recherché par numéro, transfert
 *     compte-à-compte avec clé d'idempotence, PIN vérifié côté serveur,
 *     recharge et retrait mobile money via l'opérateur (B-Pay) avec
 *     confirmation explicite.
 *
 * La voix de Tantie (Web Speech API, voir useKeiwaVoix) écoute sur
 * chaque écran : « Combien j'ai ? », « Vingt-cinq mille francs »,
 * « Un deux trois quatre, puis valide »…
 *
 * L'accès aux parcours Keiwa reste soumis à la garde modules hors
 * pilote (config/modulesPilote.ts) : ce fichier ne change rien à cette
 * politique, il remplace seulement l'écran du hub.
 */
import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router';
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpRight, Check, ChevronLeft, ChevronRight,
  Clock3, CreditCard, Delete, Eye, Filter, HelpCircle,
  EyeOff, List, Lock, Mic, Phone, Plus, Receipt, ScanLine, Send, ShieldCheck, Target,
  User, Volume2, Wallet as IconeWallet,
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useUser } from '../../contexts/UserContext';
import { useWallet } from '../../contexts/WalletContext';
import { definirPin, verifierPin } from '../../services/api/auth-api';
import {
  rechargerViaBpay, rechercherDestinataire, retraitViaBpay, transfererVersCompte,
  verifierStatutBpay,
} from '../../services/api/wallets-api';
import tataAccueil from '../../../assets/redesign/tata-accueil.webp';
import { useKeiwaVoix } from './useKeiwaVoix';
import { ScannerKeiwa } from './ScannerKeiwa';
import { VerrouCaisseKeiwa } from './VerrouCaisseKeiwa';
import { ECRANS_KEIWA, EXEMPLES_VOIX, interpreterCommande, type ActionKeiwa, type EcranKeiwa } from './keiwaVoix';
import {
  CARTE_DEMO, ENVOI_DEMO, EPARGNE_DEMO, FOURNISSEURS_MOBILE, LIBELLES_TYPE, MOUVEMENTS_DEMO,
  MOUVEMENTS_HISTO_DEMO, PROFIL_DEMO, RECHARGE_DEMO, SOLDE_KEIWA_DEMO, BARRES_MOIS,
  formatDateMouvement, formatFcfa, formatTelephone, type MouvementKeiwa,
} from './keiwa-demo';
import './keiwa-v2.css';

/** Navigateur avec partage natif éventuel (fichiers ou texte). */
type NavigateurAvecPartage = Navigator & {
  share?: (donnees: { title?: string; text?: string; files?: File[] }) => Promise<void>;
};

const dormir = (ms: number) => new Promise<void>((resolu) => { window.setTimeout(resolu, ms); });

// ── Petits composants sans état (lignes, champs, clavier) ──────────────────

function LigneMouvement({ mouvement }: { mouvement: MouvementKeiwa }) {
  const entree = mouvement.sens === 'entree';
  const enAttente = mouvement.statut === 'attente';
  return (
    <div className={`kw2-mouvement${enAttente ? ' kw2-mouvement--attente' : ''}`}>
      <span className="kw2-icn" aria-hidden="true">
        {enAttente ? <Clock3 /> : entree ? <ArrowDownToLine /> : <ArrowUpRight />}
      </span>
      <div>
        <b>{mouvement.libelle}</b>
        <span>{enAttente ? "En attente de l'opérateur…" : mouvement.detail}</span>
      </div>
      <strong className={`kw2-montant kw2-montant--${entree ? 'entree' : 'sortie'}${enAttente ? ' kw2-montant--attente' : ''}`}>
        {entree ? '+' : '−'}{formatFcfa(mouvement.montant)}
      </strong>
    </div>
  );
}

function LigneLien({ icone, titre, sous, onClick }: {
  icone: React.ReactNode; titre: string; sous: string; onClick: () => void;
}) {
  return (
    <button type="button" className="kw2-mouvement kw2-mouvement--lien" onClick={onClick}>
      <span className="kw2-icn" aria-hidden="true">{icone}</span>
      <div>
        <b>{titre}</b>
        <span>{sous}</span>
      </div>
      <strong className="kw2-montant kw2-montant--chevron"><ChevronRight size={14} /></strong>
    </button>
  );
}

function PointsPin({ pin }: { pin: string }) {
  return (
    <div className="kw2-pin" role="img" aria-label={`${pin.length} chiffre${pin.length > 1 ? 's' : ''} saisi${pin.length > 1 ? 's' : ''}`}>
      {[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}
    </div>
  );
}

function ClavierPin({ onTouche }: { onTouche: (touche: string) => void }) {
  const touches = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'retour', '0', 'ok'];
  return (
    <div className="kw2-clavier">
      {touches.map((touche) => (
        <button
          key={touche}
          type="button"
          onClick={() => onTouche(touche)}
          aria-label={touche === 'retour' ? 'Effacer le dernier chiffre' : touche === 'ok' ? 'Valider le PIN' : touche}
        >
          {touche === 'retour' ? <Delete /> : touche === 'ok' ? <Check /> : touche}
        </button>
      ))}
    </div>
  );
}

function RadioLigne({ actif, titre, sous, onClick }: {
  actif: boolean; titre: string; sous: string; onClick: () => void;
}) {
  return (
    <button type="button" className={`kw2-radio${actif ? ' kw2-radio--actif' : ''}`} aria-pressed={actif} onClick={onClick}>
      <i aria-hidden="true" />
      <span>
        <b>{titre}</b>
        <span>{sous}</span>
      </span>
    </button>
  );
}

function ChampLigne({ icone, etiquette, valeur, modifiable, onChange }: {
  icone?: React.ReactNode; etiquette: string; valeur: string;
  modifiable?: boolean; onChange?: (valeur: string) => void;
}) {
  return (
    <label className="kw2-champ">
      {icone}
      <span>{etiquette}</span>
      {modifiable ? (
        <input
          value={valeur}
          onChange={(e) => onChange?.(e.target.value)}
          inputMode={/montant/i.test(etiquette) ? 'numeric' : 'text'}
          placeholder="—"
          aria-label={etiquette}
        />
      ) : (
        <strong>{valeur}</strong>
      )}
    </label>
  );
}

function BarreNav({ actif, choisir }: {
  actif: 'keiwa' | 'transferts' | 'paiements';
  choisir: (choix: 'keiwa' | 'transferts' | 'paiements' | 'moi') => void;
}) {
  const items: Array<{ id: 'keiwa' | 'transferts' | 'paiements' | 'moi'; icone: React.ReactNode; label: string }> = [
    { id: 'keiwa', icone: <IconeWallet />, label: 'Keiwa' },
    { id: 'transferts', icone: <ArrowLeftRight />, label: 'Transferts' },
    { id: 'paiements', icone: <ScanLine />, label: 'Paiements' },
    { id: 'moi', icone: <User />, label: 'Moi' },
  ];
  return (
    <nav className="kw2-bas" aria-label="Navigation Keiwa">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`kw2-nav${actif === item.id ? ' kw2-nav--actif' : ''}`}
          onClick={() => choisir(item.id)}
          aria-current={actif === item.id ? 'page' : undefined}
        >
          <i aria-hidden="true">{item.icone}</i>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

// ── Le portefeuille ────────────────────────────────────────────────────────

function KeiwaV2Base({ demo = false }: { demo?: boolean }) {
  // Paramètres d'aperçu (captures) : ?ecran=…&voix=ecoute|dire&dit=…
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const ecranParam = params.get('ecran') ?? '';
  const ecranInitial: EcranKeiwa = demo && (ECRANS_KEIWA as readonly string[]).includes(ecranParam)
    ? (ecranParam as EcranKeiwa)
    : 'accueil';
  const voixParam = demo ? params.get('voix') : null;
  const ditInitial = demo ? (params.get('dit') ?? '') : '';
  const voixDire = voixParam === 'dire';
  const actionInitiale = useMemo(() => {
    if (!voixDire) return null;
    return interpreterCommande(ditInitial || EXEMPLES_VOIX[ecranInitial], ecranInitial);
    // valeurs d'aperçu figées à l'ouverture : volontairement sans dépendances
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const montantInitial = (ecran: EcranKeiwa, defaut: number): number => {
    if (actionInitiale && actionInitiale.genre === 'montant' && ecranInitial === ecran) return actionInitiale.montant;
    return defaut;
  };

  const navigate = useNavigate();
  const { user } = useUser();
  const wallet = useWallet();

  const [ecran, setEcran] = useState<EcranKeiwa>(ecranInitial);
  const [soldeVisible, setSoldeVisible] = useState(true);
  const [soldeDemo, setSoldeDemo] = useState(SOLDE_KEIWA_DEMO);
  const [mouvementsAccueil, setMouvementsAccueil] = useState(MOUVEMENTS_DEMO);
  const [mouvements, setMouvements] = useState(MOUVEMENTS_HISTO_DEMO);
  const [filtre, setFiltre] = useState<'tous' | 'entrees' | 'sorties'>('tous');
  const [periode, setPeriode] = useState<'mois' | 'tout'>('mois');
  const [epargne, setEpargne] = useState(EPARGNE_DEMO.solde);
  const [objectif, setObjectif] = useState({ montant: EPARGNE_DEMO.objectif, libelle: EPARGNE_DEMO.libelle });
  const [banqueVue, setBanqueVue] = useState<'repos' | 'mettre' | 'retirer' | 'objectif'>('repos');
  const [banqueMontant, setBanqueMontant] = useState('');

  const [recharge, setRecharge] = useState(() => ({
    source: 'mobile' as 'mobile' | 'compte',
    fournisseur: 'orange' as (typeof FOURNISSEURS_MOBILE)[number]['id'],
    montant: String(montantInitial('recharger', RECHARGE_DEMO)),
  }));
  const [retrait, setRetrait] = useState(() => ({
    fournisseur: 'orange' as (typeof FOURNISSEURS_MOBILE)[number]['id'],
    montant: String(montantInitial('retirer', 5000)),
    telephone: formatTelephone(demo ? PROFIL_DEMO.telephone : (user?.telephone ?? '')),
  }));
  const [attente, setAttente] = useState<MouvementKeiwa | null>(null);

  const [envoi, setEnvoi] = useState(() => ({
    telephone: ENVOI_DEMO.telephone,
    nom: ENVOI_DEMO.destinataire,
    montant: String(montantInitial('envoyer', ENVOI_DEMO.montant)),
    motif: ENVOI_DEMO.motif,
    destinataireId: 'demo-michelle',
  }));
  const [chercheDestinataire, setChercheDestinataire] = useState(false);
  const idempotence = useRef(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `kw2-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
  );

  const [pin, setPin] = useState(() => {
    if (actionInitiale && actionInitiale.genre === 'pin' && ecranInitial === 'relecture') return actionInitiale.pin;
    return '';
  });
  const [pinErreur, setPinErreur] = useState('');
  const [pinOccupe, setPinOccupe] = useState(false);
  const [premierPin, setPremierPin] = useState('');
  const [activationEtape, setActivationEtape] = useState<'intro' | 'pin' | 'confirme'>('intro');
  const [reussite, setReussite] = useState<{ montant: number; destinataire: string; reference: string } | null>(null);

  const [reception, setReception] = useState(() => {
    const choix = actionInitiale && actionInitiale.genre === 'choix' ? actionInitiale.valeur : 'montant';
    return { choix, montant: String(montantInitial('reception-qr', 10000)) };
  });
  const [carteVerrouillee, setCarteVerrouillee] = useState(false);
  const [toast, setToast] = useState<{ texte: string; type: 'ok' | 'info' } | null>(null);
  const toastMinuteur = useRef<number | null>(null);
  const [messageVoix, setMessageVoix] = useState(voixDire ? (ditInitial || EXEMPLES_VOIX[ecranInitial]) : '');
  // ── LE VERROU DE CAISSE (retour terrain, 12/12/2026) ────────────────────
  // « On a plus le verrou, remets-le » : dépenser depuis Keiwa (envoyer,
  // retirer, payer au scanner) exige une journée OUVERTE. Le geste demandé
  // est MIS EN ATTENTE ici ; `VerrouCaisseKeiwa` porte la porte (ouverture
  // vocale du fond, comptage à la main) et le rejoue dès qu'elle est ouverte.
  const [actionVerrou, setActionVerrou] = useState<(() => void) | null>(null);
  const demarrerDepense = (action: () => void) => {
    if (demo) { action(); return; }
    setActionVerrou(() => action);
  };

  // ── Données dérivées (réel : serveur ; démo : maquette) ─────────────────

  const profil = demo
    ? PROFIL_DEMO
    : { prenoms: user?.prenoms ?? '', nom: user?.nom ?? '', telephone: user?.telephone ?? '' };
  const nomComplet = `${profil.prenoms} ${profil.nom}`.trim() || 'Keiwa';
  const telephoneAffiche = formatTelephone(profil.telephone);
  const montantEnvoi = parseInt(envoi.montant, 10) || 0;
  const soldeAffiche = demo ? soldeDemo : wallet.getAvailableBalance();

  const mouvementsReels = useMemo<MouvementKeiwa[]>(() => {
    return wallet.transactions.map((tx) => {
      const type = LIBELLES_TYPE[String(tx.type)] ?? { libelle: 'Mouvement', entree: tx.amount >= 0 };
      const statut = String(tx.status ?? '').toLowerCase();
      return {
        id: tx.id,
        libelle: type.libelle,
        detail: tx.description || `${formatDateMouvement(tx.createdAt, true)} · confirmé`,
        montant: Math.abs(tx.amount),
        sens: type.entree ? ('entree' as const) : ('sortie' as const),
        statut: statut.includes('attente') || statut.includes('pending') ? ('attente' as const) : ('confirme' as const),
      };
    });
  }, [wallet.transactions]);

  const mouvementsAffiches = demo ? mouvements : mouvementsReels;
  const listeFiltree = mouvementsAffiches.filter((m) =>
    filtre === 'tous' ? true : filtre === 'entrees' ? m.sens === 'entree' : m.sens === 'sortie');

  const barresSemaine = useMemo(() => {
    if (demo) return BARRES_MOIS;
    const sommes = [0, 0, 0, 0, 0, 0, 0];
    const aujourdhui = new Date();
    aujourdhui.setHours(23, 59, 59, 999);
    for (const tx of wallet.transactions) {
      const moment = new Date(tx.createdAt ?? '');
      if (Number.isNaN(moment.getTime())) continue;
      const jours = Math.floor((aujourdhui.getTime() - moment.getTime()) / 86_400_000);
      if (jours >= 0 && jours < 7) sommes[6 - jours] += Math.abs(tx.amount);
    }
    const max = Math.max(1, ...sommes);
    return sommes.map((somme) => Math.max(8, Math.round((somme / max) * 100)));
  }, [demo, wallet.transactions]);

  // ── Toasts et retour ────────────────────────────────────────────────────

  const direToast = (texte: string, type: 'ok' | 'info' = 'ok') => {
    if (toastMinuteur.current !== null) window.clearTimeout(toastMinuteur.current);
    setToast({ texte, type });
    toastMinuteur.current = window.setTimeout(() => setToast(null), 3400);
  };

  const retourMoi = () => {
    if (demo) { direToast('Retour au profil — mode aperçu.', 'info'); return; }
    navigate(-1);
  };

  const choisirNav = (choix: 'keiwa' | 'transferts' | 'paiements' | 'moi') => {
    if (choix === 'moi') { retourMoi(); return; }
    // Envoyer et payer passent par le verrou de caisse ; revenir à l'accueil, non.
    if (choix === 'transferts') { demarrerDepense(() => setEcran('envoyer')); return; }
    if (choix === 'paiements') { demarrerDepense(() => setEcran('scanner')); return; }
    setEcran('accueil');
  };

  // ── « ÉCOUTER » : UNE CONSIGNE PARLÉE, PAS UN MICRO (retour terrain 12/12) ─
  // Le bouton portait une icône haut-parleur et le mot « Écouter », mais son
  // geste ouvrait le MICRO — la marchande demandait la consigne et se
  // retrouvait écoutée. La consigne se DIT (l'audioManager porte la voix sur
  // l'APK) ; le micro reste le geste explicite de la bulle de Tantie.
  const direConsigneAccueil = () => {
    arreter();
    parler([
      'Bienvenue dans ton Keiwa.',
      soldeVisible ? `Tu as ${formatFcfa(soldeAffiche)} disponibles.` : 'Ton solde est masqué.',
      'Tu peux envoyer de l\u2019argent, payer avec ton QR, recharger, ou retirer.',
    ].join(' '));
  };

  // ── LE QR LU PAR LE SCANNER PRÉPARE LE PAIEMENT, SANS L'EXÉCUTER ──────
  // Le QR Keiwa porte { keiwa, nom, tel } en JSON : on préremplit l'envoi et
  // la marchande VÉRIFIE le nom et le montant avant de partir. Toute autre
  // valeur (URL, texte) est montrée telle quelle — on n'invente rien.
  const qrReconnu = (valeur: string) => {
    setMessageVoix(valeur);
    try {
      const data = JSON.parse(valeur) as { keiwa?: boolean; nom?: string; tel?: string };
      if (data?.keiwa && data?.tel) {
        const tel = String(data.tel).replace(/\D/g, '').slice(-10);
        setEnvoi((e) => ({ ...e, telephone: tel, nom: String(data.nom || '').trim() || e.nom, destinataireId: '' }));
        direToast(`QR de ${String(data.nom || 'ce Keiwa').trim()} lu. Vérifie le montant avant d'envoyer.`);
        setEcran('envoyer');
        return;
      }
    } catch { /* pas du JSON : URL ou texte — montré tel quel, rien d'inventé */ }
    const raccourci = valeur.length > 48 ? `${valeur.slice(0, 45)}…` : valeur;
    direToast(`QR lu : ${raccourci}`, 'info');
  };

  // ── Envoi : relecture puis PIN, jamais l'inverse ────────────────────────

  const verifierTransfert = async () => {
    const tel = envoi.telephone.replace(/\D/g, '').slice(-10);
    if (tel.length !== 10) { direToast('Complète le numéro à 10 chiffres.', 'info'); return; }
    if (montantEnvoi <= 0) { direToast('Indique le montant à envoyer.', 'info'); return; }
    if (montantEnvoi > soldeAffiche) { direToast('Montant supérieur à ton solde disponible.', 'info'); return; }
    if (demo) { setPin(''); setPinErreur(''); setEcran('relecture'); return; }
    setChercheDestinataire(true);
    try {
      const destinataire = await rechercherDestinataire(tel);
      setEnvoi((e) => ({
        ...e,
        nom: `${destinataire.prenom} ${destinataire.nom}`.trim() || e.nom,
        destinataireId: destinataire.id,
      }));
      setPin(''); setPinErreur(''); setEcran('relecture');
    } catch {
      direToast('Aucun compte Keiwa à ce numéro.', 'info');
    } finally {
      setChercheDestinataire(false);
    }
  };

  const terminerEnvoi = (reference: string, soldeApres: number) => {
    setReussite({ montant: montantEnvoi, destinataire: envoi.nom, reference });
    setEcran('reussi');
    if (demo) {
      setSoldeDemo(soldeApres);
      const confirme: MouvementKeiwa = {
        id: `env-${Date.now()}`,
        libelle: `Transfert à ${envoi.nom.split(' ')[0]}`,
        detail: "Aujourd'hui · confirmé",
        montant: montantEnvoi,
        sens: 'sortie',
        statut: 'confirme',
      };
      setMouvementsAccueil((m) => [confirme, ...m].slice(0, 3));
      setMouvements((m) => [confirme, ...m]);
    }
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) idempotence.current = crypto.randomUUID();
    setPin('');
    direToast('Transfert confirmé.');
    parler(`${formatFcfa(montantEnvoi)} envoyés à ${envoi.nom}.`);
  };

  const validerPin = async (pinPropre?: string) => {
    const code = pinPropre ?? pin;
    if (code.length < 4 || pinOccupe) return;
    setPinOccupe(true);
    setPinErreur('');
    try {
      if (demo) {
        await dormir(500);
        terminerEnvoi('JU-KEW-2481', soldeDemo - montantEnvoi);
        return;
      }
      const reponse = await verifierPin(code);
      if (reponse.etat !== 'ok') {
        setPinErreur('message' in reponse && reponse.message ? reponse.message : 'Vérification impossible. Réessaie.');
        setPin('');
        return;
      }
      if (reponse.valeur !== true) {
        setPinErreur('Ce PIN ne correspond pas. Réessaie.');
        setPin('');
        return;
      }
      const resultat = await transfererVersCompte({
        destinataireUserId: envoi.destinataireId,
        montant: montantEnvoi,
        note: envoi.motif || undefined,
        idempotencyKey: idempotence.current,
      });
      if (!resultat.success && !resultat.dejaTraite) throw new Error('Le transfert n’a pas abouti.');
      await wallet.refreshKeiwa();
      terminerEnvoi(resultat.reference, resultat.solde ?? (soldeAffiche - montantEnvoi));
    } catch (erreur) {
      setPinErreur(erreur instanceof Error && erreur.message ? erreur.message : 'Envoi impossible pour le moment. Réessaie.');
      setPin('');
    } finally {
      setPinOccupe(false);
    }
  };

  const touchePin = (touche: string) => {
    setPinErreur('');
    if (touche === 'retour') { setPin((p) => p.slice(0, -1)); return; }
    if (touche === 'ok') {
      if (ecran === 'activation') void validerPinActivation();
      else void validerPin();
      return;
    }
    const nouveau = pin.length >= 4 ? pin : pin + touche;
    setPin(nouveau);
    if (nouveau.length === 4) {
      // Le quatrième chiffre lance la vérification (ou l'étape suivante).
      window.setTimeout(() => {
        if (ecran === 'activation') void validerPinActivation(nouveau);
        else void validerPin(nouveau);
      }, 180);
    }
  };

  // ── Activation : choisir son PIN, puis le confirmer ─────────────────────

  const commencerActivation = () => {
    setActivationEtape('pin');
    setPremierPin('');
    setPin('');
    setPinErreur('');
  };

  const validerPinActivation = async (pinPropre?: string) => {
    const code = pinPropre ?? pin;
    if (code.length < 4 || pinOccupe) return;
    if (activationEtape === 'pin' || activationEtape === 'intro') {
      setPremierPin(code);
      setPin('');
      setActivationEtape('confirme');
      return;
    }
    if (code !== premierPin) {
      setPinErreur('Les deux PIN sont différents. Recommence.');
      setPin('');
      setPremierPin('');
      setActivationEtape('pin');
      return;
    }
    setPinOccupe(true);
    try {
      if (!demo) {
        const reponse = await definirPin(code);
        if (reponse.etat !== 'ok') {
          setPinErreur('message' in reponse && reponse.message ? reponse.message : 'Activation impossible. Réessaie.');
          return;
        }
      }
      await dormir(400);
      await wallet.refreshKeiwa();
      setActivationEtape('intro');
      setEcran('accueil');
      setPin('');
      setPremierPin('');
      direToast('Keiwa activé. Ton PIN reste secret.');
      parler('Ton Keiwa est activé. Ton PIN reste secret.');
    } finally {
      setPinOccupe(false);
    }
  };

  // ── Recharge et retrait : l'opérateur confirme, pas l'écran ──────────────

  const confirmerRecharge = async () => {
    const montant = parseInt(recharge.montant, 10) || 0;
    if (montant < 200) { direToast('Montant minimum : 200 F.', 'info'); return; }
    if (recharge.source === 'compte') {
      setEcran('qr');
      direToast('Montre ton QR : le proche scanne puis envoie.', 'info');
      return;
    }
    const fournisseurNom = FOURNISSEURS_MOBILE.find((f) => f.id === recharge.fournisseur)?.nom ?? 'Mobile money';
    const enAttente: MouvementKeiwa = {
      id: `att-${Date.now()}`,
      libelle: `Recharge ${fournisseurNom}`,
      detail: "En attente de l'opérateur",
      montant,
      sens: 'entree',
      statut: 'attente',
    };
    if (demo) {
      setAttente(enAttente);
      setEcran('accueil');
      direToast("Recharge envoyée à l'opérateur. En attente de confirmation…", 'info');
      window.setTimeout(() => {
        setAttente(null);
        setSoldeDemo((s) => s + montant);
        const confirme: MouvementKeiwa = {
          ...enAttente,
          id: `rec-${Date.now()}`,
          statut: 'confirme',
          detail: "Aujourd'hui · confirmée",
        };
        setMouvementsAccueil((m) => [confirme, ...m].slice(0, 3));
        setMouvements((m) => [confirme, ...m]);
        direToast('Recharge confirmée par l’opérateur.');
        parler(`Recharge de ${formatFcfa(montant)} confirmée.`);
      }, 5000);
      return;
    }
    try {
      const tel = (profil.telephone || '').replace(/\D/g, '').slice(-10);
      if (tel.length !== 10) { direToast('Complète ton numéro mobile money dans ton profil.', 'info'); return; }
      const demarrage = await rechargerViaBpay({ provider: recharge.fournisseur, montant, telephone: tel });
      setAttente(enAttente);
      setEcran('accueil');
      direToast("Recharge initiée : suis la confirmation de l'opérateur.", 'info');
      for (let i = 0; i < 3; i++) {
        await dormir(4000);
        try {
          const statut = await verifierStatutBpay(demarrage.payToken);
          if (['confirmed', 'success', 'succes'].includes(String(statut.statut).toLowerCase())) {
            setAttente(null);
            await wallet.refreshKeiwa();
            direToast('Recharge confirmée.');
            parler('Recharge confirmée.');
            return;
          }
        } catch { /* nouvelle tentative */ }
      }
      direToast("Toujours en attente : le mouvement sera confirmé dès le retour de l'opérateur.", 'info');
    } catch (erreur) {
      setAttente(null);
      direToast(erreur instanceof Error ? erreur.message : 'Recharge impossible pour le moment.', 'info');
    }
  };

  const confirmerRetrait = async () => {
    const montant = parseInt(retrait.montant, 10) || 0;
    if (montant < 200) { direToast('Montant minimum : 200 F.', 'info'); return; }
    if (montant > soldeAffiche) { direToast('Montant supérieur à ton solde disponible.', 'info'); return; }
    const fournisseurNom = FOURNISSEURS_MOBILE.find((f) => f.id === retrait.fournisseur)?.nom ?? 'Mobile money';
    const enAttente: MouvementKeiwa = {
      id: `att-${Date.now()}`,
      libelle: `Retrait ${fournisseurNom}`,
      detail: "En attente de l'opérateur",
      montant,
      sens: 'sortie',
      statut: 'attente',
    };
    if (demo) {
      setAttente(enAttente);
      setEcran('accueil');
      direToast("Retrait envoyé à l'opérateur. En attente de confirmation…", 'info');
      window.setTimeout(() => {
        setAttente(null);
        setSoldeDemo((s) => s - montant);
        const confirme: MouvementKeiwa = {
          ...enAttente,
          id: `ret-${Date.now()}`,
          statut: 'confirme',
          detail: "Aujourd'hui · confirmé",
        };
        setMouvementsAccueil((m) => [confirme, ...m].slice(0, 3));
        setMouvements((m) => [confirme, ...m]);
        direToast('Retrait confirmé par l’opérateur.');
        parler(`Retrait de ${formatFcfa(montant)} confirmé.`);
      }, 5000);
      return;
    }
    try {
      const tel = retrait.telephone.replace(/\D/g, '').slice(-10);
      if (tel.length !== 10) { direToast('Complète le numéro mobile money à 10 chiffres.', 'info'); return; }
      await retraitViaBpay({ provider: retrait.fournisseur, montant, telephone: tel });
      setAttente(enAttente);
      setEcran('accueil');
      direToast("Retrait envoyé à l'opérateur. En attente de confirmation…", 'info');
      await dormir(8000);
      setAttente(null);
      await wallet.refreshKeiwa();
      direToast('Retrait pris en compte : le solde suivra la confirmation.');
    } catch (erreur) {
      setAttente(null);
      direToast(erreur instanceof Error ? erreur.message : 'Retrait impossible pour le moment.', 'info');
    }
  };

  // ── Relevé, QR, partage ─────────────────────────────────────────────────

  const telechargerReleve = () => {
    const lignes = [
      `KEIWA — relevé de ${nomComplet}`,
      `Solde disponible : ${formatFcfa(soldeAffiche)}`,
      '',
      ...listeFiltree.map((m) =>
        `${m.detail} · ${m.libelle} · ${m.sens === 'entree' ? '+' : '−'}${formatFcfa(m.montant)}${m.statut === 'attente' ? ' (en attente)' : ''}`),
    ];
    const blob = new Blob([lignes.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const ancre = document.createElement('a');
    ancre.href = url;
    ancre.download = 'releve-keiwa.txt';
    ancre.click();
    URL.revokeObjectURL(url);
    direToast('Relevé téléchargé.');
  };

  const chargeUtileQR = JSON.stringify({ keiwa: true, nom: nomComplet, tel: telephoneAffiche });
  const cadreQR = useRef<HTMLDivElement>(null);
  const imageQR = (): File | null => {
    const canvas = cadreQR.current?.querySelector('canvas');
    if (!canvas) return null;
    const donnees = canvas.toDataURL('image/png');
    const octets = atob(donnees.split(',')[1] ?? '');
    const tableau = new Uint8Array(octets.length);
    for (let i = 0; i < octets.length; i++) tableau[i] = octets.charCodeAt(i);
    return new File([tableau], 'qr-keiwa.png', { type: 'image/png' });
  };

  const partagerQR = async () => {
    const partage = navigator as NavigateurAvecPartage;
    const texte = `Scanne mon QR pour me payer sur Keiwa — ${nomComplet}`;
    try {
      if (partage.share) {
        const fichier = imageQR();
        await partage.share(fichier ? { title: 'Mon QR Keiwa', text: texte, files: [fichier] } : { title: 'Mon QR Keiwa', text: texte });
        direToast('QR partagé.');
        return;
      }
    } catch { /* partage annulé par l'utilisatrice */ }
    direToast("Le partage n'est pas disponible ici : enregistre l'image.", 'info');
  };

  const enregistrerQR = () => {
    const fichier = imageQR();
    if (!fichier) return;
    const url = URL.createObjectURL(fichier);
    const ancre = document.createElement('a');
    ancre.href = url;
    ancre.download = 'qr-keiwa.png';
    ancre.click();
    URL.revokeObjectURL(url);
    direToast('Image enregistrée.');
  };

  const partagerDemande = async () => {
    const texte = reception.choix === 'libre'
      ? `${nomComplet} te demande un paiement libre sur Keiwa.`
      : `${nomComplet} te demande ${formatFcfa(parseInt(reception.montant, 10) || 0)} sur Keiwa.`;
    const partage = navigator as NavigateurAvecPartage;
    try {
      if (partage.share) {
        await partage.share({ title: 'Demande de paiement Keiwa', text: texte });
        direToast('Demande partagée.');
        return;
      }
    } catch { /* partage annulé */ }
    const blob = new Blob([texte], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const ancre = document.createElement('a');
    ancre.href = url;
    ancre.download = 'demande-keiwa.txt';
    ancre.click();
    URL.revokeObjectURL(url);
    direToast('Demande enregistrée.');
  };

  // ── Banque : l'épargne séparée de la caisse (vitrine honnête en réel) ──

  const ouvrirBanque = (vue: 'mettre' | 'retirer' | 'objectif') => {
    if (!demo) {
      direToast('L’épargne Keiwa arrive : ta caisse et ton épargne resteront séparées.', 'info');
      return;
    }
    setBanqueVue(vue);
    setBanqueMontant('');
  };

  const confirmerBanque = () => {
    const montant = parseInt(banqueMontant, 10) || 0;
    if (montant <= 0) { direToast('Indique un montant.', 'info'); return; }
    if (banqueVue === 'mettre') {
      if (montant > soldeDemo) { direToast('Montant supérieur à ton solde disponible.', 'info'); return; }
      setSoldeDemo((s) => s - montant);
      setEpargne((e) => e + montant);
      direToast(`${formatFcfa(montant)} mis de côté.`);
      parler(`${formatFcfa(montant)} mis de côté.`);
    } else if (banqueVue === 'retirer') {
      if (montant > epargne) { direToast('Montant supérieur à ton épargne.', 'info'); return; }
      setEpargne((e) => e - montant);
      setSoldeDemo((s) => s + montant);
      direToast(`${formatFcfa(montant)} revenus sur ton solde.`);
    } else {
      setObjectif((o) => ({ montant: montant || o.montant, libelle: o.libelle }));
      direToast('Objectif mis à jour.');
    }
    setBanqueVue('repos');
  };

  // ── La voix de Tantie ────────────────────────────────────────────────────

  const surCommande = (texte: string) => {
    setMessageVoix(texte);
    appliquerAction(interpreterCommande(texte, ecran));
  };

  const { enEcoute, transcript, erreur: erreurVoix, ecouter, arreter, parler } = useKeiwaVoix({
    demo,
    exemple: EXEMPLES_VOIX[ecran],
    forceEcoute: demo && voixParam === 'ecoute',
    transcriptInitial: voixDire ? (ditInitial || EXEMPLES_VOIX[ecranInitial]) : '',
    onCommande: surCommande,
  });

  const appliquerAction = (action: ActionKeiwa) => {
    switch (action.genre) {
      case 'ecran':
        // Envoyer, retirer et payer au scanner passent par le VERROU DE CAISSE,
        // même à la voix — le geste demandé attend que la journée soit ouverte.
        if (action.ecran === 'envoyer' || action.ecran === 'retirer' || action.ecran === 'scanner') {
          demarrerDepense(() => setEcran(action.ecran));
        } else {
          setEcran(action.ecran);
        }
        break;
      case 'solde':
        if (ecran === 'banque') {
          if (demo) { parler(`Tu as mis de côté ${formatFcfa(epargne)}.`); direToast(`Épargne : ${formatFcfa(epargne)}`, 'info'); }
          else direToast('L’épargne Keiwa arrive bientôt.', 'info');
        } else {
          parler(`Tu as ${formatFcfa(soldeAffiche)} disponibles sur ton Keiwa.`);
          direToast(`Solde disponible : ${formatFcfa(soldeAffiche)}`, 'info');
        }
        break;
      case 'montant':
        if (ecran === 'recharger') setRecharge((r) => ({ ...r, montant: String(action.montant) }));
        else if (ecran === 'retirer') setRetrait((r) => ({ ...r, montant: String(action.montant) }));
        else if (ecran === 'envoyer') setEnvoi((e) => ({ ...e, montant: String(action.montant) }));
        else if (ecran === 'reception-qr') setReception((r) => ({ ...r, montant: String(action.montant) }));
        else if (ecran === 'banque' && demo) { setBanqueVue('mettre'); setBanqueMontant(String(action.montant)); }
        direToast(`Montant : ${formatFcfa(action.montant)}`, 'info');
        break;
      case 'pin':
        setPin(action.pin.slice(0, 4));
        break;
      case 'fournisseur':
        setRecharge((r) => ({ ...r, fournisseur: action.fournisseur }));
        setRetrait((r) => ({ ...r, fournisseur: action.fournisseur }));
        direToast(`${FOURNISSEURS_MOBILE.find((f) => f.id === action.fournisseur)?.nom} sélectionné.`, 'info');
        break;
      case 'filtre': setFiltre(action.valeur); break;
      case 'releve': telechargerReleve(); break;
      case 'verrou':
        setCarteVerrouillee(action.valeur);
        direToast(action.valeur ? 'Carte verrouillée.' : 'Carte déverrouillée.');
        parler(action.valeur ? 'Carte verrouillée.' : 'Carte déverrouillée.');
        break;
      case 'partage': void partagerQR(); break;
      case 'enregistrer': enregistrerQR(); break;
      case 'galerie': direToast("Le scanner décode l'image que tu choisis — touche « Ma galerie » sur l'écran du scanner.", 'info'); break;
      case 'lampe': {
        direToast(ecran === 'scanner' ? 'Touche « Lampe » sur l\u2019écran du scanner.' : 'La lampe vit sur l\u2019écran du scanner.', 'info');
        break;
      }
      case 'aide': direToast('Scanne le QR : tu vérifieras le nom et le montant avant de payer.', 'info'); break;
      case 'choix': setReception((r) => ({ ...r, choix: action.valeur })); break;
      case 'confirmer':
        if (ecran === 'envoyer') void verifierTransfert();
        else if (ecran === 'recharger') void confirmerRecharge();
        else if (ecran === 'retirer') void confirmerRetrait();
        else if (ecran === 'relecture') void validerPin();
        else if (ecran === 'reception-qr') void partagerDemande();
        else if (ecran === 'activation' && activationEtape === 'intro') commencerActivation();
        break;
      case 'annuler':
        setPin('');
        setPinErreur('');
        setEcran('accueil');
        break;
      case 'aucune':
        direToast(`Je n'ai pas compris. Tu peux dire : « ${EXEMPLES_VOIX[ecran]} »`, 'info');
        break;
    }
  };

  // Hors pilote, sans portefeuille : la porte honnête de l'activation.
  const sansPortefeuille = !demo && !wallet.loading && !wallet.keiwa;
  const ecranRendu: EcranKeiwa = sansPortefeuille && ecran !== 'activation' ? 'activation' : ecran;

  if (!demo && wallet.loading && !wallet.keiwa) {
    return (
      <div className="kw2">
        <div className="kw2-screen kw2-screen--centre">
          <div className="kw2-grand-icn"><Clock3 /></div>
          <div className="kw2-titre kw2-titre--centre">Mon Keiwa</div>
          <p className="kw2-sub kw2-sub--centre">Chargement de ton portefeuille…</p>
        </div>
      </div>
    );
  }

  const contenu = () => {
    switch (ecranRendu) {

      case 'accueil': {
        const mouvementsAccueilAffiches = demo ? mouvementsAccueil : mouvementsReels;
        const liste = attente ? [attente, ...mouvementsAccueilAffiches].slice(0, 4) : mouvementsAccueilAffiches.slice(0, 3);
        return (
          <div className="kw2-screen kw2-screen--home" key="accueil">
            <header className="kw2-home-band">
              <div className="kw2-topbar">
                <button type="button" className="kw2-home-back" onClick={retourMoi}><ChevronLeft /> Moi</button>
                <div className="kw2-home-tools">
                  {/* ÉCOUTER : la consigne PARLÉE de l'accueil (solde, gestes) —
                      plus jamais le micro déguisé en haut-parleur. */}
                  <button type="button" className="kw2-listen" onClick={direConsigneAccueil}><Volume2 /> Écouter</button>
                  <button type="button" className="kw2-tante" onClick={() => choisirNav('moi')} aria-label="Profil"><img src={tataAccueil} alt="Profil" /></button>
                </div>
              </div>
              <div className="kw2-solde-entete">
              <div className="kw2-titre">Mon Keiwa</div>
              <div className="kw2-solde-ligne">
                <div>
                  <small>Solde disponible</small>
                  <strong>{soldeVisible ? formatFcfa(soldeAffiche) : '••••••'}</strong>
                </div>
                <button
                  type="button"
                  className="kw2-solde-toggle"
                  onClick={() => setSoldeVisible((visible) => !visible)}
                  aria-label={soldeVisible ? 'Masquer le solde' : 'Afficher le solde'}
                >
                  {soldeVisible ? <Eye /> : <EyeOff />}
                </button>
              </div>
              <p className="kw2-sub">Ton argent disponible, en sécurité.</p>
              </div>
            </header>
            <button type="button" className="kw2-qr-accueil kw2-qr-accueil--cliquable" onClick={() => setEcran('qr')} aria-label="Ouvrir mon QR Keiwa et le scanner">
              <span className="kw2-qr-accueil-titre">Mon QR Keiwa</span>
              <div className="kw2-cadre-qr" ref={cadreQR}>
                <QRCodeCanvas value={chargeUtileQR} size={186} />
              </div>
              <strong className="kw2-nom">{nomComplet}</strong>
              <span className="kw2-tel">+225 {telephoneAffiche}</span>
              <span className="kw2-qr-legende">Touchez pour agrandir ou scanner un QR</span>
            </button>
            {/* LES QUATRE GESTES DE LA MAQUETTE (01 · Accueil KEIWA) :
                Envoyer, Recharger, Retirer, « Voir tout » — le quatrième ouvre
                le relevé, pas un écran caché. Les paiements par QR restent à
                leur place de la barre : un geste par tuile, pas deux écrans
                derrière la même porte. */}
            <div className="kw2-actions">
              <button type="button" className="kw2-action" onClick={() => demarrerDepense(() => setEcran('envoyer'))}><Send /><span>Envoyer</span></button>
              <button type="button" className="kw2-action" onClick={() => setEcran('recharger')}><Plus /><span>Recharger</span></button>
              <button type="button" className="kw2-action" onClick={() => demarrerDepense(() => setEcran('retirer'))}><ArrowDownToLine /><span>Retirer</span></button>
              <button type="button" className="kw2-action" onClick={() => setEcran('mouvements')}><List /><span>Voir tout</span></button>
            </div>
            <div className="kw2-section">
              <b>Derniers mouvements</b>
              <button type="button" onClick={() => setEcran('mouvements')}>Tout voir</button>
            </div>
            {attente && (
              <p className="kw2-note kw2-note--attente"><b>Recharge en cours</b><br />Ton solde bougera dès que l'opérateur confirme.</p>
            )}
            <div>{liste.map((m) => <LigneMouvement key={m.id} mouvement={m} />)}</div>
            <BarreNav actif="keiwa" choisir={choisirNav} />
          </div>
        );
      }

      case 'recharger':
        return (
          <div className="kw2-screen" key="recharger">
            <button type="button" className="kw2-retour" onClick={() => setEcran('accueil')}><ChevronLeft /> Mon Keiwa</button>
            <div>
              <div className="kw2-titre">Recharger mon solde</div>
              <p className="kw2-sub">Choisis d'où vient l'argent.</p>
            </div>
            <RadioLigne
              actif={recharge.source === 'mobile'}
              titre="Mobile money"
              sous="Orange Money, MTN, Moov ou Wave"
              onClick={() => setRecharge((r) => ({ ...r, source: 'mobile' }))}
            />
            <RadioLigne
              actif={recharge.source === 'compte'}
              titre="Depuis un autre compte Keiwa"
              sous="Transfert reçu d'un proche"
              onClick={() => setRecharge((r) => ({ ...r, source: 'compte' }))}
            />
            {recharge.source === 'mobile' && (
              <div className="kw2-fournisseurs" role="group" aria-label="Opérateur mobile money">
                {FOURNISSEURS_MOBILE.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`kw2-fournisseur${recharge.fournisseur === f.id ? ' kw2-fournisseur--actif' : ''}`}
                    aria-pressed={recharge.fournisseur === f.id}
                    onClick={() => setRecharge((r) => ({ ...r, fournisseur: f.id }))}
                  >
                    {f.nom}
                  </button>
                ))}
              </div>
            )}
            <ChampLigne
              etiquette="Montant à ajouter"
              valeur={recharge.montant}
              modifiable
              onChange={(v) => setRecharge((r) => ({ ...r, montant: v.replace(/[^\d]/g, '') }))}
            />
            <div className="kw2-note">
              <b>À savoir</b><br />
              Le solde sera mis à jour après la confirmation de l'opérateur. Aucun argent n'est considéré reçu avant le retour confirmé.
            </div>
            <div className="kw2-pile">
              <button type="button" className="kw2-bouton" onClick={() => void confirmerRecharge()}>Continuer</button>
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={() => setEcran('accueil')}>Annuler</button>
            </div>
          </div>
        );

      case 'retirer':
        return (
          <div className="kw2-screen" key="retirer">
            <button type="button" className="kw2-retour" onClick={() => setEcran('accueil')}><ChevronLeft /> Mon Keiwa</button>
            <div>
              <div className="kw2-titre">Retirer vers mobile money</div>
              <p className="kw2-sub">L'argent part vers ton compte mobile money.</p>
            </div>
            <div className="kw2-fournisseurs" role="group" aria-label="Opérateur mobile money">
              {FOURNISSEURS_MOBILE.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`kw2-fournisseur${retrait.fournisseur === f.id ? ' kw2-fournisseur--actif' : ''}`}
                  aria-pressed={retrait.fournisseur === f.id}
                  onClick={() => setRetrait((r) => ({ ...r, fournisseur: f.id }))}
                >
                  {f.nom}
                </button>
              ))}
            </div>
            <ChampLigne
              etiquette="Montant à retirer"
              valeur={retrait.montant}
              modifiable
              onChange={(v) => setRetrait((r) => ({ ...r, montant: v.replace(/[^\d]/g, '') }))}
            />
            <ChampLigne
              icone={<Phone />}
              etiquette="Numéro mobile money"
              valeur={retrait.telephone}
              modifiable
              onChange={(v) => setRetrait((r) => ({ ...r, telephone: v }))}
            />
            <div className="kw2-note">
              <b>À savoir</b><br />
              Le retrait sera confirmé par l'opérateur. Aucun argent n'est considéré parti avant le retour confirmé.
            </div>
            <div className="kw2-pile">
              <button type="button" className="kw2-bouton" onClick={() => void confirmerRetrait()}>Continuer</button>
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={() => setEcran('accueil')}>Annuler</button>
            </div>
          </div>
        );

      case 'envoyer':
        return (
          <div className="kw2-screen" key="envoyer">
            <button type="button" className="kw2-retour" onClick={() => setEcran('accueil')}><ChevronLeft /> Mon Keiwa</button>
            <div>
              <div className="kw2-titre">Envoyer de l'argent</div>
              <p className="kw2-sub">À qui veux-tu envoyer ce montant ?</p>
            </div>
            <ChampLigne
              icone={<Phone />}
              etiquette="Téléphone"
              valeur={envoi.telephone}
              modifiable
              onChange={(v) => setEnvoi((e) => ({ ...e, telephone: v }))}
            />
            <ChampLigne etiquette="Destinataire" valeur={envoi.nom} />
            <ChampLigne
              etiquette="Montant"
              valeur={envoi.montant}
              modifiable
              onChange={(v) => setEnvoi((e) => ({ ...e, montant: v.replace(/[^\d]/g, '') }))}
            />
            <ChampLigne
              etiquette="Motif"
              valeur={envoi.motif}
              modifiable
              onChange={(v) => setEnvoi((e) => ({ ...e, motif: v }))}
            />
            <div className="kw2-note">
              <b>Avant d'envoyer</b><br />
              Tu vas envoyer <strong>{formatFcfa(montantEnvoi)}</strong> à {envoi.nom}. Vérifie le nom et le montant. Tu confirmeras avec ton PIN à l'étape suivante.
            </div>
            <div className="kw2-pile">
              <button type="button" className="kw2-bouton" onClick={() => void verifierTransfert()}>
                {chercheDestinataire ? 'Recherche…' : 'Vérifier le transfert'}
              </button>
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={() => setEcran('accueil')}>Annuler</button>
            </div>
          </div>
        );

      case 'relecture':
        return (
          <div className="kw2-screen" key="relecture">
            <button type="button" className="kw2-retour" onClick={() => setEcran('envoyer')}><ChevronLeft /> Vérifier le transfert</button>
            <div className="kw2-pin-titre">Tu confirmes cet envoi ?</div>
            <div className="kw2-portefeuille kw2-portefeuille--centre">
              <small>Montant envoyé à {envoi.nom}</small>
              <strong>{formatFcfa(montantEnvoi)}</strong>
              <span>Solde après l'envoi : {formatFcfa(Math.max(0, soldeAffiche - montantEnvoi))}</span>
            </div>
            <div className="kw2-note">Ton PIN reste secret. Il ne sera jamais lu à voix haute ni envoyé au destinataire.</div>
            <PointsPin pin={pin} />
            {pinErreur && <p className="kw2-erreur-pin" role="alert">{pinErreur}</p>}
            {pinOccupe && <p className="kw2-sub kw2-sub--centre">Vérification en cours…</p>}
            <ClavierPin onTouche={touchePin} />
            <div className="kw2-pile kw2-pile--serree">
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={() => setEcran('envoyer')}>Retourner vérifier</button>
            </div>
          </div>
        );

      case 'reussi': {
        const succes = reussite ?? { montant: ENVOI_DEMO.montant, destinataire: ENVOI_DEMO.destinataire, reference: 'JU-KEW-2481' };
        return (
          <div className="kw2-screen kw2-screen--centre" key="reussi">
            <div className="kw2-grand-icn kw2-grand-icn--vert"><Check /></div>
            <div className="kw2-titre kw2-titre--centre">C'est envoyé !</div>
            <p className="kw2-sub kw2-sub--centre">
              {formatFcfa(succes.montant)} envoyés à {succes.destinataire}.<br />
              Référence : {succes.reference}
            </p>
            <div className="kw2-note kw2-note--gauche">
              <b>C'est noté</b><br />
              Le montant a quitté ton solde Keiwa. {succes.destinataire} reçoit une notification.
            </div>
            <div className="kw2-pile">
              <button type="button" className="kw2-bouton" onClick={() => setEcran('accueil')}>Retourner à mon Keiwa</button>
            </div>
          </div>
        );
      }

      case 'mouvements':
        return (
          <div className="kw2-screen" key="mouvements">
            <div className="kw2-topbar">
              <button type="button" className="kw2-retour" onClick={() => setEcran('accueil')}><ChevronLeft /> Mon Keiwa</button>
              <span className="kw2-etiquette">{periode === 'mois' ? 'Ce mois' : 'Tout'}</span>
            </div>
            <div>
              <div className="kw2-titre">Mouvements</div>
              <p className="kw2-sub">Entrées et sorties de ton portefeuille.</p>
            </div>
            <div className="kw2-graphique" aria-hidden="true">
              {barresSemaine.map((hauteur, i) => <i key={i} style={{ height: `${hauteur}%` }} />)}
            </div>
            <div className="kw2-actions">
              <button
                type="button"
                className={`kw2-action${filtre === 'entrees' ? ' kw2-action--actif' : ''}`}
                onClick={() => setFiltre(filtre === 'entrees' ? 'tous' : 'entrees')}
              >
                <ArrowDownToLine /><span>Entrées</span>
              </button>
              <button
                type="button"
                className={`kw2-action${filtre === 'sorties' ? ' kw2-action--actif' : ''}`}
                onClick={() => setFiltre(filtre === 'sorties' ? 'tous' : 'sorties')}
              >
                <ArrowUpRight /><span>Sorties</span>
              </button>
              <button type="button" className="kw2-action" onClick={() => setPeriode((p) => (p === 'mois' ? 'tout' : 'mois'))}>
                <Filter /><span>Filtrer</span>
              </button>
              <button type="button" className="kw2-action" onClick={telechargerReleve}>
                <Receipt /><span>Reçu</span>
              </button>
            </div>
            <div>
              {listeFiltree.length
                ? listeFiltree.map((m) => <LigneMouvement key={m.id} mouvement={m} />)
                : <p className="kw2-sub kw2-sub--centre">Aucun mouvement ici.</p>}
            </div>
            <div className="kw2-pile">
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={telechargerReleve}>Télécharger mon relevé</button>
            </div>
          </div>
        );

      case 'banque': {
        const progression = objectif.montant > 0 ? Math.min(100, Math.round((epargne / objectif.montant) * 100)) : 0;
        return (
          <div className="kw2-screen" key="banque">
            <button
              type="button"
              className="kw2-retour"
              onClick={() => { setBanqueVue('repos'); setEcran('accueil'); }}
            >
              <ChevronLeft /> Mon Keiwa
            </button>
            <div>
              <div className="kw2-titre">Ma banque</div>
              <p className="kw2-sub">Ton épargne pour les projets importants.</p>
            </div>
            <div className="kw2-portefeuille">
              <small>Épargne disponible</small>
              <strong>{demo ? formatFcfa(epargne) : 'Bientôt'}</strong>
              <span>{demo ? `Objectif : ${objectif.libelle}` : 'Ta caisse et ton épargne resteront séparées.'}</span>
            </div>
            {demo && (
              <>
                <div className="kw2-progres" role="img" aria-label={`Progression : ${progression} pour cent de l'objectif`}>
                  <i style={{ width: `${progression}%` }} />
                </div>
                <p className="kw2-sub">{progression} % de ton objectif · {formatFcfa(objectif.montant)}</p>
              </>
            )}
            {banqueVue === 'repos' ? (
              <>
                <LigneLien icone={<Plus />} titre="Mettre de côté" sous="Depuis ton solde KEIWA" onClick={() => ouvrirBanque('mettre')} />
                <LigneLien icone={<ArrowDownToLine />} titre="Retirer de l'épargne" sous="Vers ton solde disponible" onClick={() => ouvrirBanque('retirer')} />
                <LigneLien icone={<Target />} titre="Modifier mon objectif" sous="Changer le montant ou la date" onClick={() => ouvrirBanque('objectif')} />
              </>
            ) : (
              <>
                <ChampLigne
                  etiquette={banqueVue === 'objectif' ? 'Nouvel objectif (F)' : 'Montant'}
                  valeur={banqueMontant}
                  modifiable
                  onChange={(v) => setBanqueMontant(v.replace(/[^\d]/g, ''))}
                />
                <div className="kw2-pile kw2-pile--serree">
                  <button type="button" className="kw2-bouton" onClick={confirmerBanque}>Confirmer</button>
                  <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={() => setBanqueVue('repos')}>Annuler</button>
                </div>
              </>
            )}
            <div className="kw2-note">
              {demo
                ? "L'épargne est séparée de l'argent de ta caisse."
                : 'Ta caisse et ton épargne resteront séparées, dès que le service ouvre.'}
            </div>
          </div>
        );
      }

      case 'carte':
        return (
          <div className="kw2-screen" key="carte">
            <button type="button" className="kw2-retour" onClick={() => setEcran('accueil')}><ChevronLeft /> Mon Keiwa</button>
            <div>
              <div className="kw2-titre">Ma carte</div>
              <p className="kw2-sub">Pour payer chez les commerçants acceptés.</p>
            </div>
            <div className={`kw2-carte${carteVerrouillee ? ' kw2-carte--verrouillee' : ''}`}>
              <small>KEIWA</small>
              <strong>•••• {demo ? CARTE_DEMO.masque : '••••'}</strong>
              <span>
                {nomComplet.toUpperCase()}
                <i>{carteVerrouillee ? 'VIRTUELLE · VERROUILLÉE' : 'VIRTUELLE'}</i>
              </span>
            </div>
            <div className="kw2-mouvement">
              <span className="kw2-icn" aria-hidden="true"><CreditCard /></span>
              <div>
                <b>{carteVerrouillee ? 'Carte verrouillée' : 'Carte active'}</b>
                <span>{carteVerrouillee ? 'Aucun paiement possible' : 'Dernière utilisation : aujourd’hui'}</span>
              </div>
              <strong className={`kw2-montant ${carteVerrouillee ? 'kw2-montant--attente' : 'kw2-montant--entree'}`}><Check /></strong>
            </div>
            <LigneLien
              icone={<Lock />}
              titre={carteVerrouillee ? 'Déverrouiller la carte' : 'Verrouiller la carte'}
              sous="En cas de perte ou de doute"
              onClick={() => {
                setCarteVerrouillee((verrouillee) => !verrouillee);
                direToast(carteVerrouillee ? 'Carte déverrouillée.' : 'Carte verrouillée.');
                parler(carteVerrouillee ? 'Carte déverrouillée.' : 'Carte verrouillée.');
              }}
            />
            <LigneLien
              icone={<Eye />}
              titre="Voir les détails"
              sous="Numéro et code secret après PIN"
              onClick={() => direToast('Ta carte est virtuelle : le numéro complet reste masqué.', 'info')}
            />
            <div className="kw2-pile">
              <button
                type="button"
                className="kw2-bouton"
                onClick={() => direToast(carteVerrouillee ? 'Déverrouille d\'abord ta carte.' : 'Carte prête pour les commerçants acceptés.', 'info')}
              >
                Gérer ma carte
              </button>
            </div>
          </div>
        );

      case 'qr':
        return (
          <div className="kw2-screen kw2-screen--centre" key="qr">
            <button type="button" className="kw2-retour" style={{ alignSelf: 'flex-start' }} onClick={() => setEcran('accueil')}>
              <ChevronLeft /> Mon Keiwa
            </button>
            <div className="kw2-qr-tabs" role="tablist" aria-label="Actions QR">
              <button type="button" className="kw2-qr-tab kw2-qr-tab--actif" role="tab" aria-selected="true">Mon QR</button>
              <button type="button" className="kw2-qr-tab" role="tab" aria-selected="false" onClick={() => demarrerDepense(() => setEcran('scanner'))}>Scanner</button>
            </div>
            <div>
              <div className="kw2-titre">Mon QR Keiwa</div>
              <p className="kw2-sub">Montre ce code pour recevoir de l'argent.</p>
            </div>
            <div className="kw2-cadre-qr kw2-cadre-qr--grand" ref={cadreQR}>
              <QRCodeCanvas value={chargeUtileQR} size={238} />
            </div>
            <strong className="kw2-nom">{nomComplet}</strong>
            <span className="kw2-tel">+225 {telephoneAffiche}</span>
            <div className="kw2-pile">
              <button type="button" className="kw2-bouton" onClick={() => void partagerQR()}>Partager mon QR</button>
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={enregistrerQR}>Enregistrer l'image</button>
            </div>
            <div className="kw2-note">Ce QR permet de t'identifier pour un paiement. Il ne montre jamais ton solde.</div>
          </div>
        );

      case 'scanner':
        return (
          <div className="kw2-screen" key="scanner">
            <button type="button" className="kw2-retour" onClick={() => setEcran('accueil')}><ChevronLeft /> Mon Keiwa</button>
            <div className="kw2-qr-tabs" role="tablist" aria-label="Actions QR">
              <button type="button" className="kw2-qr-tab" role="tab" aria-selected="false" onClick={() => setEcran('qr')}>Mon QR</button>
              <button type="button" className="kw2-qr-tab kw2-qr-tab--actif" role="tab" aria-selected="true">Scanner</button>
            </div>
            <div>
              <div className="kw2-titre">Scanner un QR</div>
              <p className="kw2-sub">Scanne le code d'un commerçant ou d'une personne.</p>
            </div>
            {/* LE SCANNER QUI SCANNE VRAIMENT — caméra, décodage jsqr local,
                galerie et lampe réelles (retour terrain 12/12/2026 : « le
                scanner est une simulation »). */}
            <ScannerKeiwa demo={demo} onQRReconnu={qrReconnu} direToast={direToast} />
          </div>
        );

      case 'reception-qr':
        return (
          <div className="kw2-screen" key="reception-qr">
            <button type="button" className="kw2-retour" onClick={() => setEcran('qr')}><ChevronLeft /> Mon QR Keiwa</button>
            <div>
              <div className="kw2-titre">Recevoir un paiement</div>
              <p className="kw2-sub">Tu peux demander un montant précis ou laisser la personne choisir.</p>
            </div>
            <ChampLigne
              etiquette="Montant demandé"
              valeur={reception.choix === 'libre' ? '—' : reception.montant}
              modifiable={reception.choix === 'montant'}
              onChange={(v) => setReception((r) => ({ ...r, montant: v.replace(/[^\d]/g, '') }))}
            />
            <RadioLigne
              actif={reception.choix === 'montant'}
              titre="Avec montant"
              sous={`La personne paie exactement ${formatFcfa(parseInt(reception.montant, 10) || 0)}`}
              onClick={() => setReception((r) => ({ ...r, choix: 'montant' }))}
            />
            <RadioLigne
              actif={reception.choix === 'libre'}
              titre="Montant libre"
              sous="La personne saisit le montant"
              onClick={() => setReception((r) => ({ ...r, choix: 'libre' }))}
            />
            <div className="kw2-note">
              <b>Après partage</b><br />
              Tu recevras une notification dès que le paiement est confirmé dans KEIWA.
            </div>
            <div className="kw2-pile">
              <button type="button" className="kw2-bouton" onClick={() => void partagerDemande()}>Partager la demande</button>
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={() => setEcran('qr')}>Afficher mon QR sans montant</button>
            </div>
          </div>
        );

      case 'activation':
        if (activationEtape !== 'intro') {
          return (
            <div className="kw2-screen" key="activation-pin">
              <button type="button" className="kw2-retour" onClick={() => setActivationEtape('intro')}>
                <ChevronLeft /> Activation
              </button>
              <div className="kw2-pin-titre">{activationEtape === 'pin' ? 'Choisis ton PIN' : 'Confirme ton PIN'}</div>
              <p className="kw2-sub kw2-sub--centre">Quatre chiffres, connus de toi seule. Jamais lus à voix haute.</p>
              <PointsPin pin={pin} />
              {pinErreur && <p className="kw2-erreur-pin" role="alert">{pinErreur}</p>}
              {pinOccupe && <p className="kw2-sub kw2-sub--centre">Création en cours…</p>}
              <ClavierPin onTouche={touchePin} />
              <div className="kw2-pile kw2-pile--serree">
                <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={() => setActivationEtape('intro')}>Annuler</button>
              </div>
            </div>
          );
        }
        return (
          <div className="kw2-screen kw2-screen--centre" key="activation">
            <button type="button" className="kw2-retour" style={{ alignSelf: 'flex-start' }} onClick={retourMoi}>
              <ChevronLeft /> Moi
            </button>
            <div className="kw2-grand-icn"><ShieldCheck /></div>
            <div className="kw2-titre kw2-titre--centre">Active ton Keiwa</div>
            <p className="kw2-sub kw2-sub--centre">
              Un portefeuille pour recevoir, envoyer et suivre ton argent. Tantie t'expliquera chaque étape.
            </p>
            <div className="kw2-note kw2-note--gauche">
              <b>Tu gardes le contrôle</b><br />
              Ton PIN est choisi par toi. Julaba ne le connaît pas et ne peut pas l'afficher.
            </div>
            <div className="kw2-pile kw2-pile--espace">
              <button type="button" className="kw2-bouton" onClick={commencerActivation}>Commencer l'activation</button>
              <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={retourMoi}>Plus tard</button>
            </div>
          </div>
        );
    }
  };

  return (
    <div className={`kw2${demo ? ' kw2--demo' : ''}`}>
      <div className="kw2-corps">{contenu()}</div>

      {/* LE VERROU DE CAISSE — devant toute dépense tant que la journée
          n'est pas ouverte (retour terrain 12/12/2026). Monté uniquement en
          mode réel : l'aperçu n'a ni AppContext, ni caisse. */}
      {actionVerrou && !demo && (
        <VerrouCaisseKeiwa
          actionApresOuverture={() => { setActionVerrou(null); actionVerrou(); }}
          onAbandon={() => setActionVerrou(null)}
        />
      )}

      {messageVoix && !enEcoute && (
        <motion.div className="kw2-bulle" role="status" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          Tu as dit : « {messageVoix} »
        </motion.div>
      )}

      {enEcoute && (
        <div className="kw2-voile" onClick={arreter} role="dialog" aria-modal="true" aria-label="Tantie t'écoute">
          <div className="kw2-voix" onClick={(e) => e.stopPropagation()}>
            <div className="kw2-voix-micro"><Mic /></div>
            <b>Tantie t'écoute…</b>
            <span className="kw2-voix-transcript">{transcript || ' '}</span>
            <span className="kw2-voix-exemple">Essaie : « {EXEMPLES_VOIX[ecranRendu]} »</span>
            {erreurVoix && <span className="kw2-voix-erreur">{erreurVoix}</span>}
            <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={arreter}>Fermer</button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {toast && (
          <motion.div
            className={`kw2-toast kw2-toast--${toast.type}`}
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

/** Écran du portefeuille (routes keiwa, mode réel). */
export function KeiwaV2() {
  return <KeiwaV2Base />;
}

/** Aperçu visuel isolé (route de développement, captures d'écran). */
export function ApercuKeiwa() {
  return <KeiwaV2Base demo />;
}
