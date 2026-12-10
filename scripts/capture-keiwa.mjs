/**
 * Captures du portefeuille KEIWA — la maquette « un portefeuille qui
 * rassure », écran par écran, avec la voix de Tantie.
 *
 * Prérequis : l'aperçu Vite tourne sur 127.0.0.1:3000
 *   cd frontend && npx vite --config apercu-keiwa/vite.config.ts
 *
 * Sortie : download/captures-keiwa/*.png — viewport EXACT 390×844 @2x
 * (émulation CDP : Chrome headless refuse moins de 500 px de large, une
 * capture naïve coupait le design). Trois vues par écran :
 *   · l'écran tel quel ;
 *   · l'overlay d'écoute (micro simulé) ;
 *   · la bulle « Tu as dit : « … » » après reconnaissance.
 *
 * Aucune dépendance : Node 22+ fournit WebSocket, Chrome est déjà présent.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = '/home/z/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome';
const ORIGINE = 'http://127.0.0.1:3000';
const SORTIES = '/home/z/my-project/download/captures-keiwa';
const PORT = 9334;
const LARGEUR = 390;
const HAUTEUR = 844;
const ECHELLE = 2;

const ETAPES = [
  ['accueil', '01-accueil', "Combien j'ai sur mon Keiwa ?"],
  ['recharger', '02-recharger', 'Vingt-cinq mille francs'],
  ['retirer', '03-retirer', 'Retirer cinq mille francs'],
  ['envoyer', '04-envoyer', 'Dix mille francs à Michelle'],
  ['relecture', '05-relecture-pin', 'Un deux trois quatre, puis valide'],
  ['reussi', '06-envoye', 'Retourner à mon Keiwa'],
  ['mouvements', '07-mouvements', 'Montre-moi les entrées'],
  ['banque', '08-banque', "Combien j'ai mis de côté ?"],
  ['carte', '09-carte', 'Verrouille ma carte'],
  ['qr', '10-qr', 'Partage mon QR'],
  ['scanner', '11-scanner', 'Place le QR dans le cadre'],
  ['reception-qr', '12-reception-qr', 'Dix mille francs'],
  ['activation', '13-activation', "Commencer l'activation"],
];

const dormir = (ms) => new Promise((resolu) => setTimeout(resolu, ms));

mkdirSync(SORTIES, { recursive: true });

const profil = mkdtempSync(join(tmpdir(), 'kw2-cdp-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--hide-scrollbars', '--mute-audio', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profil}`, 'about:blank',
], { stdio: 'ignore' });

try {
  let cible = null;
  for (let i = 0; i < 120 && !cible; i++) {
    try {
      const reponse = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const pages = await reponse.json();
      cible = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl) ?? null;
    } catch { /* Chrome démarre */ }
    if (!cible) await dormir(150);
  }
  if (!cible) throw new Error('Chrome CDP ne répond pas.');

  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  const attentes = new Map();
  const evenements = [];
  let curseur = 0;
  ws.addEventListener('message', (evenement) => {
    const message = JSON.parse(evenement.data);
    if (message.id && attentes.has(message.id)) {
      const { resolue, rejetee } = attentes.get(message.id);
      attentes.delete(message.id);
      if (message.error) rejetee(new Error(JSON.stringify(message.error)));
      else resolue(message.result);
    } else if (message.method) {
      evenements.push(message);
    }
  });
  await new Promise((resolu, rejetee) => {
    ws.addEventListener('open', resolu, { once: true });
    ws.addEventListener('error', rejetee, { once: true });
  });
  const envoyer = (methode, parametres = {}) => new Promise((resolue, rejetee) => {
    const id = ++curseur;
    attentes.set(id, { resolue, rejetee });
    ws.send(JSON.stringify({ id, method: methode, params: parametres }));
  });

  await envoyer('Page.enable');
  await envoyer('Emulation.setDeviceMetricsOverride', {
    width: LARGEUR, height: HAUTEUR, deviceScaleFactor: ECHELLE, mobile: true,
  });
  await envoyer('Emulation.setTouchEmulationEnabled', { enabled: false });

  const capturer = async (url, fichier) => {
    evenements.length = 0;
    await envoyer('Page.navigate', { url });
    for (let i = 0; i < 60; i++) {
      if (evenements.some((e) => e.method === 'Page.loadEventFired')) break;
      await dormir(100);
    }
    await dormir(1100); // polices + animation d'entrée de l'écran
    const { data } = await envoyer('Page.captureScreenshot', { format: 'png' });
    writeFileSync(fichier, Buffer.from(data, 'base64'));
    console.log(`Capture : ${fichier}`);
  };

  for (const [ecran, nom, exemple] of ETAPES) {
    const base = `${ORIGINE}/?ecran=${encodeURIComponent(ecran)}`;
    await capturer(base, join(SORTIES, `${nom}.png`));
    await capturer(`${base}&voix=ecoute`, join(SORTIES, `${nom}-voix-ecoute.png`));
    await capturer(
      `${base}&voix=dire&dit=${encodeURIComponent(exemple)}`,
      join(SORTIES, `${nom}-voix-dit.png`),
    );
  }

  console.log('Terminé :', SORTIES);
} finally {
  chrome.kill('SIGTERM');
}
