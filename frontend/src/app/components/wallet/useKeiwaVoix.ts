/**
 * KEIWA — voix dans le NAVIGATEUR (Web Speech API).
 *
 * Mêmes briques que le marché virtuel, volontairement sans backend ni
 * service cloud :
 *   · la reconnaissance : `SpeechRecognition` / `webkitSpeechRecognition`
 *     du navigateur (Chrome, Edge, Safari…), en `fr-FR` — « la voix du
 *     navigateur », disponible même hors-ligne côté application ;
 *   · la voix de Tantie : `speechSynthesis` avec la première voix
 *     française disponible, pour relire les confirmations du portefeuille.
 *
 * Le mode `demo` (aperçu visuel / captures) simule une reconnaissance :
 * le micro s'anime, l'exemple de l'écran s'affiche puis l'action est
 * jouée. Il n'ouvre jamais le micro — le banc de capture n'a pas de
 * périphérique.
 *
 * Les erreurs sont explicites : sans API (Firefox), sans permission, ou
 * sans parole reçue, l'écran dit quoi faire au lieu de rester silencieux.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import * as vtrace from '../../utils/voiceTrace';
import { recoWebDispo } from '../../voice-offline/webReco';
import * as audioManager from '../../services/audioManager';
import { startLiveDictation } from '../../voice-offline/offlineStt';
import { CONTRAINTES_MICRO_DICTEE } from '../../services/contraintesMicro';

export interface OptionsUseKeiwaVoix {
  /** Simulation pour l'aperçu : aucun micro, aucune API. */
  demo?: boolean;
  /** Exemple de phrase de l'écran, joué en mode démo. */
  exemple?: string;
  /** Maintient l'overlay d'écoute ouvert (captures d'écran). */
  forceEcoute?: boolean;
  /** Transcript affiché d'emblée (captures d'écran). */
  transcriptInitial?: string;
  /** Action à jouer quand une phrase est comprise. */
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

