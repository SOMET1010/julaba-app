export type LocalVoiceChoice =
  | { mode: "clip"; clipUrl: string; text?: never }
  | { mode: "clip_ou_texte"; clipUrl?: string | null; text: string };

/**
 * Le choix prioritaire : clip Tata s'il est disponible ET enregistré,
 * sinon la voix de secours (navigateur). On passe toujours le texte
 * afin que speakClipOrText puisse faire le repli automatiquement.
 * @returns Toujours muni d'un champ `text` (vide si pas de clip).
 */
export function resolveLocalVoiceChoice(
  clipUrl?: string | null,
  text?: string | null
): LocalVoiceChoice {
  if (!clipUrl || !text) return { mode: "clip_ou_texte", clipUrl, text: text ?? "" };
  // Clip existant → on essaie d'abord le clip, mais on garde le texte en repli
  return { mode: "clip_ou_texte", clipUrl, text };
}

export async function playTataChoice(
  choice: LocalVoiceChoice,
  playClip: (clipUrl: string) => Promise<void>,
): Promise<void> {
  if (choice.mode === "clip") await playClip(choice.clipUrl);
}
