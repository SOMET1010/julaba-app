import { playTataChoice, resolveLocalVoiceChoice } from "./localVoiceChoice.js";

let failures = 0;
function ok(condition: boolean, label: string): void {
  if (condition) console.log(`  ✓ ${label}`);
  else { failures++; console.error(`  ✗ ${label}`); }
}

// Nouveau choix : clip s'il existe, sinon fallback vers texte/voix navigateur
const withClip = resolveLocalVoiceChoice("/voix/tata/ui-128.mp3", "texte de test");
ok(withClip.mode === "clip_ou_texte", "un clip Tata avec texte en repli donne le mode clip_ou_texte");
ok(withClip.clipUrl === "/voix/tata/ui-128.mp3", "l'URL du clip est conservée");

// Sans clip URL → mode clip_ou_texte avec texte
const withoutClip = resolveLocalVoiceChoice(null, "texte de secours");
ok(withoutClip.mode === "clip_ou_texte", "sans clip URL, le mode est clip_ou_texte");
 // Type narrowing manuel : TypeScript ne narrow pas automatiquement après le check ci-dessus
 ok(withoutClip.text === "texte de secours", "le texte de repli est bien transmis");

// withClip a mode "clip_ou_texte" → lecture du clip (le texte est en repli)
let reads1 = 0;
await playTataChoice(withClip, async () => { reads1++; });
ok(reads1 === 1, "un clip Tata avec repli produit une seule lecture");

// withoutClip a mode "clip_ou_texte" → voix navigateur/lancement du texte
let reads2 = 0;
await playTataChoice(withoutClip, async () => { reads2++; });
ok(reads2 === 1, "sans clip Tata, la voix navigateur/lance le texte");

console.log(failures === 0 ? "\nChoix B de voix locale validé." : `\n${failures} échec(s).`);