export function useKeiwaVoix({
  demo = false,
  exemple = '',
  forceEcoute = false,
  transcriptInitial = '',
  onCommande,
}: OptionsUseKeiwaVoix) {
  const [enEcoute, setEnEcoute] = useState(forceEcoute);
  const [transcript, setTranscript] = useState(transcriptInitial);
  const [erreur, setErreur] = useState('');
  const reconnaissance = useRef<Reconnaissance | null>(null);
  const minuteur = useRef<number | null>(null);
  // Le repli Sherpa (APK hors ligne) rend un handle { stop } et non une
  // instance SpeechRecognition : il vit à côté, coupé par le même `arreter`.
  const arretSherpaRef = useRef<(() => void) | null>(null);
  const minuteurSherpa = useRef<number | null>(null);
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
    // LE REPLI SHERPA se coupe par le même geste que la reconnaissance Web.
    try { arretSherpaRef.current?.(); } catch { /* déjà arrêtée */ }
    arretSherpaRef.current = null;
    setEnEcoute(false);
  }, [viderMinuteur]);

  /** Dictée Sherpa hors-ligne (APK) quand la reconnaissance Web manque.
   * Même contrat que la reconnaissance Web : transcript en direct, commande
   * sur la première phrase finale, filet de 12 s. */
  const ecouterSherpa = useCallback(async () => {
    try {
      setErreur(''); setTranscript(''); setEnEcoute(true);
      const flux = await navigator.mediaDevices.getUserMedia(CONTRAINTES_MICRO_DICTEE);
      const handle = await startLiveDictation(flux, (texte, estFinal) => {
        const propre = (texte || '').trim();
        if (propre) setTranscript(propre);
        if (estFinal && propre) {
          vtrace.ecoute('fin', 'useKeiwaVoix.sherpa', { moteur: 'sherpa', texte: propre });
          arreter();
          onCommandeRef.current(propre);
        }
      });
      arretSherpaRef.current = () => {
        if (minuteurSherpa.current !== null) { window.clearTimeout(minuteurSherpa.current); minuteurSherpa.current = null; }
        try { flux.getTracks().forEach((t) => t.stop()); } catch { /* déjà coupé */ }
        void handle.stop();
      };
      vtrace.ecoute('debut', 'useKeiwaVoix.sherpa', { moteur: 'sherpa', lang: 'fr-FR' });
      // Filet : une écoute qui ne se referme jamais retient le micro.
      minuteurSherpa.current = window.setTimeout(() => { arreter(); }, 12000);
    } catch {
      setErreur("La voix n'est pas disponible ici. Touche les boutons du portefeuille, ou réessaie.");
      setEnEcoute(false);
    }
  }, [arreter]);

  const ecouter = useCallback(() => {
    if (demo) {
      // Simulation : l'overlay s'ouvre, l'exemple s'affiche, l'action se joue.
      setTranscript('');
      setErreur('');
      setEnEcoute(true);
      minuteur.current = window.setTimeout(() => {
        const texte = exemple || "Combien j'ai sur mon Keiwa ?";
        setTranscript(texte);
        onCommandeRef.current(texte);
        minuteur.current = window.setTimeout(() => setEnEcoute(false), 1400);
      }, 1600);
      return;
    }
    const Constructeur = recoWebDispo() ? constructeurReconnaissance() : null;
    if (!Constructeur) {
      // APK HORS LIGNE (ou navigateur sans SpeechRecognition) : Sherpa, le
      // moteur hors-ligne de l'APK, prend le relais. Avant : un message
      // d'erreur et plus rien.
      console.info('[JULABA][KEIWA_VOIX] SpeechRecognition indisponible → dictée Sherpa hors ligne');
      vtrace.info('useKeiwaVoix', { repli: 'sherpa', raison: 'SpeechRecognition indisponible' });
      void ecouterSherpa();
      return;
    }
    try {
      const instance = new Constructeur();
      instance.lang = 'fr-FR';
      instance.interimResults = true;
      instance.continuous = false;
      instance.maxAlternatives = 1;
      instance.onstart = () => { setEnEcoute(true); setTranscript(''); setErreur(''); };
      instance.onresult = (evenement: any) => {
        let texte = '';
        for (let i = evenement.resultIndex ?? 0; i < evenement.results.length; i++) {
          texte += evenement.results[i][0].transcript;
        }
        const propre = texte.trim();
        setTranscript(propre);
        const dernier = evenement.results[evenement.results.length - 1];
        if (dernier?.isFinal && propre) {
          setEnEcoute(false);
          onCommandeRef.current(propre);
        }
      };
      instance.onerror = (evenement: any) => {
        const code = String(evenement?.error ?? '');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setErreur('Autorise le micro dans ton navigateur pour piloter ton Keiwa à la voix.');
        } else if (code === 'no-speech') {
          setErreur("Je n'ai rien entendu. Essaie encore, plus près du micro.");
        } else if (code !== 'aborted') {
          setErreur('Le micro a rencontré un problème. Réessaie.');
        }
        setEnEcoute(false);
      };
      instance.onend = () => { setEnEcoute(false); reconnaissance.current = null; };
      reconnaissance.current = instance;
      instance.start();
    } catch {
      setErreur('Impossible de démarrer le micro. Réessaie.');
      setEnEcoute(false);
    }
  }, [demo, exemple, ecouterSherpa]);

  /** Voix de Tantie : consigne portée par l'audioManager de l'appli.
   *
   * APK : `window.speechSynthesis` est MUET dans la WebView Android — la
   * consigne ne s'entendait pas (et le micro, ouvert par le « Écouter » de
   * l'accueil Keiwa, s'ouvrait AVANT elle). On passe par l'audioManager :
   * synthèse NATIVE Sherpa sur l'APK, clips Tantie le cas échéant, puis Piper
   * et la voix du navigateur sur le web. */
  const parler = useCallback((texte: string) => {
    const propre = texte.trim();
    if (!propre) return;
    try {
      void audioManager.speak(propre, { priority: 'user' });
    } catch {
      /* voix indisponible : silence, jamais un plantage */
    }
  }, []);

  useEffect(() => () => { arreter(); }, [arreter]);

  return { enEcoute, transcript, erreur, ecouter, arreter, parler, setTranscript, setErreur };
}
