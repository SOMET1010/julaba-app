/**
 * LE DESIGN D'ÉCOUTE EST UN SEUL — 09/12/2026.
 * Lancer : npm run test:design-ecoute
 *
 * LA DEMANDE : « le design d'écoute doit être comme pour ouvrir la caisse,
 * pour tout ce qui est action avec la voix ». L'ouverture avait gagné son
 * habillage (médaillon, anneaux, bulle, égaliseur) ; les autres gestes
 * vocaux montraient encore un `Loader` qui tourne — deux langues pour un
 * seul fait, « on t'écoute ».
 *
 * CE GARDE LIT LE SOURCE, comme les autres gardes d'écran : il fige le
 * câblage du langage partagé, pas les couleurs ni les libellés.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ici = dirname(fileURLToPath(import.meta.url));
const lire = (nom: string) => readFileSync(join(ici, nom), 'utf-8');

let echecs = 0;
const ok = (c: boolean, quoi: string, detail = '') => {
  console.log(`  ${c ? '✓' : '✗'} ${quoi}`);
  if (!c) { echecs++; if (detail) console.log(`     ${detail}`); }
};

console.log('\n[1] Une seule source pour le langage d\'écoute');
const ecoute = lire('EcouteTantie.tsx');
for (const piece of ['Equaliseur', 'AnneauxEcoute', 'MedaillonTantie', 'BulleTantie', 'PastilleEcoute']) {
  ok(new RegExp(`export function ${piece}\\b`).test(ecoute), `${piece} est défini dans EcouteTantie.tsx`);
}
const ouverture = lire('OuvertureCaisseEcran.tsx');
ok(!/export function (Equaliseur|MedaillonTantie|BulleTantie)\b/.test(ouverture),
   'OuvertureCaisseEcran ne redéfinit rien : il réexporte la source unique');
ok(/export \{[^}]*MedaillonTantie[^}]*\} from '\.\/EcouteTantie'/.test(ouverture),
   'et il réexporte le médaillon pour que l\'ouverture garde son import');

console.log('\n[2] Tous les gestes vocaux prennent ce langage');
const surfaces = [
  'BoutonDirePrix', 'BoutonDireNom', 'BoutonDireProduit', 'BoutonDireQuantite',
  'BoutonDireUnite', 'BoutonDireDepenseVisuel', 'MicroVenteCaisse', 'EcranEcoutePleinEcran',
];
for (const nom of surfaces) {
  const src = lire(`${nom}.tsx`);
  ok(/from '\.\/EcouteTantie'/.test(src), `${nom} importe le langage partagé`);
  ok(!/ecoute \? <Loader/.test(src), `${nom} n'utilise plus un Loader comme preuve d'écoute`);
}

console.log('\n[3] La vente montre la présence de Tantie pendant l\'écoute');
const micro = lire('MicroVenteCaisse.tsx');
ok(/isRecording && <AnneauxEcoute/.test(micro), 'les anneaux entourent le portrait tant qu\'on écoute');
ok(/isRecording \? <Equaliseur/.test(micro), 'l\'égaliseur remplace le haut-parleur dans la bulle pendant l\'écoute');

console.log(echecs === 0
  ? '\n✅ Un seul design d\'écoute pour toutes les actions vocales.\n'
  : `\n❌ ${echecs} échec(s)\n`);
process.exit(echecs === 0 ? 0 : 1);
