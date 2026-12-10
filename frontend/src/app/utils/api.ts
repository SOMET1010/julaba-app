/**
 * JULABA — Configuration API centralisée
 * Toutes les URLs doivent utiliser cette constante
 */

export type PlateformeJulaba = 'web' | 'android' | 'ios';

export interface ContexteApi {
  /** `VITE_API_URL`, injectée au build. */
  viteApiUrl?: string;
  /** Web, ou application native empaquetée (Capacitor). */
  plateforme: PlateformeJulaba;
  /** `window.location.hostname`. */
  hostname: string;
}

/**
 * Cible par défaut lorsque `VITE_API_URL` n'est pas fournie au build.
 */
export const URL_API_PAR_DEFAUT = 'https://julaba-dev.ansut.ci/api/v1';

/** Origines servies par Vite pendant le développement local. */
const HOTE_LOCAL = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * Où l'application doit-elle parler ?
 *
 * LE CAS QUI MOTIVE CETTE FONCTION : dans un APK, la page est servie par
 * Capacitor depuis `localhost`. Un chemin RELATIF comme `/api/v1` y designe
 * donc les fichiers embarques dans le telephone — pas un backend. Sans
 * `VITE_API_URL` injectee au build, l'ancienne version retombait sur ce
 * chemin relatif et l'APK etait une coquille : aucune requete n'atteignait
 * jamais un serveur, sans le moindre message.
 *
 * Sans configuration, l'application utilise la cible de développement Azure.
 *
 * Fonction PURE (aucune lecture de `window` ni de `import.meta`) pour etre
 * testable — voir api.test.mts.
 */
export function resoudreUrlApi(ctx: ContexteApi): { url: string; natifSansConfiguration: boolean } {
  // 1) Valeur injectee au build (ideal) — VITE_API_URL.
  const injectee = (ctx.viteApiUrl ?? '').trim();
  if (injectee) return { url: injectee, natifSansConfiguration: false };

  // En développement web, garder les appels sur la même origine permet à
  // Vite de les proxifier vers le backend local (et évite d'authentifier les
  // comptes locaux contre la base Azure de développement).
  if (ctx.plateforme === 'web' && HOTE_LOCAL.has(ctx.hostname.toLowerCase())) {
    return { url: '/api/v1', natifSansConfiguration: false };
  }

  // Cible Azure de développement utilisée par défaut sur web et natif.
  return { url: URL_API_PAR_DEFAUT, natifSansConfiguration: false };
}

/** Plateforme reelle, via le pont global de Capacitor (meme mecanisme que
 *  voice-offline/nativeStt.ts). `web` des que le pont est absent. */
function plateformeCourante(): PlateformeJulaba {
  try {
    const pont = (globalThis as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
    const p = pont?.getPlatform?.();
    return p === 'android' || p === 'ios' ? p : 'web';
  } catch {
    return 'web';
  }
}

function resolveApiUrl(): string {
  const { url } = resoudreUrlApi({
    // `?.` volontaire : hors Vite (tsx, test unitaire) `import.meta.env`
    // n'existe pas, et ce module ne doit pas exploser a l'import.
    viteApiUrl: import.meta.env?.VITE_API_URL,
    plateforme: plateformeCourante(),
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  });
  return url;
}

export const API_URL = resolveApiUrl();
export const BASE_URL = API_URL;
export const API_BASE_URL = API_URL;


export interface ApiResponse<T = any> {
  success?: boolean;
  error?: string;
  details?: string;
  data?: T;
}

/**
 * Récupérer les paramètres système (numéro de support, etc.)
 *
 * API-08 — POURQUOI CET APPEL NE PASSE PAS PAR `apiRequest` (décision du
 * 20/09/2026). Son seul consommateur est `UnregisteredPhone` — l'écran
 * « numéro inconnu » de la connexion, AVANT toute session. Or, côté serveur,
 * `GET /system/settings` vit dans `misc-rest.controller.ts` sous
 * `@UseGuards(JwtAuthGuard, RolesGuard)`, sans `@Public()` : sans session il
 * répond 401, et l'écran garde son numéro de secours (c'est déjà ce qui se
 * passe aujourd'hui, en silence). Le faire passer par la couche ne serait PAS
 * neutre : sur ce 401, `apiRequest` tenterait un rafraîchissement sans jeton
 * puis lèverait `julaba:session-expired` — purge du stockage local et
 * POST /auth/logout — sur un écran qui n'a pas de session. Le vrai défaut est
 * côté serveur (une route consultée avant connexion, gardée par un JWT) : hors
 * périmètre de ce chantier, signalé au registre.
 */
export async function getSystemSettings(): Promise<{
  success?: boolean;
  error?: string;
  settings?: {
    supportPhone?: string;
  };
}> {
  try {
    const response = await fetch(`${API_BASE_URL}/system/settings`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        
      }
    });

    const data = await response.json();
    
    if (!response.ok) {
      return { 
        error: data.error || 'Erreur lors de la récupération des paramètres'
      };
    }

    return { success: true, settings: data.settings };
  } catch (error) {
    return { 
      error: 'Erreur réseau'
    };
  }
}
