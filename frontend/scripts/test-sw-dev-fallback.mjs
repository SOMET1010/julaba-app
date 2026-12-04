import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url));
const main = readFileSync(join(ici, '..', 'src', 'main.tsx'), 'utf-8');
const sw = readFileSync(join(ici, '..', 'public', 'sw.js'), 'utf-8');

const checks = [
  [
    /if\s*\(import\.meta\.env\.DEV\)/.test(main),
    'le développement n’enregistre pas le service worker de production',
  ],
  [
    /getRegistration\(['"]\/['"]\)/.test(main) && /reg\.unregister\(\)/.test(main),
    'un service worker JULABA déjà enregistré est retiré en développement',
  ],
  [
    /event\.request\.mode\s*!==\s*['"]navigate['"]/.test(sw)
      && (/return\s+Response\.error\(\)/.test(sw) || /return\s+offlineResponse\(\)/.test(sw)),
    'un échec de ressource ne reçoit jamais index.html comme faux module',
  ],
  [
    /caches\.match\(['"]\/index\.html['"]\)/.test(sw),
    'le repli SPA hors ligne reste disponible pour la navigation',
  ],
];

let failures = 0;
for (const [passed, message] of checks) {
  console.log(`${passed ? '✅' : '❌'} ${message}`);
  if (!passed) failures++;
}

process.exit(failures ? 1 : 0);
