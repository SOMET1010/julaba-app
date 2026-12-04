// __SW_BUILD__ est remplacé au build par « <hash> · <date> » (voir vite.config).
// Chaque déploiement change donc ces octets → le navigateur détecte la nouvelle
// version et l'appli se met à jour toute seule. En dev (placeholder non remplacé)
// on retombe sur une valeur fixe.
const BUILD = '__SW_BUILD__'.indexOf('__SW') === 0 ? 'dev' : '__SW_BUILD__';
const CACHE_NAME = 'julaba-' + BUILD;
const STATIC_ASSETS = ['/', '/index.html'];

// Liste des chunks de route à PRÉ-CHARGER (injectée au build par vite.config).
// Permet d'ouvrir n'importe quelle page HORS-LIGNE, même jamais visitée en ligne
// → « vendre sans réseau » sans planter. En dev (placeholder non remplacé), [].
function _safeParse(s) { try { return JSON.parse(s); } catch { return []; } }
const PRECACHE = _safeParse('__PRECACHE_JSON__');

// Clips de la VOIX de Tata Nanti Lou (~7 Mo, injectés au build). Pré-chargés à
// l'installation → la marchande entend Tata même HORS-LIGNE dès le premier jour.
// (Le modèle Vosk ~40 Mo reste, lui, à installation consentie : trop lourd pour
// être poussé d'office sur des données mobiles.)
const PRECACHE_VOICE = _safeParse('__PRECACHE_VOICE_JSON__');

function offlineResponse() {
  return new Response('', { status: 503, statusText: 'Offline' });
}

// ── INSTALL ────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try { await cache.addAll(STATIC_ASSETS); } catch (e) { /* tolérant */ }
    // Pré-cache des pages : tolérant aux échecs (un chunk manquant ne bloque pas
    // l'installation). addAll échouerait en bloc → on ajoute un par un.
    await Promise.allSettled(PRECACHE.map((u) => cache.add(u)));
    // Pré-cache de la VOIX de Tata : idem, un par un et tolérant. On n'attend PAS
    // que ce soit fini pour activer (waitUntil ci-dessus couvre déjà l'essentiel) ;
    // ces 7 Mo se remplissent en tâche de fond sans retarder la 1re ouverture.
    Promise.allSettled(PRECACHE_VOICE.map((u) => cache.add(u)));
  })());
  self.skipWaiting();
});

// ── ACTIVATE ───────────────────────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// ── FETCH ──────────────────────────────────────────────────────
// Stratégie pensée pour le HORS-LIGNE d'une vendeuse au réseau instable :
//  • /assets/* (fichiers de build au nom haché, donc immuables) → CACHE D'ABORD :
//    servis instantanément, même hors-ligne ou en réseau très faible. Une nouvelle
//    version = de nouveaux noms de fichiers, donc aucun risque de servir du périmé.
//  • navigation / le reste (index.html…) → RÉSEAU D'ABORD, repli sur le cache :
//    on récupère les mises à jour en ligne, et l'appli s'ouvre quand même hors-ligne.
//  • /api et /backoffice → jamais mis en cache (données fraîches / sécurité).
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api')) return;
  if (url.pathname.startsWith('/backoffice')) return;

  // /assets/* = build haché immuable ; /voix/* = clips vocaux immuables (la voix
  // de Tata). Les deux → CACHE D'ABORD : lecture INSTANTANÉE et hors-ligne. Un clip
  // absent du cache est récupéré puis mémorisé (garnissage progressif si l'install
  // n'a pas tout pris).
  // /images/* rejoint /assets/ et /voix/ — B6, 21/09/2026. Ces fichiers sont
  // stables (icônes et pictogrammes de l'interface) et ils étaient servis
  // « réseau d'abord » : sur un réseau mort mais pas coupé, chaque affichage
  // attendait le délai d'expiration avant de retomber sur le cache. Ils ne sont
  // PAS pré-cachés pour autant — ils ne coûtent rien à l'installation et se
  // garnissent au premier affichage, puis restent disponibles hors ligne.
  const isHashedAsset = url.pathname.startsWith('/assets/')
    || url.pathname.startsWith('/voix/')
    || url.pathname.startsWith('/images/');

  if (isHashedAsset) {
    // CACHE D'ABORD
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            void caches.open(CACHE_NAME)
              .then((cache) => cache.put(event.request, clone))
              .catch(() => { /* cache indisponible : la réponse réseau reste valide */ });
          }
          return response;
        }).catch(() => caches.match(event.request).catch(() => null)).then((fallback) => fallback || offlineResponse());
      }).catch(() => offlineResponse())
    );
    return;
  }

  // RÉSEAU D'ABORD (navigation, index.html, images publiques…)
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response;
        }
        const clone = response.clone();
        void caches.open(CACHE_NAME)
          .then((cache) => cache.put(event.request, clone))
          .catch(() => { /* cache indisponible : la réponse réseau reste valide */ });
        return response;
      })
      .catch(() =>
        caches.match(event.request).catch(() => null).then((cached) => {
          if (cached) return cached;
          if (event.request.mode !== 'navigate') return offlineResponse();
          return caches.match('/index.html').catch(() => null).then((index) => index || offlineResponse());
        })
      ).catch(() => offlineResponse())
  );
});

// ── PUSH NOTIFICATION ──────────────────────────────────────────
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: 'Julaba', body: event.data.text() };
  }

  const title   = data.title   || 'Julaba';
  const options = {
    body:    data.body    || data.message || '',
    icon:    data.icon    || '/images/tantie-sagesse-icon.png',
    badge:   '/images/tantie-sagesse-icon.png',
    vibrate: [200, 100, 200],
    tag:     data.tag     || 'julaba-notif',
    renotify: true,
    data: {
      url: data.url || '/',
      notifId: data.notifId || null,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ── NOTIFICATION CLICK ─────────────────────────────────────────
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          await client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            await client.navigate(targetUrl);
          }
          return;
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
