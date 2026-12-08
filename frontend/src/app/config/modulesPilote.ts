/**
 * MODULES HORS PILOTE QUI PORTENT DE L'ARGENT — MASQUÉS, PAS SUPPRIMÉS.
 *
 * DÉCISION DE PATRICK, 07/10/2026 : « Masque les modules hors pilote qui
 * portent des actions d'argent, sans rien supprimer (drapeau ou garde de
 * route). Ne touche à aucun fichier du périmètre gelé de l'argent. »
 *
 * Elle tranche l'« À DÉFINIR » de `docs/pilote/GO-PILOTE-JULABA.md` (« Hors
 * pilote ne veut pas dire inoffensif ») : une marchande qui ouvre Keiwa, une
 * tontine ou le marché virtuel pendant deux semaines d'usage réel peut y
 * DÉBITER, CRÉDITER, TRANSFÉRER, PAYER ou COTISER — hors de la caisse, hors du
 * protocole, hors de toute garde du pilote.
 *
 * LE CRITÈRE, ET IL EST UNIQUE : un module est masqué s'il est hors pilote ET qu'un
 * de ses écrans peut faire bouger de l'argent (ou le déclarer payé). Les
 * écrans sans argent — caisse, ventes, stock, dépenses, clôture, et tout ce
 * qui, chez le producteur, la coopérative, l'identificateur ou le back-office,
 * ne fait que consulter ou tenir un registre — restent ouverts.
 * Exception explicite : le wallet personnel de l'identificateur est demandé
 * dans le périmètre métier pour alimenter son compte et payer ses cotisations;
 * il est servi sous son namespace et n'est pas le Keiwa de négoce masqué ici.
 *
 * UN SEUL DRAPEAU, LU À LA CONSTRUCTION : `VITE_JULABA_MODULES_HORS_PILOTE`.
 *   · absent, vide, `false`, n'importe quoi d'autre → MASQUÉ (le défaut) ;
 *   · exactement `true` → VISIBLE, pour un build de démonstration.
 * Le défaut est le côté sûr : l'APK (`.github/workflows/apk.yml`) est construit
 * sans ce drapeau et aucun autre fichier de build du dépôt ne le pose, donc
 * tout build livré
 * masque — sans qu'il faille se souvenir de rien. Rallumer exige un geste
 * explicite, sur un build explicite.
 *
 * DEUX EFFETS, UNE SEULE LISTE (`MODULES_HORS_PILOTE`) :
 *   1. la GARDE DE ROUTE (`RootLayout`) renvoie vers l'accueil du profil toute
 *      URL masquée — lien profond, notification, voix, bouton oublié : aucune
 *      porte dérobée, même depuis un fichier gelé qu'on n'a pas le droit
 *      d'éditer (UniversalProfil, TantieSagesseModal…) ;
 *   2. les MENUS et TUILES qu'on peut éditer retirent leurs entrées via
 *      `cheminMasque()` / `moduleVisible()`, pour qu'aucune porte ne mène à
 *      un rebond.
 * La garde est la ceinture, les menus sont les bretelles : la garde seule
 * suffit à la sûreté, les menus évitent un bouton qui « ne fait rien ».
 *
 * RIEN N'EST SUPPRIMÉ : les routes de `routes.tsx` sont toutes là, les écrans
 * aussi, le back aussi. Le jour où un module entre au pilote, on retire SA
 * ligne ici — et c'est tout.
 *
 * `test:modules-pilote` prouve les deux sens du drapeau.
 */

/** Le nom du drapeau, écrit une seule fois. */
export const DRAPEAU_MODULES_HORS_PILOTE = 'VITE_JULABA_MODULES_HORS_PILOTE';

export type ModuleHorsPilote =
  | 'keiwa'
  | 'tontines'
  | 'protection-sociale'
  | 'cotisation-cooperative'
  | 'commandes'
  | 'marche-virtuel'
  | 'paiement-public';

export type SousProfilMarchand = 'grossiste' | 'demi_grossiste' | 'detaillant' | null | undefined;

function estParcoursB2BMarchand(chemin: string): boolean {
  return chemin === '/marchand/marche'
    || chemin.startsWith('/marchand/marche/')
    || chemin === '/marchand/commandes'
    || chemin.startsWith('/marchand/commandes/');
}

function estParcoursKeiwaMarchand(chemin: string): boolean {
  return chemin === '/marchand/keiwa' || chemin.startsWith('/marchand/keiwa/');
}

/** Les parcours B2B sont une capacité métier des deux sous-profils amont.
 * Le détaillant reste volontairement hors de ces routes, même lorsqu'un build
 * de démonstration ouvre d'autres modules. */
