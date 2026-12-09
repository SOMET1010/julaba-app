/**
 * L'HABILLAGE DE L'OUVERTURE DE CAISSE — propositions 2 et 3.
 *
 * Trois morceaux seulement, sans logique : le médaillon de Tantie, sa bulle,
 * et le montant au centre. `OuvertureCaisseVoix` garde la mécanique (dictée,
 * confirmation, openDay) ; ce fichier ne décide rien.
 *
 * LE MÉDAILLON, LA BULLE ET L'ÉGALISEUR ONT DÉMÉNAGÉ — 09/12/2026. Ils sont
 * désormais le langage d'écoute de TOUS les gestes vocaux, donc ils vivent
 * dans `EcouteTantie.tsx`. Ce fichier les réexporte pour que l'ouverture ne
 * change pas d'import, et garde ce qui n'appartient qu'à elle : le montant et
 * les actions secondaires.
 *
 * RÈGLE TENUE ICI : rien d'important ne vit uniquement en texte. Le montant
 * est écrit en très grand ET relu par Tantie ; chaque action porte une icône
 * et un mot ; l'état d'écoute a un égaliseur ET une phrase. Un écran muet
 * serait pire qu'un écran absent.
 */
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { ORANGE_VOIX, PastilleEcoute } from './EcouteTantie';

// Le langage d'écoute partagé — une seule définition, dans EcouteTantie.
export { BulleTantie, Equaliseur, MedaillonTantie, ORANGE_VOIX } from './EcouteTantie';

export const ACTION = ORANGE_VOIX;
const ENCRE = 'var(--encre)';
const ENCRE_3 = 'var(--encre-3)';
const LIGNE = 'var(--commerce-line)';
const VERT_FONCE = 'var(--caisse-vert-fonce)';

/** Le montant tel qu'on l'écrit : jamais `|| 0`, jamais un zéro inventé. */
export function montantLisible(montant: number): string {
  return Math.round(montant).toLocaleString('fr-FR');
}

/**
 * Le montant au centre. Vide, il montre « — » et non zéro : une donnée pas
 * encore dite n'est pas une réponse (ACC-03).
 */
export function MontantFond({ montant, ecoute, aide }: { montant: number | null; ecoute: boolean; aide: string }) {
  const vide = montant === null;
  return (
    <div style={{ flex: '0 0 auto', minHeight: 210, display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '18px 0 10px' }}>
      <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: ENCRE_3 }}>
        Fond de caisse
      </div>
      <div style={{ marginTop: 6, fontSize: vide ? 'clamp(30px, 10vw, 40px)' : 'clamp(32px, 12vw, 46px)',
        lineHeight: 1.05, fontWeight: 900, letterSpacing: vide ? 0 : '-.03em', fontVariantNumeric: 'tabular-nums',
        color: vide ? 'var(--encre-4)' : VERT_FONCE }}>
        {vide ? '—' : montantLisible(montant)}
        <span style={{ fontSize: 'clamp(18px, 6vw, 26px)', fontWeight: 900, marginLeft: 4 }}>F</span>
      </div>
      {ecoute ? (
        <div style={{ marginTop: 10 }}><PastilleEcoute /></div>
      ) : (
        <p style={{ margin: '8px 0 0', fontSize: 13, fontWeight: 700, color: ENCRE_3, textAlign: 'center' }}>
          {aide}
        </p>
      )}
    </div>
  );
}

/** Une action secondaire : icône + mot, cible de 48 px. */
export function ActionSecondaire({ icone, libelle, onClick, disabled }: {
  icone: ReactNode; libelle: string; onClick: () => void; disabled?: boolean;
}) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={onClick} disabled={disabled}
      style={{ flex: 1, minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
        padding: '0 8px', borderRadius: 14, border: `1.5px solid ${LIGNE}`,
        background: 'rgba(255,255,255,.72)', color: ENCRE, fontFamily: 'inherit',
        fontSize: 13.5, fontWeight: 800, cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.45 : 1 }}>
      <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', color: ENCRE_3 }}>{icone}</span>
      {libelle}
    </motion.button>
  );
}
