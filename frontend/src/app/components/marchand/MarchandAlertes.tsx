/**
 * MarchandAlertes — Tableau de bord des alertes temps-réel du Marchand.
 * Connecté au StockContext + AppContext.
 */
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Package,
  Clock,
  Bell,
  CheckCircle,
  ChevronRight,
  TrendingDown,
  Zap,
  RefreshCw,
  X,
  ShoppingCart,
  AlertTriangle,
  DollarSign,
  Eye,
  EyeOff,
  WifiOff,
} from 'lucide-react';
import { Share2, FileDown } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router';
import { SubPageLayout } from '../layout/SubPageLayout';
import { useStock } from '../../contexts/StockContext';
import { useApp } from '../../contexts/AppContext';
import { construireReappro, coutTotalReappro, partagerReappro, telechargerReapproPDF } from '../../utils/reappro.utils';
import { construireAlertesStock, lireAlertesMasquees } from '../../utils/alertesStock.utils';
import { montantPrive, useMontantsPrives } from '../../hooks/useMontantsPrives';
import { cheminMasque } from '../../config/modulesPilote';

const COLOR = 'var(--herite-orange)'; // couleur marchand orange

// ── Types ────────────────────────────────────────────────────────

type Urgence = 'critique' | 'haute' | 'moyenne' | 'info';

const URGENCE_CONFIG: Record<Urgence, { bg: string; text: string; border: string; label: string }> = {
  critique: { bg: 'bg-red-50',    text: 'text-red-600',    border: 'border-red-300',    label: 'Critique' },
  haute:    { bg: 'bg-orange-50', text: 'text-orange-600', border: 'border-orange-300', label: 'Urgent' },
  moyenne:  { bg: 'bg-amber-50',  text: 'text-amber-600',  border: 'border-amber-300',  label: 'Attention' },
  info:     { bg: 'bg-blue-50',   text: 'text-blue-600',   border: 'border-blue-300',   label: 'Info' },
};

// ── Carte alerte ─────────────────────────────────────────────────

