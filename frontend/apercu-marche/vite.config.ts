/**
 * Aperçu visuel du marché virtuel — parcours acheteur en 8 étapes, voix du
 * navigateur. Racine DÉDIÉE : « / » montre le parcours, sans backend, sans
 * connexion, sans écriture. Les contextes applicatifs sont remplacés par des
 * stubs (voir stubs/) : aucune requête réseau au chargement.
 *
 * Utilisé par `scripts/capture-marche.mjs` (captures) et par la prévisualisation
 * du bac à sable (port 3000). `npm run build` continue de lire ../vite.config :
 * ni cette config ni ce dossier n'entrent dans le bundle de production.
 */
import { defineConfig, mergeConfig } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import base from '../vite.config';

const ici = dirname(fileURLToPath(import.meta.url));
const stub = (nom: string) => resolve(ici, 'stubs', `${nom}.tsx`);

export default defineConfig(async (env) => {
  const config = typeof base === 'function' ? await base(env) : base;
  return mergeConfig(config, {
    root: ici,
    resolve: {
      alias: [
        { find: /^(.*\/)?AppContext$/, replacement: stub('AppContext') },
        { find: /^(.*\/)?UserContext$/, replacement: stub('UserContext') },
        { find: /^(.*\/)?CommandeContext$/, replacement: stub('CommandeContext') },
      ],
    },
    server: { host: '0.0.0.0', port: 3000, strictPort: true, allowedHosts: true },
  });
});
