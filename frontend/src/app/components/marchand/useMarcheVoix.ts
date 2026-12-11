/**
 * Marché virtuel — voix dans le NAVIGATEUR (Web Speech API).
 *
 * Deux briques indépendantes, volontairement sans backend ni service cloud :
 *   · la reconnaissance : `SpeechRecognition` / `webkitSpeechRecognition` du
 *     navigateur (Chrome, Edge, Safari…), en `fr-FR` — c'est la « voix du
 *     navigateur » demandée pour le marché, disponible même hors-ligne côté
 *     application (aucun appel réseau à JÙLABA) ;
 *   · la voix de Tata : `speechSynthesis` avec la première voix française
 *     disponible, pour relire les confirmations courtes.
 *
 * Le mode `demo` (aperçu visuel / captures) simule une reconnaissance : le
 * micro s'anime, l'exemple de l'étape s'affiche puis l'action est jouée. Il
 * n'ouvre jamais le micro — le banc de capture n'a pas de périphérique.
 *
 * Les erreurs sont explicites : sans API (Firefox), sans permission, ou sans
 * parole reçue, l'écran dit quoi faire au lieu de rester silencieux.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import * as vtrace from '../../utils/voiceTrace';
import { recoWebDispo } from '../../voice-offline/webReco';

export interface OptionsUseMarcheVoix {
  /** Simulation pour l'aperçu : aucun micro, aucune API. */
  demo?: boolean;
  /** Exemple de commande de l'étape, joué en mode démo. */
  exemple?: string;
  /** Maintient l'overlay d'écoute ouvert (captures d'écran). */
  forceEcoute?: boolean;
  /** Transcript affiché d'emblée (captures d'écran). */
  transcriptInitial?: string;
  /** Action à jouer quand une commande finale est comprise. */
  onCommande: (texte: string) => void;
}

