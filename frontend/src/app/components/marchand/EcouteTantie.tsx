/**
 * LE LANGAGE D'ÉCOUTE DE TANTIE — un seul, pour tous les gestes vocaux.
 *
 * LA DEMANDE (09/12/2026) : « le design d'écoute doit être comme pour ouvrir
 * la caisse, pour tout ce qui est action avec la voix ». L'ouverture de caisse
 * avait gagné son habillage — médaillon, anneaux, bulle, égaliseur — et les
 * autres gestes vocaux (prix, nom, unité, quantité, produit, dépense, vente)
 * montraient chacun un `Loader` qui tourne. Deux langues pour un même fait :
 * « on t'écoute ».
 *
 * CE FICHIER EST LA SOURCE UNIQUE DE CE LANGAGE. `OuvertureCaisseEcran` le
 * réexporte pour ne rien casser, et les autres écrans l'importent d'ici. Il
 * n'y a pas de logique : que des pièces d'affichage, sans état, sans dette.
 *
 * RÈGLE TENUE ICI : rien d'important ne vit uniquement en texte. L'écoute a un
 * égaliseur ET une phrase ; le médaillon a des anneaux ET une légende. Un
 * écran muet serait pire qu'un écran absent.
 */
import { motion } from 'motion/react';
import { Volume2 } from 'lucide-react';

export const ORANGE_VOIX = 'var(--commerce-action)';
const SURFACE = 'var(--commerce-surface)';
const LIGNE = 'var(--commerce-line)';
const ENCRE = 'var(--encre)';
const ENCRE_3 = 'var(--encre-3)';

/**
 * Quatre barres qui respirent : la preuve visuelle qu'on écoute. Elles
 * prennent la couleur du texte (`currentColor`), donc blanches dans un bouton
 * actif, orange dans une pastille claire.
 */
export function Equaliseur({ hauteur = 14, largeur = 3, ecart = 2 }: {
  hauteur?: number; largeur?: number; ecart?: number;
}) {
  return (
    <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'flex-end', gap: ecart, height: hauteur }}>
      {[0, 1, 2, 3].map((i) => (
        <motion.i key={i} style={{ display: 'block', width: largeur, height: Math.round(hauteur * 0.29), background: 'currentColor', borderRadius: 2 }}
          animate={{ height: [Math.round(hauteur * 0.29), hauteur, Math.round(hauteur * 0.29)] }}
          transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut', delay: i * 0.15 }} />
      ))}
    </span>
  );
}

/**
 * Les deux anneaux qui s'élargissent autour d'une présence (médaillon ou
 * portrait). Le parent DOIT être `position: relative` : les anneaux sont
 * posés en `inset: 0`.
 */
export function AnneauxEcoute({ teinte = ORANGE_VOIX, rayon = '50%', duree = 1.8 }: {
  teinte?: string; rayon?: string; duree?: number;
}) {
  return (
    <>
      {[0, 0.8].map((delay) => (
        <motion.span key={delay} aria-hidden="true"
          style={{ position: 'absolute', inset: 0, border: `2px solid ${teinte}`, borderRadius: rayon, pointerEvents: 'none' }}
          animate={{ scale: [0.9, 1.5], opacity: [0.5, 0] }}
          transition={{ duration: duree, repeat: Infinity, ease: 'easeOut', delay }} />
      ))}
    </>
  );
}

/** Tantie, son visage et ses anneaux quand elle écoute. */
export function MedaillonTantie({ ecoute, legende }: { ecoute: boolean; legende: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 6 }}>
      {/* Taille fluide : 64 px sur un petit téléphone, 96 px au plus large.
          Les anneaux suivent (inset 0), rien n'est calé sur une valeur figée. */}
      <div style={{ position: 'relative', width: 'clamp(64px, 22vw, 96px)', aspectRatio: '1' }}>
        {ecoute && <AnneauxEcoute />}
        <div style={{ position: 'absolute', inset: 0, zIndex: 1, borderRadius: '50%', overflow: 'hidden',
          border: `3px solid ${ORANGE_VOIX}`, background: 'var(--commerce-orange-50)', boxShadow: '0 10px 26px rgba(183,71,37,.25)' }}>
          {/* Le portrait vient de la feuille de style : le banc React tourne
              sous Node et ne sait pas charger un PNG. Même image, même cadrage. */}
          <div role="img" aria-label="Tantie Nanti Lou" className="ouverture-tantie"
            style={{ width: '100%', height: '100%' }} />
        </div>
      </div>
      <div style={{ fontSize: 11, fontWeight: 800, color: ORANGE_VOIX, marginTop: 6, letterSpacing: '.04em' }}>
        {legende}
      </div>
    </div>
  );
}

/** Ce que Tantie dit, et l'état de sa parole (elle parle, elle écoute). */
export function BulleTantie({ texte, indication, ecoute }: { texte: string; indication: string; ecoute: boolean }) {
  return (
    <div style={{ position: 'relative', marginTop: 10, background: SURFACE, border: `1px solid ${LIGNE}`,
      borderRadius: 18, padding: 'clamp(10px, 2.6vw, 13px) clamp(12px, 3.4vw, 15px)',
      boxShadow: '0 6px 18px rgba(51,37,51,.06)' }}>
      <span aria-hidden="true" style={{ position: 'absolute', top: -8, left: '50%', width: 14, height: 14,
        transform: 'translateX(-50%) rotate(45deg)', background: SURFACE,
        borderLeft: `1px solid ${LIGNE}`, borderTop: `1px solid ${LIGNE}` }} />
      <p style={{ margin: 0, fontSize: 'clamp(15px, 4.2vw, 16px)', fontWeight: 800, lineHeight: 1.35,
        textAlign: 'center', color: ENCRE }}>
        {texte}
      </p>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 7,
        fontSize: 11, fontWeight: 800, color: ENCRE_3, textTransform: 'uppercase', letterSpacing: '.07em' }}>
        {ecoute ? <Equaliseur /> : <Volume2 size={13} aria-hidden="true" />}
        {indication}
      </div>
    </div>
  );
}

/**
 * La pastille d'écoute : égaliseur + phrase, sur une seule ligne. C'est le
 * pendant compact du grand médaillon, pour les écrans qui gardent leur
 * structure (boutons « Dire… », vente, dépense).
 */
export function PastilleEcoute({ texte = 'Je t’écoute…', teinte = ORANGE_VOIX, fond = 'rgba(183,71,37,.1)' }: {
  texte?: string; teinte?: string; fond?: string;
}) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '7px 14px',
      borderRadius: 999, background: fond, color: teinte, fontSize: 13, fontWeight: 800, lineHeight: 1 }}>
      <Equaliseur />
      {texte}
    </span>
  );
}
