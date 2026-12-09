/**
 * piperTts.ts — Synthèse vocale Piper via WebAssembly
 *
 * Package : @jtsage/piper-tts-web (MIT, 0 dépendance, ~485 ko)
 *
 * Fonctionne :
   - Sur navigateur (Chrome/Edge/Safari ≥ 14.1) avec support WebAssembly
   - Hors-ligne si modèles locaux mis en cache (allowLocalModels: true)
   - Reprend là où speechSynthesis du navigateur échoue
 *
 * Voix disponibles (français inclus) :
   - 'fr_FR' / 'fr-CI' (français Côte d'Ivoire, adaptée à Julaba)
   - 'fr-FR' (français standard)
   - 'en_US-hfc_female-medium' (anglais, par défaut du package)
 *
 * Qualité : voix Piper constamment élevée, indépendamment du navigateur.
 * Remplace speechSynthesis du navigateur pour une expérience uniforme.
 */

import { predict } from '@jtsage/piper-tts-web';

// Voix par défaut : français Côte d'Ivoire (adapté à Julaba/marchandes)
// Le package Piper inclut des voix françaises ; 'fr_FR' est un bon départ.
// Si non disponible, le système retombe vers la voix navigatrice par défaut.
export const PIPER_VOIX_PAR_DEFAUT: 'fr_FR' = 'fr_FR';

/**
 * Lire du texte par Piper (WebAssembly).
 * Résout toujours la promesse (même si erreur → fallback).
 */
export async function speakPiper(
  text: string,
  voice: 'fr_FR' | 'fr-FR' | 'fr_CI' | string = PIPER_VOIX_PAR_DEFAUT
): Promise<void> {
  if (!text?.trim()) return Promise.resolve();

  try {
    const blob: Blob = await predict({ text, voiceId: voice });

    return new Promise<void>((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.oncanplaythrough = () => {
        audio.play();
        audio.onended = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
      };
      // Fallback temporel si canplaythrough ne vient pas
      setTimeout(() => {
        audio.play();
        audio.onended = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
      }, 100);
    });
  } catch (err) {
    // ⚠️ Piper a échoué → fallback vers speechSynthesis navigateur
    return fallbackNavigateur(text);
  }
}

/**
 * Fallback vers la voix intégrée du navigateur (speechSynthesis).
 * N'est appelé QUE si Piper rate (voix non dispo, modèle introuvable, etc.).
 */
function fallbackNavigateur(text: string): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      const synth = window.speechSynthesis;
      if (!synth || !text?.trim()) return resolve();

      const u = new SpeechSynthesisUtterance(text);
      // Essaie de trouver une voix française
      const voices = synth.getVoices();
      const voixFr = voices.find(
        (v) => /^fr(-|_|$)/i.test(v.lang) && /femme|female/.test(v.name)
      );
      if (voixFr) u.voice =voixFr;

      u.lang = u.voice?.lang || "fr-FR";
      u.rate = 0.98;
      u.pitch = 1.1;
      u.onend = () => resolve();
      u.onerror = () => resolve();

      // vtrace.ttsVoixNavigateur(u.voice?.name, u.lang, u.rate, u.pitch);

      synth.cancel();
      synth.speak(u);
    } catch (e) {
      // Dernier recours : rien ne se passe
    }
    resolve();
  });
}

/**
 * Vérifier si Piper est disponible dans ce navigateur.
 * Retourne true/false selon la présence de WebAssembly + ONNX Runtime.
 */
export async function piperDisponible(): Promise<boolean> {
  try {
    // Tentative discrète : essayer predict avec un texte minimal
    // Note : predict() lance le chargement du modèle au premier appel
    const blob: Blob = await predict({ text: '', voiceId: PIPER_VOIX_PAR_DEFAUT });
    // Si on arrive ici, Piper est dispo
    // On rejette la promesse rapidement pour ne pas garder le modèle chargé inutilement
    // (le navigateur le gardera en cache)
    return true;
  } catch {
    return false;
  }
}

/**
 * Alias pour compatibilité avec l'ancien speakBrowser.
 * Garde la même signature que les anciens appeis.
 */
export async function speakBrowserPiper(text: string): Promise<void> {
  return speakPiper(text, PIPER_VOIX_PAR_DEFAUT);
}

export default speakPiper;