export function moduleB2BAutorise(chemin: string, sousProfil?: SousProfilMarchand): boolean {
  if (sousProfil !== 'grossiste' && sousProfil !== 'demi_grossiste') return false;
  return estParcoursB2BMarchand(chemin);
}

interface RegleMasque {
  module: ModuleHorsPilote;
  /** `prefixe` couvre la route ET ses sous-routes ; `exact` la seule route. */
  mode: 'prefixe' | 'exact';
  chemin: string;
}

/** Les profils dont l'espace porte les routes Keiwa soumises au masquage des
 *  modules de marché hors pilote. Le wallet personnel de l'identificateur est
 *  une capacité métier dédiée (recharge + cotisations sociales) : ses routes
 *  restent ouvertes et ne sont pas assimilées au Keiwa de négoce. */
const PROFILS_KEIWA = ['marchand', 'producteur', 'cooperative', 'institution'] as const;

/**
 * LA LISTE — et le POURQUOI de chaque ligne, constaté dans le code le 07/10.
 */
export const MODULES_HORS_PILOTE: readonly RegleMasque[] = [
  // KEIWA — portefeuille : transfert, paiements, banque, carte. Débite et
  // crédite un wallet réel. « HORS PILOTE, contrainte permanente » (GO-PILOTE).
  // Le préfixe couvre `/keiwa` et ses 5 sous-routes, sur les 4 profils.
  ...PROFILS_KEIWA.map((p): RegleMasque => ({ module: 'keiwa', mode: 'prefixe', chemin: `/${p}/keiwa` })),
  // Le tableau de bord Keiwa du back-office CRÉDITE et DÉBITE des wallets à la
  // main (boCreditWallet / boDebitWallet). Le reste du back-office reste ouvert.
  { module: 'keiwa', mode: 'prefixe', chemin: '/backoffice/keiwa' },

  // TONTINES — « Cotiser » : épargne tournante en argent réel.
  { module: 'tontines', mode: 'prefixe', chemin: '/marchand/tontines' },

  // PROTECTION SOCIALE — RETIRÉE DE LA LISTE (19/11/2026, arbitrage Patrick
  // devant l'anomalie recette « le clic renvoie à l'accueil »). Le SEUL motif
  // du masquage était le mode « keiwa » de l'écran, qui débittait le wallet —
  // ce mode est RETIRÉ DE L'ÉCRAN (ProtectionSociale.tsx). Espèces et mobile
  // money sont déclaratifs : aucun mouvement de wallet. Le module ne fait plus
  // bouger d'argent → il n'a plus sa place ici. Le backend garde sa garde
  // keiwa (autorité, cérémonie transactionnelle) ; le front n'offre plus la
  // voie. Si un jour un écran de ce module redevient monétaire, on remet SA
  // ligne ici — et c'est tout.

  // MA COOPÉRATIVE (marchand) — « Payer ma cotisation : 25 000 FCFA »
  // (POST /cooperatives/cotisation, qui la marque payée). EXACT, pas préfixe :
  // `/marchand/cooperative/besoin` (soumettre un besoin) ne porte aucun argent.
  { module: 'cotisation-cooperative', mode: 'exact', chemin: '/marchand/cooperative' },

  // COMMANDES (marchand, producteur, coopérative) — ReceptionPaiementModal et
  // « Récupérer keiwa » appellent POST /commandes/:id/paiement, qui fait
  // passer l'argent du wallet acheteur au wallet vendeur. Ce n'est PAS le
  // registre des crédits clientes de la caisse : celui-là vit dans
  // `ventes-passees` / `resume-caisse`, et reste ouvert.
  // Exception B2B : RootLayout ouvre cette route pour grossiste et
  // demi_grossiste ; le détaillant reste masqué hors drapeau.
  { module: 'commandes', mode: 'prefixe', chemin: '/marchand/commandes' },
  { module: 'commandes', mode: 'prefixe', chemin: '/producteur/commandes' },
  { module: 'commandes', mode: 'prefixe', chemin: '/cooperative/commandes' },

  // MARCHÉ VIRTUEL (marchand) — panier + « Mode de paiement » actif : keiwa
  // avec PIN contre le solde du wallet, mobile money, carte.
  // Exception B2B : seuls les profils grossiste/demi_grossiste passent la
  // garde hors drapeau ; le détaillant ne voit pas le marché acheteur.
  { module: 'marche-virtuel', mode: 'prefixe', chemin: '/marchand/marche' },

  // PAIEMENT PUBLIC — `/pay/:marchandId` est le paiement par QR d'un client
  // vers le wallet d'une marchande ; `/pay/*` et `/paiement/*` en sont les
  // retours de prestataire. Hors session : renvoi vers `/`.
  { module: 'paiement-public', mode: 'prefixe', chemin: '/pay' },
  { module: 'paiement-public', mode: 'prefixe', chemin: '/paiement' },
];

