/**
 * OUVRIR SA CAISSE EN PARLANT — l'ordre de Patrick (06/11).
 *
 * LE DÉFAUT QU'ON FERME. L'ouverture de journée n'avait AUCUNE porte : le
 * commentaire d'AppContext le disait (« l'accueil n'expose aucun bouton
 * "Ouvrir ma journée" — son seul chemin est "Modifier le fond" », enfoui dans
 * le résumé), et `OpenDayModal` — l'écran complet de comptage — était écrit
 * mais monté NULLE PART. Le matin, une marchande qui ne lit pas arrivait sur
 * un accueil qui lui disait SON montant sans lui permettre de déclarer le
 * sien : elle vendait « à zéro » ou détournait « Modifier le fond ».
 *
 * LE FLUX DEMANDÉ, PAR LA VOIX : Tantie demande « Tu as combien dans ta
 * caisse aujourd'hui ? », elle répond le montant en parlant, Tantie le RELIT
 * et demande confirmation — « {montant} francs au fond de caisse. C'est bien
 * ça ? Dis oui ou non » — et son oui déclare la journée (openDay, qui parle
 * lui-même la clé MARCHAND_007). L'argent est en jeu : LE DOUTE NE PROFITE
 * JAMAIS AU OUI — la grammaire déclarée `intentionOuiNon` rend null sur le
 * doute, l'écoute continue, les boutons Oui/Non restent.
 *
 * L'HABILLAGE (propositions 2 et 3, 09/12/2026). Tantie prend la place :
 * médaillon, bulle, montant géant, micro rond. Pendant l'écoute, le montant
 * monte en direct et l'égaliseur dit qu'on écoute ; à la confirmation, le
 * montant reste au centre et deux boutons symétriques portent le oui et le
 * non. L'habillage vit dans `OuvertureCaisseEcran.tsx` ; ce fichier garde la
 * mécanique et ne décide rien de l'argent.
 *
 * ON NE RÉÉCRIT RIEN : la dictée de montant est `BoutonDirePrix` (question
 * dite, micro anti-écho, lecture `montantDit` — web et Sherpa) avec UNE
 * question de plus et des refus qui nomment LE geste de CET écran (clés
 * passées en props) ; la confirmation est `useCommandesVocales` +
 * `intentionOuiNon`, le gabarit de `PropositionReconnaissance` ; la prise de
 * parole est réservée au tour de voix de l'accueil. Le comptage à la main
 * reste un repli NOMMÉ : `OpenDayModal`, enfin montée.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Calculator, Check, Loader, Volume2, X } from 'lucide-react';
import { BoutonDirePrix } from './BoutonDirePrix';
import { useCommandesVocales } from '../../hooks/useCommandesVocales';
import { intentionOuiNon, type ReponseOuiNon } from '../../voice-offline/commandesEntree';
import { resoudreMessage } from '../../i18n/voice/runtime';
import { rendreMessage } from '../../i18n/voice/contrat-audio';
import { paroleConfirmationTerminee } from '../../services/paroleConfirmation';
import { creerTentativeOuverture } from '../../services/tentativeOuverture';
import {
  ACTION, ActionSecondaire, BulleTantie, MedaillonTantie, MontantFond,
} from './OuvertureCaisseEcran';

const CIBLE = 44;
const TEXTE_SR: CSSProperties = {
  position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap',
};

interface Props {
  /** Parle pour l'écran (la voix d'accueil de la marchande connectée). */
  dire: (texte: string) => void | Promise<void>;
  /** Son oui déclare la journée — `openDay(montant)` reste au parent. */
  onFondDeclare: (montant: number) => void | Promise<void>;
  /** Le repli NOMMÉ : le comptage à la main (OpenDayModal, enfin montée). */
  onManuel: () => void;
  /** « Plus tard » : le flux se ferme sans rien écrire. */
  onFermer: () => void;
}

