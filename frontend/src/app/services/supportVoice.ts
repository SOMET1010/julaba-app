/**
 * supportVoice.ts — Synthèse vocale pour la page Support & Aide Jùlaba
 *
 * Package : @jtsage/piper-tts-web (déjà installé, 0 dépendance, ~485 ko)
 * But : Lire les phrases d'aide, FAQ, canaux contact, et instructions Tantie
 *
 * Voix : Piper WASM — française constante, fonctionne sur Chrome/Edge/Safari
 * Fallback : speechSynthesis navigateur si Piper indisponible
 */

import { speakPiper } from './piperTts';
// Toutes les fonctions utilisent speakPiper importé ci-dessus.

// ── Pharmace des phrases voix Support ────

export const PHRASES_SUPPORT = {
  // Accueil page Support
  ACCUEIL:
    'Bienvenue sur le support Jùlaba. Je peux vous aider à trouver des réponses, à contacter l\'équipe ou à créer un ticket.',

  // FAQ
  FAQ_01:
    'Comment ouvrir ma journée de vente ? Depuis le dashboard, appuyez sur "Ouvrir la journée" et saisissez votre fond de caisse initial.',
  FAQ_02:
    'Comment consulter mon solde ? Votre solde s\'affiche en haut de votre dashboard dans la carte portefeuille.',
  FAQ_03:
    "J'ai un problème de connexion. Vérifiez votre connexion internet. Si le problème persiste, essayez de vous déconnecter et reconnectez-vous.",
  FAQ_04:
    'Comment signaler une transaction incorrecte ? Ouvrez un ticket de support en bas de cette page avec le détail de la transaction concernée.',

  // Canaux de contact
  CONTACT:
    'Nous contacter. Vous pouvez nous appeler au +225 27 20 00 00 00 du lundi au vendredi de 8h à 18h, ou nous écrire sur WhatsApp au 0700000000.',

  // Ticket créé
  TICKET_CREER:
    'Votre ticket a été créé avec succès. Notez votre numéro : JLB-XXXXXX. Vous pourrez suivre les réponses du support depuis cette page.',

  // Suivi ticket
  NUMERO:
    'Pour suivre un ticket, saisissez votre numéro JLB-XXXXXX et appuyez surChercher.',

  // Erreur non compris
  ERREUR:
    'Désolé, je n\'ai pas bien compris. Rapprochez le téléphone et redis-moi votre question.',

  // ➕ NOUVELLE PHRASE : Instruction Tantie
  TANTIE_APPUIE:
    'Appuie sur Tantie Nanti Lou. Elle va t\'aider à vendre.',
};

// ── Lancement automatique des phrases ────

/**
 * Lit automatiquement les phrases de support selon l'état courant.
 * À appeler quand le composant SupportContact est monté (useEffect).
 * @param activeTab - Onglet actif : 'nouveau' | 'suivre' | 'formulaire'
 * @param ticketNumero - Numéro de ticket si suivi
 */
export async function lirePhrasesSupport(
  activeTab: 'nouveau' | 'suivre' | 'formulaire' = 'nouveau',
  ticketNumero?: string
): Promise<void> {
  // Lecture de l'accueil au chargement
  await speakPiper(PHRASES_SUPPORT.ACCUEIL);

  // Lecture contextual selon l'onglet
  switch (activeTab) {
    case 'nouveau':
      // Lire la première FAQ par défaut
      await speakPiper(PHRASES_SUPPORT.FAQ_01);
      break;

    case 'suivre':
      if (ticketNumero) {
        // Remplacer le placeholder dans la phrase NUMERO
        const numeroPhrase = PHRASES_SUPPORT.NUMERO.replace('JLB-XXXXXX', ticketNumero);
        await speakPiper(numeroPhrase);
      } else {
        await speakPiper(PHRASES_SUPPORT.ERREUR);
      }
      break;

    case 'formulaire':
      // Rien de spécifique à lire automatiquement
      // (le formulaire sera lu au fur et à mesure des interactions)
      break;
  }
}

/**
 * Lit spécifiquement l'instruction Tantie quand le modal s'affiche.
 * @param isVisible - Vrai quand le modal TantieSagesseModal est affiché
 */
export async function lireInstructionTantie(isVisible: boolean): Promise<void> {
  if (!isVisible) return Promise.resolve();
  return speakPiper(PHRASES_SUPPORT.TANTIE_APPUIE);
}

/**
 * Alias pour compatibilité avec les anciens appeis.
 */
export const { ACCUEIL, FAQ_01, FAQ_02, FAQ_03, FAQ_04, CONTACT, TICKET_CREER, NUMERO, ERREUR, TANTIE_APPUIE } =
  PHRASES_SUPPORT;