/**
 * Lit le drapeau de construction. Vite remplace l'expression par un littéral
 * au build ; hors Vite (tsx, Node), `import.meta.env` n'existe pas — on retombe
 * alors sur l'environnement du processus, pour que le test puisse prouver les
 * DEUX sens du drapeau. Le `try` garantit qu'un import hors Vite ne jette pas.
 */
export function lireDrapeauModulesHorsPilote(): string | undefined {
  try {
    const v = import.meta.env.VITE_JULABA_MODULES_HORS_PILOTE;
    if (v !== undefined) return String(v);
  } catch {
    /* hors Vite : import.meta.env absent */
  }
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[DRAPEAU_MODULES_HORS_PILOTE];
}

/** `true` seulement si le drapeau vaut EXACTEMENT `true` : tout le reste masque. */
export function modulesHorsPiloteVisibles(drapeau: string | undefined = lireDrapeauModulesHorsPilote()): boolean {
  return drapeau === 'true';
}

/** Retire le `/` final et la query/le hash : `/marchand/keiwa/` ≡ `/marchand/keiwa`. */
function normaliser(chemin: string): string {
  const sansSuffixe = chemin.split(/[?#]/)[0] || '/';
  return sansSuffixe.length > 1 ? sansSuffixe.replace(/\/+$/, '') : sansSuffixe;
}

/** Le module masqué que touche ce chemin, ou `null`. */
export function moduleDuChemin(chemin: string): ModuleHorsPilote | null {
  const c = normaliser(chemin);
  for (const r of MODULES_HORS_PILOTE) {
    if (c === r.chemin) return r.module;
    if (r.mode === 'prefixe' && c.startsWith(r.chemin + '/')) return r.module;
  }
  return null;
}

/** Ce chemin est-il masqué dans CE build ? */
export function cheminMasque(chemin: string, visibles: boolean = modulesHorsPiloteVisibles(), sousProfil?: SousProfilMarchand): boolean {
  // Le marché/les commandes sont réservés aux deux sous-profils B2B, même si
  // le drapeau global ouvre les modules pour une recette technique.
  if (estParcoursB2BMarchand(chemin)) {
    // Sans sous-profil (appel legacy ou test de configuration), conserver la
    // sémantique du drapeau global. Une session marchande chargée passe
    // toujours par le chemin profile-aware avec une valeur explicite.
    return sousProfil === undefined ? !visibles : !moduleB2BAutorise(chemin, sousProfil);
  }
  // KEIWA est un module métier des trois sous-profils marchands. Il reste
  // fermé aux sessions sans sous-profil explicite (fail-closed).
  if (estParcoursKeiwaMarchand(chemin)) {
    return sousProfil === undefined ? !visibles : !['grossiste', 'demi_grossiste', 'detaillant'].includes(sousProfil || '');
  }
  return !visibles && moduleDuChemin(chemin) !== null;
}

/** Ce module est-il visible dans CE build ? (pour une tuile qui ne porte pas de chemin) */
export function moduleVisible(_module: ModuleHorsPilote, visibles: boolean = modulesHorsPiloteVisibles()): boolean {
  return visibles;
}

/**
 * L'accueil du profil d'un chemin : `/marchand/keiwa/carte` → `/marchand`.
 * Le back-office a son tableau de bord ; le paiement public, hors profil,
 * repart de la porte d'entrée unique `/` (EntryGate).
 */
export function accueilDuProfil(chemin: string): string {
  const premier = normaliser(chemin).split('/')[1] ?? '';
  if (premier === 'backoffice') return '/backoffice/dashboard';
  if (['marchand', 'producteur', 'cooperative', 'institution', 'identificateur'].includes(premier)) return `/${premier}`;
  return '/';
}

/**
 * LA GARDE : où renvoyer ce chemin, ou `null` s'il est ouvert. Pure — c'est
 * `RootLayout` qui en fait un `<Navigate replace>`.
 */
export function redirectionHorsPilote(chemin: string, visibles: boolean = modulesHorsPiloteVisibles(), sousProfil?: SousProfilMarchand): string | null {
  return cheminMasque(chemin, visibles, sousProfil) ? accueilDuProfil(chemin) : null;
}

/** Retire d'une liste de menu les entrées dont le chemin est masqué. */
export function sansModulesMasques<T extends { path: string }>(items: T[], visibles: boolean = modulesHorsPiloteVisibles()): T[] {
  return items.filter((i) => !cheminMasque(i.path, visibles));
}