export function OuvertureCaisseVoix({ dire, onFondDeclare, onManuel, onFermer }: Props) {
  const questionFond = resoudreMessage('CAI_OUVERTURE_FOND');
  // LE TOUR DE LA DICTÉE : à chaque retour de confirmation, BoutonDirePrix est
  // remonté (`key={tour}`) pour que la question reparte et que le micro
  // s'ouvre de lui-même — son garde « une seule ouverture par montage »
  // sinon le laisserait muet au second tour.
  const [tour, setTour] = useState(0);
  const [etape, setEtape] = useState<'fond' | 'confirmation'>('fond');
  const [montant, setMontant] = useState<number | null>(null);
  // Le montant entendu en direct, avant la fin de la dictée. Il ne vaut
  // JAMAIS confirmation : il sert à se voir parler, rien d'autre.
  const [apercu, setApercu] = useState<number | null>(null);
  const [ecouteMicro, setEcouteMicro] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [parole, setParole] = useState<'enCours' | 'reussie' | 'echec'>('reussie');
  const [erreurOuverture, setErreurOuverture] = useState(false);
  const paroleRef = useRef(false);
  const demandeRef = useRef(0);
  const tentativeRef = useRef(creerTentativeOuverture());
  const { ecoute, demarrer: demarrerCommandes, arreter: arreterCommandes } = useCommandesVocales<ReponseOuiNon>();
  const vivantRef = useRef(true);
  useEffect(() => {
    vivantRef.current = true;
    return () => { vivantRef.current = false; demandeRef.current += 1; paroleRef.current = false; arreterCommandes(); };
  }, [arreterCommandes]);

  // Un aperçu ne survit pas à l'écoute qui l'a produit : micro refermé sans
  // montant lu, l'écran doit revenir à « — », pas garder un chiffre en l'air.
  useEffect(() => { if (!ecouteMicro) setApercu(null); }, [ecouteMicro]);

  const ecouterConfirmation = (m: number, demande: number) => {
    demarrerCommandes({
      grammaire: intentionOuiNon,
      dureeMs: 8_000,
      surCommande: (rep) => {
        if (!vivantRef.current || demandeRef.current !== demande || !paroleRef.current) return;
        if (rep === 'oui') void declarer(m);
        else recommencer();
      },
    });
  };

  const reprendreConfirmation = async (m: number) => {
    const demande = ++demandeRef.current;
    paroleRef.current = false;
    setParole('enCours');
    const reussie = await paroleConfirmationTerminee(
      () => rendreMessage(resoudreMessage('CAI_OUVERTURE_ECHEC'), dire),
    );
    if (!vivantRef.current || demandeRef.current !== demande) return;
    if (!reussie) {
      paroleRef.current = false;
      setParole('echec');
      return;
    }
    paroleRef.current = true;
    setParole('reussie');
    ecouterConfirmation(m, demande);
  };

  // LA CONFIRMATION EST DITE PUIS ÉCOUTÉE — le même ordre que partout (MIC-01
  // : rien n'est écouté tant que Tantie parle). « non » → on re-demande le
  // montant (elle s'est entendue mal dire), jamais on ne déclare à sa place.
  const demanderConfirmation = (m: number) => {
    const demande = ++demandeRef.current;
    paroleRef.current = false;
    setMontant(m);
    setEtape('confirmation');
    setParole('enCours');
    arreterCommandes();
    void (async () => {
      const reussie = await paroleConfirmationTerminee(
        () => rendreMessage(resoudreMessage('CAI_OUVERTURE_CONFIRMER', { montant: m }), dire),
      );
      if (!reussie) {
        if (vivantRef.current && demandeRef.current === demande) setParole('echec');
        return;
      }
      if (!vivantRef.current || demandeRef.current !== demande) return;
      paroleRef.current = true;
      setParole('reussie');
      ecouterConfirmation(m, demande);
    })();
  };

  const declarer = async (m: number) => {
    if (enCours || !paroleRef.current) return;
    const demande = ++demandeRef.current;
    paroleRef.current = false;
    arreterCommandes();
    setEnCours(true);
    try {
      const resultat = await tentativeRef.current.executer(() => onFondDeclare(m));
      if (!vivantRef.current || demandeRef.current !== demande || resultat.etat !== 'echec') return;
      setErreurOuverture(true);
      await reprendreConfirmation(m);
      // Le parent dit MARCHAND_007 (« ta journée est ouverte avec... ») et
      // referme le flux : une seule voix pour l'accusé de réception.
    } finally {
      if (vivantRef.current) setEnCours(false);
    }
  };

  const recommencer = () => {
    demandeRef.current += 1;
    paroleRef.current = false;
    arreterCommandes();
    tentativeRef.current = creerTentativeOuverture();
    setMontant(null);
    setApercu(null);
    setEtape('fond');
    setParole('reussie');
    setErreurOuverture(false);
    setTour((t) => t + 1);
  };

  const annuler = () => {
    demandeRef.current += 1;
    paroleRef.current = false;
    arreterCommandes();
    onFermer();
  };

  const compterAMain = () => {
    demandeRef.current += 1;
    paroleRef.current = false;
    arreterCommandes();
    onManuel();
  };

  const ecouterEncore = () => {
    const message = etape === 'fond'
      ? questionFond
      : montant === null ? null : resoudreMessage('CAI_OUVERTURE_CONFIRMER', { montant });
    if (message && (etape === 'fond' || parole === 'reussie')) void rendreMessage(message, dire);
  };

  const enEcoute = etape === 'fond' ? ecouteMicro : ecoute;
  const montantAffiche = etape === 'confirmation' ? montant : apercu;
  const texteBulle = etape === 'fond'
    ? questionFond.texte
    : montant === null ? '' : resoudreMessage('CAI_OUVERTURE_CONFIRMER', { montant }).texte;
  const indication = etape === 'fond'
    ? (ecouteMicro ? 'Je t’écoute…' : 'Tantie te parle')
    : ecoute ? 'Réponds « oui » ou « non »'
      : parole === 'enCours' ? 'Tantie relit le montant' : 'Tantie a fini de parler';
  const aide = etape === 'fond'
    ? (apercu === null ? 'Dis le montant, ou touche le micro'
      : 'Appuie sur « J’ai fini de parler » quand tu as terminé')
    : parole === 'enCours' ? 'Tantie relit le montant…' : 'Réponds en parlant, ou touche un bouton';
  const libelleDate = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const dateJour = libelleDate.charAt(0).toUpperCase() + libelleDate.slice(1);

  const debloque = !enCours && parole === 'reussie';

  // LE MODAL VIT HORS DE LA PAGE. Monté dans `commerce-home-redesign`, il
  // héritait de `.commerce-home-redesign > div > *` : `margin-inline: 32px`
  // sur desktop, donc une bande de 32 px non couverte à gauche et un
  // débordement à droite. `createPortal` sur `document.body` le rend enfin
  // solidaire de la fenêtre ; `margin: 0` ferme la porte si un parent
  // s'intercale un jour.
  const contenu = (
    <div role="dialog" aria-modal="true" aria-label="Ouvrir ma caisse"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, height: '100dvh', margin: 0, boxSizing: 'border-box', overflow: 'hidden', display: 'flex', justifyContent: 'center', isolation: 'isolate',
        background: 'radial-gradient(120% 60% at 50% -10%, var(--commerce-orange-50) 0%, var(--commerce-paper) 62%), linear-gradient(180deg, var(--commerce-surface) 0%, var(--commerce-paper) 46%)' }}>
      <div style={{ width: '100%', maxWidth: 480, height: '100%', minHeight: 0, boxSizing: 'border-box',
        display: 'flex', flexDirection: 'column', overflowY: 'auto', overscrollBehavior: 'contain',
        padding: 'max(10px, env(safe-area-inset-top)) clamp(12px, 4.4vw, 18px) max(14px, env(safe-area-inset-bottom))' }}>
        {enEcoute && <span role="status" aria-label="Écoute en cours" style={TEXTE_SR}>Écoute en cours</span>}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 'clamp(14px, 4.2vw, 15px)', fontWeight: 900, color: 'var(--encre)' }}>Ouvre ta caisse</div>
          <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={annuler} aria-label="Plus tard"
            style={{ width: CIBLE, height: CIBLE, borderRadius: '50%', border: 0, cursor: 'pointer',
              background: 'rgba(0,0,0,.05)', color: 'var(--encre-3)', display: 'grid', placeItems: 'center' }}>
            <X size={18} aria-hidden="true" />
          </motion.button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 2 }}>
          <span style={{ padding: '6px 12px', borderRadius: 999, border: '1px solid var(--commerce-line)',
            background: 'rgba(255,255,255,.7)', color: 'var(--encre-3)', fontSize: 12, fontWeight: 800 }}>
            {dateJour}
          </span>
        </div>

        <MedaillonTantie ecoute={enEcoute}
          legende={etape === 'confirmation'
            ? (ecoute ? 'TANTIE T’ÉCOUTE' : 'TANTIE A ENTENDU')
            : (ecouteMicro ? 'TANTIE T’ÉCOUTE' : 'TANTIE NANTI LOU')} />

        <BulleTantie texte={texteBulle} indication={indication} ecoute={enEcoute} />

        <MontantFond montant={montantAffiche} ecoute={enEcoute} aide={aide} />

        <div style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 6 }}>
          {etape === 'fond' ? (
            <>
              <BoutonDirePrix
                key={tour}
                onMontant={demanderConfirmation}
                onMontantIntermediaire={setApercu}
                ouvrirToutSeul
                question={questionFond.texte}
                messageQuestion={questionFond}
                dire={dire}
                cleSilence="CAI_OUVERTURE_SILENCE"
                cleMicro="CAI_OUVERTURE_MIC"
                cleReseau="CAI_OUVERTURE_WEB"
                variante="micro"
                libelleRepos="Parle maintenant"
                libelleEcoute="J’ai fini de parler"
                onEcouteChange={setEcouteMicro}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <ActionSecondaire icone={<Calculator size={17} />} libelle="Compter à la main" onClick={compterAMain} />
                <ActionSecondaire icone={<Volume2 size={17} />} libelle="Écouter encore"
                  onClick={ecouterEncore} disabled={ecouteMicro} />
              </div>
            </>
          ) : parole === 'echec' ? (
            <>
              <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--encre-3)' }}>
                La confirmation n’a pas pu être dite. Réessaie ou reviens.
              </p>
              {erreurOuverture && (
                <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--encre-3)' }}>
                  {resoudreMessage('CAI_OUVERTURE_ECHEC').texte}
                </p>
              )}
              <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={() => {
                if (montant === null) return;
                if (erreurOuverture) void reprendreConfirmation(montant);
                else demanderConfirmation(montant);
              }}
                style={{ minHeight: 56, borderRadius: 16, border: `2px solid ${ACTION}`, background: 'white',
                  color: ACTION, fontFamily: 'inherit', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>
                {erreurOuverture ? 'Réessayer la parole' : 'Réessayer'}
              </motion.button>
            </>
          ) : (
            <>
              {erreurOuverture && (
                <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--encre-3)' }}>
                  {resoudreMessage('CAI_OUVERTURE_ECHEC').texte}
                </p>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={recommencer} disabled={!debloque}
                  style={{ flex: 0.9, minHeight: 'clamp(52px, 9vw, 60px)', borderRadius: 16, border: '2px solid var(--commerce-line)',
                    background: 'white', color: 'var(--encre)', fontFamily: 'inherit', fontSize: 'clamp(15px, 4.2vw, 16px)', fontWeight: 900,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    cursor: debloque ? 'pointer' : 'wait' }}>
                  <X size={20} aria-hidden="true" /> Non, je redis
                </motion.button>
                <motion.button type="button" whileTap={{ scale: 0.96 }}
                  onClick={() => montant != null && void declarer(montant)} disabled={!debloque}
                  style={{ flex: 1.25, minHeight: 'clamp(52px, 9vw, 60px)', borderRadius: 16, border: '2px solid var(--caisse-vert)',
                    background: 'var(--caisse-vert)', color: 'white', fontFamily: 'inherit', fontSize: 'clamp(15px, 4.2vw, 16px)', fontWeight: 900,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    boxShadow: '0 8px 20px rgba(30,122,58,.28)', cursor: debloque ? 'pointer' : 'wait' }}>
                  {enCours ? <Loader size={20} aria-hidden="true" /> : <Check size={21} aria-hidden="true" />}
                  {erreurOuverture ? 'Réessayer l’ouverture' : 'Oui, c’est ça'}
                </motion.button>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <ActionSecondaire icone={<Calculator size={17} />} libelle="Compter à la main" onClick={compterAMain} />
                <ActionSecondaire icone={<Volume2 size={17} />} libelle="Écouter encore"
                  onClick={ecouterEncore} disabled={ecoute} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? contenu : createPortal(contenu, document.body);
}