type Reconnaissance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((evenement: any) => void) | null;
  onerror: ((evenement: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};

type ConstructeurReconnaissance = new () => Reconnaissance;

function constructeurReconnaissance(): ConstructeurReconnaissance | null {
  const fenetre = window as unknown as Record<string, unknown>;
  return (fenetre.SpeechRecognition ?? fenetre.webkitSpeechRecognition) as ConstructeurReconnaissance | null;
}

/** Choisit une voix française si le navigateur en a une. */
function voixFrancaise(): SpeechSynthesisVoice | null {
  try {
    const voix = window.speechSynthesis.getVoices();
    return voix.find((v) => v.lang?.toLowerCase().startsWith('fr')) ?? null;
  } catch {
    return null;
  }
}

export function useMarcheVoix({
  demo = false,
  exemple = '',
  forceEcoute = false,
  transcriptInitial = '',
  onCommande,
}: OptionsUseMarcheVoix) {
  const [enEcoute, setEnEcoute] = useState(forceEcoute);
  const [transcript, setTranscript] = useState(transcriptInitial);
  const [erreur, setErreur] = useState('');
  const reconnaissance = useRef<Reconnaissance | null>(null);
  const minuteur = useRef<number | null>(null);
  const onCommandeRef = useRef(onCommande);
  onCommandeRef.current = onCommande;

  const viderMinuteur = useCallback(() => {
    if (minuteur.current !== null) {
      window.clearTimeout(minuteur.current);
      minuteur.current = null;
    }
  }, []);

  const arreter = useCallback(() => {
    viderMinuteur();
    try { reconnaissance.current?.abort(); } catch { /* déjà arrêtée */ }
    reconnaissance.current = null;
    setEnEcoute(false);
  }, [viderMinuteur]);

  const ecouter = useCallback(() => {
    if (demo) {
      // Simulation : l'overlay s'ouvre, l'exemple s'affiche, l'action se joue.
      setTranscript('');
      setErreur('');
      setEnEcoute(true);
      minuteur.current = window.setTimeout(() => {
        const texte = exemple || 'Je cherche du riz';
        setTranscript(texte);
        onCommandeRef.current(texte);
        minuteur.current = window.setTimeout(() => setEnEcoute(false), 1400);
      }, 1600);
      return;
    }
    const Constructeur = recoWebDispo() ? constructeurReconnaissance() : null;
    if (!Constructeur) {
      console.warn('[JULABA][VENTE_VOIX] SpeechRecognition indisponible', {
        speechRecognition: typeof (window as any).SpeechRecognition,
        webkitSpeechRecognition: typeof (window as any).webkitSpeechRecognition,
      });
      vtrace.erreur('useMarcheVoix', 'SpeechRecognition indisponible');
      setErreur("La voix n'est pas disponible dans ce navigateur. Essaie Chrome ou Safari, ou tape ta recherche.");
      return;
    }
    try {
      const instance = new Constructeur();
      instance.lang = 'fr-FR';
      instance.interimResults = true;
      instance.continuous = false;
      instance.maxAlternatives = 1;
      instance.onstart = () => {
        console.info('[JULABA][VENTE_VOIX] SpeechRecognition démarré', { lang: instance.lang });
        vtrace.ecoute('debut', 'useMarcheVoix', { moteur: 'SpeechRecognition', lang: instance.lang });
        setEnEcoute(true); setTranscript(''); setErreur('');
      };
      instance.onresult = (evenement: any) => {
        let texte = '';
        for (let i = evenement.resultIndex ?? 0; i < evenement.results.length; i++) {
          texte += evenement.results[i][0].transcript;
        }
        const propre = texte.trim();
        console.info('[JULABA][VENTE_VOIX] résultat', { texte: propre, final: !!evenement.results[evenement.results.length - 1]?.isFinal });
        vtrace.info('STT_INTERIM', { source: 'useMarcheVoix', texte: propre });
        setTranscript(propre);
        const dernier = evenement.results[evenement.results.length - 1];
        if (dernier?.isFinal && propre) {
          setEnEcoute(false);
          onCommandeRef.current(propre);
        }
      };
      instance.onerror = (evenement: any) => {
        const code = String(evenement?.error ?? '');
        console.error('[JULABA][VENTE_VOIX] erreur SpeechRecognition', code);
        vtrace.erreur('useMarcheVoix.SpeechRecognition', code || 'erreur inconnue');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setErreur("Autorise le micro dans ton navigateur pour commander à la voix.");
        } else if (code === 'no-speech') {
          setErreur("Je n'ai rien entendu. Essaie encore, plus près du micro.");
        } else if (code !== 'aborted') {
          setErreur('Le micro a rencontré un problème. Réessaie.');
        }
        setEnEcoute(false);
      };
      instance.onend = () => {
        console.info('[JULABA][VENTE_VOIX] SpeechRecognition terminé');
        vtrace.ecoute('fin', 'useMarcheVoix', { moteur: 'SpeechRecognition' });
        setEnEcoute(false); reconnaissance.current = null;
      };
      reconnaissance.current = instance;
      console.info('[JULABA][VENTE_VOIX] lancement SpeechRecognition', { lang: instance.lang });
      instance.start();
    } catch (error) {
      console.error('[JULABA][VENTE_VOIX] démarrage impossible', error);
      vtrace.erreur('useMarcheVoix.start', error);
      setErreur('Impossible de démarrer le micro. Réessaie.');
      setEnEcoute(false);
    }
  }, [demo, exemple]);

  /** Voix de Tata : lecture courte en français, silencieuse si aucune voix. */
  const parler = useCallback((texte: string, apresLecture?: () => void) => {
    const propre = texte.trim();
    if (!propre || !('speechSynthesis' in window)) { apresLecture?.(); return; }
    try {
      const synthese = window.speechSynthesis;
      synthese.cancel();
      // Certains navigateurs suspendent la file audio après une navigation ou
      // tant qu'aucun geste utilisateur n'a déverrouillé la synthèse vocale.
      // `resume()` est sans effet secondaire si la synthèse est déjà active.
      synthese.resume();
      const proposition = new SpeechSynthesisUtterance(propre);
      proposition.lang = 'fr-FR';
      proposition.rate = 1.02;
      proposition.pitch = 1.04;
      proposition.onend = () => apresLecture?.();
      proposition.onerror = () => apresLecture?.();
      const voix = voixFrancaise();
      if (voix) proposition.voice = voix;
      synthese.speak(proposition);
    } catch {
      // La reconnaissance reste utilisable même si la synthèse est bloquée.
      apresLecture?.();
    }
  }, []);

  useEffect(() => () => { arreter(); }, [arreter]);

  return { enEcoute, transcript, erreur, ecouter, arreter, parler, setTranscript, setErreur };
}