function AlerteCard({
  urgence,
  icon: Icon,
  title,
  subtitle,
  detail,
  actionLabel,
  onAction,
  onDismiss,
  index,
}: {
  urgence: Urgence;
  icon: React.ElementType;
  title: string;
  subtitle: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  index: number;
}) {
  const cfg = URGENCE_CONFIG[urgence];

  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20, height: 0, marginBottom: 0 }}
      transition={{ delay: index * 0.06, type: 'spring', stiffness: 280, damping: 26 }}
      layout
      className={`relative rounded-3xl border-2 p-4 overflow-hidden ${cfg.bg} ${cfg.border}`}
    >
      {/* Fond animé */}
      <motion.div
        className="absolute inset-0 opacity-5"
        animate={{ x: ['0%', '100%'] }}
        transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
        style={{ background: 'linear-gradient(90deg, transparent, white, transparent)' }}
      />

      <div className="relative z-10 flex items-start gap-3">
        {/* Icône */}
        <motion.div
          className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 bg-white/70"
          animate={urgence === 'critique' ? { scale: [1, 1.12, 1] } : { scale: [1, 1.05, 1] }}
          transition={{ duration: urgence === 'critique' ? 1.5 : 3, repeat: Infinity }}
        >
          <Icon className={`w-5 h-5 ${cfg.text}`} strokeWidth={2.5} />
        </motion.div>

        {/* Contenu */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-0.5">
            <p className={`font-bold ${cfg.text}`}>{title}</p>
            <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${cfg.text} bg-white/60`}>
              {URGENCE_CONFIG[urgence].label}
            </span>
          </div>
          <p className="text-sm text-gray-700">{subtitle}</p>
          {detail && <p className="text-xs text-gray-500 mt-1">{detail}</p>}

          {actionLabel && onAction && (
            <motion.button
              onClick={onAction}
              className={`mt-3 flex items-center gap-1 text-sm font-semibold ${cfg.text}`}
              whileTap={{ scale: 0.95 }}
            >
              {actionLabel}
              <ChevronRight className="w-4 h-4" />
            </motion.button>
          )}
        </div>

        {/* Dismiss */}
        {onDismiss && (
          <motion.button
            onClick={onDismiss}
            aria-label={`Masquer l’alerte ${title}`}
            className="w-11 h-11 rounded-full bg-white/60 flex items-center justify-center flex-shrink-0"
            whileTap={{ scale: 0.85 }}
          >
            <X className={`w-3.5 h-3.5 ${cfg.text}`} />
          </motion.button>
        )}
      </div>
    </motion.div>
  );
}

// ── Écran vide ────────────────────────────────────────────────────

function EcranVide() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center justify-center py-20 px-8"
    >
      <motion.div
        className="w-24 h-24 rounded-full flex items-center justify-center mb-6"
        style={{ backgroundColor: `${COLOR}18` }}
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ duration: 3, repeat: Infinity }}
      >
        <CheckCircle className="w-12 h-12" style={{ color: COLOR }} />
      </motion.div>
      <h3 className="text-xl font-bold text-gray-900 mb-2">Tout va bien</h3>
      <p className="text-gray-500 text-center">
        Aucune alerte en ce moment. Votre stock est bien garni !
      </p>
    </motion.div>
  );
}

// ── Page principale ───────────────────────────────────────────────

export function MarchandAlertes() {
  const navigate = useNavigate();
  const { speak, user, isOnline } = useApp();
  const { stock } = useStock();
  const { montantsMasques, basculerMontants } = useMontantsPrives();

  const marchandNom = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || (user as any)?.nom || 'Marchande';

  // Liste de réapprovisionnement automatique (dérivée des seuils) — écart CDC 8.1.2.
  // P2 (rapport 17/11/2026) : le coût affiché est un coût D'ACHAT (prix d'achat),
  // jamais une estimation sur les prix de vente. Les produits sans prix d'achat
  // renseigné ne sont pas comptés — et l'écran le dit.
  const reappro = construireReappro(stock);
  const coutReappro = coutTotalReappro(reappro);
  const sansPrixAchat = reappro.filter(l => !l.prixAchatConnu).length;
  const [partageEnCours, setPartageEnCours] = useState(false);
  const envoyerReappro = async () => {
    if (partageEnCours || reappro.length === 0) return;
    setPartageEnCours(true);
    try {
      const r = await partagerReappro(reappro, marchandNom);
      if (r === 'copie') toast.success('Liste copiée — collez-la dans WhatsApp');
      else if (r === 'echec') toast.error('Partage impossible');
    } finally {
      setPartageEnCours(false);
    }
  };

  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => lireAlertesMasquees());
  const dismiss = (id: string) => {
    setDismissedIds(prev => {
      const next = new Set([...prev, id]);
      try { localStorage.setItem('julaba_alertes_dismissed', JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
  };

  // ── Construire la liste d'alertes ─────────────────────────────
  //
  // P3 (rapport 17/11/2026) : la liste vient de la SEULE fonction partagée
  // `construireAlertesStock` — celle que « Mes produits » lit aussi pour son
  // badge. Règles et identifiants d'ici ne peuvent plus diverger de la page
  // de stock : c'était « 2 alertes » d'un côté, « 3 » de l'autre. Ici, on ne
  // fait que l'habillage : textes, icônes et actions, mots pour mots ceux
  // d'avant.

  type AlerteItem = {
    id: string;
    urgence: Urgence;
    icon: React.ElementType;
    title: string;
    subtitle: string;
    detail?: string;
    actionLabel?: string;
    onAction?: () => void;
  };

  const items: AlerteItem[] = [];
  for (const a of construireAlertesStock(stock)) {
    switch (a.type) {
      case 'rupture':
        items.push({
          id: a.id,
          urgence: a.urgence,
          icon: Package,
          title: `${a.produit} — Rupture de stock`,
          subtitle: 'Ce produit n\'est plus disponible à la vente',
          detail: 'Réapprovisionnez rapidement pour ne pas perdre de ventes',
          actionLabel: 'Ouvrir le stock',
          onAction: () => navigate('/marchand/stock'),
        });
        break;
      case 'stock-bas':
        items.push({
          id: a.id,
          urgence: a.urgence,
          icon: TrendingDown,
          title: `${a.produit} — Stock faible`,
          subtitle: `${a.quantite} ${a.unite} restant(s) · seuil : ${a.seuil} ${a.unite}`,
          detail: 'Pensez à commander avant la rupture',
          actionLabel: 'Voir le stock',
          onAction: () => navigate('/marchand/stock'),
        });
        break;
      case 'peremption': {
        const j = a.jours ?? 0;
        const perime = j < 0;
        items.push({
          id: a.id,
          urgence: a.urgence,
          icon: Clock,
          title: perime ? `${a.produit} — Périmé` : `${a.produit} — Bientôt périmé`,
          subtitle: perime
            ? `Périmé depuis ${Math.abs(j)} jour${Math.abs(j) > 1 ? 's' : ''}`
            : (j === 0 ? 'Se périme aujourd’hui' : `Se périme dans ${j} jour${j > 1 ? 's' : ''}`),
          detail: perime ? 'À retirer de la vente' : 'À vendre en priorité',
          actionLabel: 'Voir le stock',
          onAction: () => navigate('/marchand/stock'),
        });
        break;
      }
      case 'valeur-elevee':
        items.push({
          id: a.id,
          urgence: a.urgence,
          icon: DollarSign,
          title: 'Valeur stock importante',
          subtitle: montantsMasques ? 'Valeur du stock cachée' : `${(a.valeur || 0).toLocaleString()} FCFA de stock en cours`,
          detail: 'Assurez-vous que vos produits sont bien sécurisés',
          actionLabel: 'Voir le détail',
          onAction: () => navigate('/marchand/stock'),
        });
        break;
      case 'surstock':
        items.push({
          id: a.id,
          urgence: a.urgence,
          icon: ShoppingCart,
          title: `${a.nbProduits} produit(s) en surstock`,
           subtitle: 'Certains stocks dépassent trois fois leur seuil d’alerte',
          detail: 'Envisagez des promotions pour écouler ces stocks',
          // Le marché virtuel paie (keiwa, mobile money) : hors pilote, il est
          // masqué hors drapeau. L'alerte reste — elle dit vrai — mais sans
          // bouton qui rebondirait sur l'accueil (config/modulesPilote.ts).
          ...(cheminMasque('/marchand/marche', undefined, user?.sousProfilMarchand as 'grossiste' | 'demi_grossiste' | 'detaillant' | null | undefined) ? {} : {
            actionLabel: 'Voir le marché',
            onAction: () => navigate('/marchand/marche'),
          }),
        });
        break;
    }
  }

  // (Phase 2) Plus d'alerte « Journée non ouverte » : l'ouverture de journée est
  // désormais automatique (le back-end ouvre la session à la 1re vente) et vendre
  // n'est jamais bloqué. Prévenir « ouvre ta journée » était obsolète et trompeur.

  const visibles = items.filter(a => !dismissedIds.has(a.id));
  const count = visibles.length;
  const countCritique = visibles.filter(a => a.urgence === 'critique').length;
  const countHaute    = visibles.filter(a => a.urgence === 'haute').length;

  // Trier par urgence
  const ORDER: Record<Urgence, number> = { critique: 0, haute: 1, moyenne: 2, info: 3 };
  const sorted = [...visibles].sort((a, b) => ORDER[a.urgence] - ORDER[b.urgence]);

  return (
    <SubPageLayout
      role="marchand"
      title="Alertes"
      subtitle={count === 0 ? 'Aucune alerte active' : `${count} alerte${count > 1 ? 's' : ''} active${count > 1 ? 's' : ''}`}
      rightContent={(
        <div className="flex items-center gap-2">
          <button type="button" onClick={basculerMontants} aria-label={montantsMasques ? 'Afficher les montants' : 'Cacher les montants'} className="w-11 h-11 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center">
            {montantsMasques ? <EyeOff className="w-5 h-5 text-white" /> : <Eye className="w-5 h-5 text-white" />}
          </button>
          {countCritique > 0 && (
            <motion.div className="px-3 py-1.5 rounded-full bg-red-500 flex items-center gap-1.5" animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 1.5, repeat: Infinity }}>
              <Zap className="w-3.5 h-3.5 text-white" />
              <span className="text-white font-bold text-sm">{countCritique}</span>
            </motion.div>
          )}
        </div>
      )}
      headerChildren={count > 0 ? (
        <div className="flex gap-2 flex-wrap">
          {countCritique > 0 && (
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-500/30">
              <span className="text-xs font-semibold text-white">{countCritique} critique{countCritique > 1 ? 's' : ''}</span>
            </div>
          )}
          {countHaute > 0 && (
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-400/30">
              <span className="text-xs font-semibold text-white">{countHaute} urgent{countHaute > 1 ? 's' : ''}</span>
            </div>
          )}
          <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20">
            <span className="text-xs font-semibold text-white">{count} au total</span>
          </div>
        </div>
      ) : undefined}
    >
      <div className="pb-10 space-y-3">

        {!isOnline && (
          <div role="status" className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 flex items-start gap-3">
            <WifiOff className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-amber-900"><strong>Hors connexion.</strong> Les alertes viennent des données déjà enregistrées sur ce téléphone.</p>
          </div>
        )}

        {/* Bouton rafraîchir */}
        <div className="flex justify-end mb-1">
          <motion.button
            onClick={() => {
              setDismissedIds(new Set());
              try { localStorage.removeItem('julaba_alertes_dismissed'); } catch { /* ignore */ }
            }}
            className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 px-3 py-1.5 rounded-xl bg-white border-2 border-gray-100"
            whileTap={{ scale: 0.93 }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Tout réafficher
          </motion.button>
        </div>

        {/* Liste de réapprovisionnement automatique (dérivée des seuils) — CDC 8.1.2 */}
        {reappro.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-3xl border-2 p-4"
            style={{ backgroundColor: `${COLOR}0D`, borderColor: `${COLOR}44` }}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: `${COLOR}22` }}>
                <ShoppingCart className="w-5 h-5" style={{ color: COLOR }} strokeWidth={2.5} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold" style={{ color: COLOR }}>Liste de réappro prête</p>
                <p className="text-sm text-gray-700">
                  {reappro.length} produit{reappro.length > 1 ? 's' : ''} à commander
                  {coutReappro > 0 && <> · ≈ {montantPrive(coutReappro, montantsMasques, 'FCFA')} d'achats (prix d'achat)</>}
                </p>
                {coutReappro === 0 && sansPrixAchat > 0 && (
                  <p className="text-xs text-amber-700 mt-1">Aucun prix d'achat renseigné : le coût des achats ne peut pas être estimé.</p>
                )}
                {coutReappro > 0 && sansPrixAchat > 0 && (
                  <p className="text-xs text-amber-700 mt-1">Prix d'achat non renseigné pour {sansPrixAchat} produit{sansPrixAchat > 1 ? 's' : ''} — le coût estimé ne les compte pas.</p>
                )}
              </div>
            </div>

            {/* Aperçu des 3 premières lignes */}
            <div className="mt-3 space-y-1">
              {reappro.slice(0, 3).map((l) => (
                <div key={l.produit} className="flex justify-between text-sm text-gray-600">
                  <span className="truncate">{l.produit}{l.rupture && <span className="text-red-500 font-semibold"> (rupture)</span>}</span>
                  <span className="font-semibold text-gray-800 flex-shrink-0 ml-2">{l.suggere} {l.unite}</span>
                </div>
              ))}
              {reappro.length > 3 && (
                <p className="text-xs text-gray-400">+ {reappro.length - 3} autre{reappro.length - 3 > 1 ? 's' : ''}…</p>
              )}
            </div>

            <p className="mt-3 text-xs text-gray-600">Cette liste n’envoie pas une commande automatiquement.</p>

            {/* Actions : partager la liste / PDF */}
            <div className="mt-3 flex gap-2">
              <motion.button
                onClick={envoyerReappro}
                disabled={partageEnCours}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl text-white font-semibold text-sm disabled:opacity-60"
                style={{ backgroundColor: COLOR }}
                whileTap={{ scale: 0.96 }}
              >
                <Share2 className="w-4 h-4" />
                Partager la liste
              </motion.button>
              <motion.button
                onClick={() => telechargerReapproPDF(reappro, marchandNom).catch(() => toast.error('Téléchargement impossible'))}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl font-semibold text-sm bg-white border-2"
                style={{ color: COLOR, borderColor: `${COLOR}44` }}
                whileTap={{ scale: 0.96 }}
              >
                <FileDown className="w-4 h-4" />
                PDF
              </motion.button>
            </div>
          </motion.div>
        )}

        {/* Alertes ou écran vide */}
        <AnimatePresence mode="popLayout">
          {sorted.length === 0 ? (
            <EcranVide key="vide" />
          ) : (
            sorted.map((item, i) => (
              <AlerteCard
                key={item.id}
                urgence={item.urgence}
                icon={item.icon}
                title={item.title}
                subtitle={item.subtitle}
                detail={item.detail}
                actionLabel={item.actionLabel}
                onAction={item.onAction}
                onDismiss={() => dismiss(item.id)}
                index={i}
              />
            ))
          )}
        </AnimatePresence>

        {/* Footer conseil */}
        {count > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5 }}
            className="mt-4 p-4 rounded-3xl bg-white border-2 border-gray-100 flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: `${COLOR}18` }}>
              <AlertTriangle className="w-5 h-5" style={{ color: COLOR }} />
            </div>
            <div>
              <p className="font-bold text-gray-800 text-sm">Conseil Tantie Nanti Lou</p>
              <p className="text-xs text-gray-500 mt-0.5">
                Commence par les alertes rouges. Puis ouvre ton stock pour ajouter les produits manquants.
              </p>
              <motion.button
                onClick={() => {
                  const texte = "Commence par les alertes rouges. Puis ouvre ton stock pour ajouter les produits manquants.";
                  speak(texte);
                }}
                className="mt-2 flex items-center gap-1 text-xs font-semibold"
                style={{ color: COLOR }}
                whileTap={{ scale: 0.95 }}
              >
                <Bell className="w-3.5 h-3.5" />
                Écouter le conseil
              </motion.button>
            </div>
          </motion.div>
        )}
      </div>
    </SubPageLayout>
  );
}
