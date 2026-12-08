/**
 * MODULES HORS PILOTE QUI PORTENT DE L'ARGENT — MASQUÉS, ET ÇA SE PROUVE.
 *
 * DÉCISION DE PATRICK, 07/10/2026 : « Masque les modules hors pilote qui
 * portent des actions d'argent, sans rien supprimer. » Voir modulesPilote.ts.
 *
 * Un masquage qu'on ne vérifie pas se rouvre en silence : une route Keiwa
 * ajoutée pour un nouveau profil, un onglet remis dans roleConfig, et une
 * marchande retrouve un bouton qui débite un wallet. Cette garde prouve les
 * DEUX sens du drapeau `VITE_JULABA_MODULES_HORS_PILOTE` :
 *   · absent (le cas de l'APK et de Render) ⇒ routes renvoyées vers l'accueil
 *     du profil, entrées de menu absentes ;
 *   · `true` (build de démonstration) ⇒ tout est visible.
 *
 * SA LIMITE : elle lit les règles et le SOURCE, pas l'APK rendu. Le contrôle
 * visuel sur le build pilote reste à faire avant J0.
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NOM = 'VITE_JULABA_MODULES_HORS_PILOTE';

// ── SONDE : relancée dans un processus fils, avec ou sans le drapeau ────────
// roleConfig lit le drapeau À L'IMPORT (comme le bundle au build) : pour
// prouver les deux sens, il faut deux processus, pas un seul.
if (process.argv.includes('--sonde')) {
  const { ROLE_CONFIGS } = await import('./roleConfig.js');
  const m = await import('./modulesPilote.js');
  console.log(JSON.stringify({
    marchand: ROLE_CONFIGS.marchand.bottomBar.items.map((i) => i.path),
    producteur: ROLE_CONFIGS.producteur.bottomBar.items.map((i) => i.path),
    visibles: m.modulesHorsPiloteVisibles(),
    redirection: m.redirectionHorsPilote('/marchand/keiwa'),
  }));
  process.exit(0);
}

const {
  MODULES_HORS_PILOTE, modulesHorsPiloteVisibles, redirectionHorsPilote,
  moduleDuChemin, cheminMasque, sansModulesMasques, accueilDuProfil,
} = await import('./modulesPilote.js');

let echecs = 0;
const ok = (c: boolean, m: string) => {
  console.log(`  ${c ? '✓' : '✗'} ${m}`);
  if (!c) echecs++;
};
const lire = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

console.log('\nModules hors pilote qui portent de l\'argent : masqués hors drapeau\n');

console.log('[1] Le drapeau : seul `true` rallume, tout le reste masque');
ok(modulesHorsPiloteVisibles(undefined) === false, 'absent → masqué');
for (const v of ['', 'false', '0', 'TRUE', 'True', 'oui', '1']) {
  ok(modulesHorsPiloteVisibles(v) === false, `« ${v} » → masqué`);
}
ok(modulesHorsPiloteVisibles('true') === true, '« true » → visible');

console.log('\n[2] Drapeau absent : chaque route masquée renvoie à l\'accueil de SON profil');
const MASQUEES: Array<[string, string]> = [
  ['/marchand/keiwa', '/marchand'],
  ['/marchand/keiwa/transfert', '/marchand'],
  ['/producteur/keiwa/paiements', '/producteur'],
  ['/cooperative/keiwa/banque', '/cooperative'],
  ['/institution/keiwa/carte', '/institution'],
  // IDENT-06 (20/10/2026) : l'identificateur est SORTI de PROFILS_KEIWA — ses
  // routes Keiwa ont été retirées de routes.tsx (IDENTIFICATEUR-16, 19/10),
  // le masque n'a plus rien à couvrir sur son namespace. La garde contre une
  // résurrection est l'ABSENCE de route (NotFound), pas le masque : la ligne
  // est déplacée dans la liste OUVERTES ci-dessous.
  ['/backoffice/keiwa', '/backoffice/dashboard'],
  ['/marchand/tontines', '/marchand'],
  ['/marchand/tontines/42', '/marchand'],
  // PROTECTION SOCIALE — SORTIE DU MASQUAGE (19/11/2026, arbitrage Patrick) :
  // le mode keiwa est retiré de l'écran (aucun mouvement de wallet), donc le
  // module ne fait plus bouger d'argent. Les deux lignes sont reclassées dans
  // OUVERTES ci-dessous — décision, pas érosion.
  ['/marchand/cooperative', '/marchand'],
  ['/marchand/cooperative/', '/marchand'],
  ['/marchand/commandes', '/marchand'],
  ['/producteur/commandes', '/producteur'],
  ['/cooperative/commandes', '/cooperative'],
  ['/marchand/marche', '/marchand'],
  ['/pay/abc-123', '/'],
  ['/pay/success', '/'],
  ['/paiement/failed', '/'],
];
for (const [chemin, accueil] of MASQUEES) {
  ok(redirectionHorsPilote(chemin, false) === accueil, `${chemin} → ${accueil}`);
}

console.log('\n[3] Le pilote et les écrans sans argent restent OUVERTS');
const OUVERTES = [
  '/marchand', '/marchand/caisse', '/marchand/stock', '/marchand/depense',
  '/marchand/cahier', '/marchand/resume-caisse', '/marchand/ventes-passees',
  '/marchand/profil', '/marchand/parametres',
  '/marchand/cooperative/besoin',          // soumettre un besoin : aucun argent
  '/marchand/protection-sociale',          // 19/11 : mode keiwa retiré de l'écran — déclaratif seul
  '/producteur/protection-sociale',        // idem (PROD-04)
  '/marchand/keiwatch',                    // un préfixe n'avale pas un voisin
  '/producteur', '/producteur/production', '/producteur/recoltes',
  '/cooperative', '/cooperative/membres', '/cooperative/finances', '/cooperative/marche',
  '/identificateur', '/identificateur/identification',
  '/identificateur/keiwa/historique',     // plus masquée : route morte (IDENT-06) — NotFound, pas redirection
  '/institution', '/institution/acteurs',
  '/backoffice/dashboard', '/backoffice/acteurs',
  '/', '/login', '/payer-plus-tard',
];
for (const chemin of OUVERTES) {
  ok(redirectionHorsPilote(chemin, false) === null, `${chemin} reste ouvert`);
}

console.log('\n[4] Drapeau à `true` : RIEN n\'est redirigé');
for (const [chemin] of MASQUEES) {
  ok(redirectionHorsPilote(chemin, true) === null, `${chemin} visible`);
}

console.log('\n[5] Aucune route Keiwa / tontine / paiement de routes.tsx n\'échappe à la liste');
// On LIT routes.tsx (il importe des écrans .tsx, hors Vite on ne l'importe
// pas) et on recompose les chemins complets parent + enfant.
{
  const routes = lire('../routes.tsx');
  let parent = '';
  const complets: string[] = [];
  for (const ligne of routes.split('\n')) {
    const p = ligne.match(/\{\s*path:\s*"(\/[^"]*)",\s*element:\s*<\w+Layout|\{\s*path:\s*"(\/backoffice)",\s*element:\s*<BORoot/);
    if (p) { parent = p[1] ?? p[2]; continue; }
    const absolu = ligne.match(/\{\s*path:\s*"(\/[^"]+)"/);
    if (absolu) { complets.push(absolu[1]); continue; }
    const enfant = ligne.match(/\{\s*path:\s*"([^"/][^"]*)"/);
    if (enfant && parent) complets.push(`${parent}/${enfant[1]}`);
  }
  // Le wallet identificateur est une capacité personnelle explicitement
  // demandée par le métier (recharge + cotisations), pas un module de marché
  // ou de supervision hors pilote.
  const argent = complets.filter((c) =>
    !c.startsWith('/identificateur/keiwa') &&
    // 19/11/2026 : /protection-sociale SORT de la liste des routes d'argent
    // hors pilote (mode keiwa retiré de l'écran, arbitrage Patrick) — décision,
    // pas érosion : les écrans restent routés, OUVERTS ci-dessus.
    /\/keiwa(\/|$)|\/tontines|^\/marchand\/cooperative$|\/commandes$|^\/marchand\/marche$|^\/pay(\/|$)|^\/paiement(\/|$)/.test(c));
  // PLANCHER RECALÉ (20/10) : 40 → 38. Le 19/10, IDENTIFICATEUR-16 (commit
  // b91f6a8) a retiré de l'espace identificateur ses 6 routes keiwa —
  // décision, pas érosion : « Keiwa retire de l'espace identificateur ».
  // Recalé À NOUVEAU (19/11) : 38 → 36 — protection-sociale (2 routes) sort
  // du masquage, mode keiwa retiré de l'écran (arbitrage Patrick).
  // Caisse, tontines, commandes, marché : tout est toujours là, et toutes
  // couvertes par MODULES_HORS_PILOTE (assertions ci-dessous). Le plancher
  // traque l'ÉROSION silencieuse : une route qui disparaît sans décision
  // recale la garde, elle ne la franchit pas.
  ok(argent.length >= 36, `${argent.length} routes d'argent hors pilote trouvées dans routes.tsx`);
  const echappees = argent.filter((c) => moduleDuChemin(c.replace(/:[a-zA-Z]+/g, 'x')) === null);
  ok(echappees.length === 0, `toutes couvertes par MODULES_HORS_PILOTE${echappees.length ? ' — ÉCHAPPENT : ' + echappees.join(', ') : ''}`);
  ok(complets.includes('/marchand/caisse') && complets.includes('/marchand/keiwa'),
    'rien n\'est supprimé : la caisse ET Keiwa sont toujours déclarées dans routes.tsx');
}

console.log('\n[6] La garde est posée à la RACINE de toutes les routes');
{
  const racine = lire('../components/layout/RootLayout.tsx');
  ok(/redirectionHorsPilote\(pathname/.test(racine), 'RootLayout appelle redirectionHorsPilote(pathname, sous-profil)');
  ok(/<Navigate to=\{accueil\} replace \/>/.test(racine), '… et renvoie par <Navigate replace>');
  ok(/element:\s*<RootLayout \/>/.test(lire('../routes.tsx')), 'RootLayout est bien l\'élément racine de routes.tsx');
}

console.log('\n[7] Les entrées de menu suivent le drapeau');
{
  const items = [{ path: '/marchand' }, { path: '/marchand/commandes' }, { path: '/marchand/profil' }];
  ok(sansModulesMasques(items, false).map((i) => i.path).join() === '/marchand,/marchand/profil',
    'sansModulesMasques retire « Commandes » quand c\'est masqué');
  ok(sansModulesMasques(items, true).length === 3, '… et la garde quand c\'est visible');
  ok(!cheminMasque('/marchand/marche', false, 'demi_grossiste'), 'semi-grossiste : marché virtuel ouvert même hors pilote');
  ok(!cheminMasque('/marchand/commandes', false, 'grossiste'), 'grossiste : commandes ouvertes même hors pilote');
  ok(cheminMasque('/marchand/marche', false, 'detaillant'), 'détaillant : marché virtuel toujours masqué');
  ok(!cheminMasque('/marchand/keiwa', false, 'detaillant'), 'détaillant : KEIWA reste disponible');

  const sonde = (env: Record<string, string | undefined>) => {
    const e = { ...process.env, ...env };
    if (env[NOM] === undefined) delete e[NOM];
    const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), '--sonde'],
      { env: e, encoding: 'utf8' });
    try { return JSON.parse(r.stdout.trim().split('\n').pop() ?? ''); }
    catch { console.log(r.stdout, r.stderr); return null; }
  };
  const sans = sonde({ [NOM]: undefined });
  ok(sans?.visibles === false, 'build SANS drapeau : modules masqués');
  ok(sans?.redirection === '/marchand', 'build SANS drapeau : /marchand/keiwa → /marchand');
  ok(sans && !sans.marchand.includes('/marchand/commandes'), 'build SANS drapeau : pas d\'onglet Commandes marchand');
  ok(sans && !sans.producteur.includes('/producteur/commandes'), 'build SANS drapeau : pas d\'onglet Commandes producteur');
  ok(sans && sans.marchand.includes('/marchand') && sans.marchand.includes('/marchand/profil'),
    'build SANS drapeau : Accueil et Moi restent');
  const avec = sonde({ [NOM]: 'true' });
  ok(avec?.visibles === true, 'build AVEC drapeau=true : modules visibles');
  ok(avec?.redirection === null, 'build AVEC drapeau=true : /marchand/keiwa ouvert');
  ok(avec && avec.marchand.includes('/marchand/commandes') && avec.producteur.includes('/producteur/commandes'),
    'build AVEC drapeau=true : les onglets Commandes reviennent');

  // Les tuiles qui ne portent pas de chemin dans une liste : on lit le source.
  ok(/showKeiwa && moduleVisible\('keiwa'\)/.test(lire('../components/shared/RoleDashboard.tsx')),
    'RoleDashboard : la carte Keiwa (accueils producteur, coopérative) suit le drapeau');
  ok(/\.\.\.\(moduleVisible\('keiwa'\) \? \[\{\s*\n\s*id: 'keiwa'/.test(lire('../components/backoffice/BOLayout.tsx')),
    'BOLayout : le groupe « Keiwa Wallet » suit le drapeau');
  // Le wallet personnel de l'identificateur est désormais une capacité métier
  // explicite : il n'ouvre pas les droits de validation des dossiers.
  const routesSource = lire('../routes.tsx');
  ok(/path: "keiwa"/.test(routesSource) && /path: "keiwa\/historique"/.test(routesSource),
    'routes : wallet et historique KEIWA identificateur sont déclarés');
  ok(/path: "protection-sociale"/.test(routesSource),
    'routes : protection sociale identificateur est déclarée');
}

console.log('\n[7-bis] DGE-11 : les modules institution viennent du serveur, la config BO persiste');
{
  // DGE-11 (20/10/2026) : la liste en dur des modules institution et le
  // bouton « Enregistrer » condamné (isBackendReady=false) étaient les deux
  // moitiés du même mensonge — le front inventait des accès que l'API
  // renvoyait en 403, et le BO croyait configurer sans écrire un octet.
  // La source de vérité est institutions.modules, appliquée fail-closed par
  // InstitutionScopeGuard ; le contrat serveur est verrouillé par
  // dge-11-modules-persistes.spec.ts. Ici on verrouille le front.
  const accesInst = lire('../contexts/InstitutionAccessContext.tsx');
  const accesInstCode = accesInst.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/useState[^;]*\(\s*\[\s*'dashboard'/.test(accesInstCode),
    'InstitutionAccessContext : plus AUCUNE liste de modules en dur (DGE-11)');
  ok(/['"]\/institutions['"]/.test(accesInstCode),
    'InstitutionAccessContext : modules lus sur GET /institutions (fiche auto-scopée)');
  ok(!/grantAccess/.test(accesInstCode),
    'InstitutionAccessContext : fin des grant/revoke locaux qui n\u2019écrivaient nulle part');
  ok(/niveau !== 'aucun'/.test(accesInstCode),
    'InstitutionAccessContext : même règle que le guard (présent et ≠ aucun)');
  const boCfg = lire('../components/backoffice/BOConfigInstitution.tsx');
  const boCfgCode = boCfg.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/\/institutions\/\$\{/.test(boCfgCode) && /method:\s*'PATCH'/.test(boCfgCode),
    'BOConfigInstitution : la configuration persiste par PATCH /institutions/:id (DGE-11)');
  ok(!/isBackendReady/.test(boCfgCode) && !/admin\/config/.test(boCfgCode),
    'BOConfigInstitution : fin du bouton condamné et du /admin/config fantôme');
  const layoutInst = lire('../components/institution/InstitutionLayout.tsx');
  ok(!/module:\s*'supervision'|module:\s*'analytics'/.test(layoutInst),
    'InstitutionLayout : navItems alignés sur les clés serveur (dashboard/acteurs/audit)');
}

console.log('\n[7-ter] IDENT-03 : l\u2019état « complement » est visible sur le Suivi, avec son action');
{
  // IDENT-03 (20/10/2026) : SuiviIdentifications collapssait « complement » →
  // « submitted » (badge « En cours ») — le 4ᵉ état du workflow était
  // invisible ici alors que l'écran Acteurs le distingue correctement.
  // La garde verrouille les QUATRE pièces : état distinct, badge, KPI+filtre,
  // action « Compléter » branchée sur le mode complément existant de la
  // fiche (aucun nouveau flux inventé).
  const suivi = lire('../components/identificateur/SuiviIdentifications.tsx');
  const suiviCode = suivi.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/case 'complement':\s*\n\s*return 'submitted';/.test(suiviCode),
    'SuiviIdentifications : « complement » n\u2019est plus collapsé en « submitted » (IDENT-03)');
  ok(/case 'complement':\s*\n\s*return 'complement';/.test(suiviCode),
    'SuiviIdentifications : « complement » est un état à part entière');
  ok(/Complément demandé/.test(suivi),
    'SuiviIdentifications : badge « Complément demandé » affiché (IDENT-03)');
  ok(/handleCompleter[\s\S]*mode:\s*'complement'/.test(suiviCode),
    'SuiviIdentifications : action « Compléter » branchée sur le mode complément de la fiche');
}

console.log('\n[7-quater] IDENT-08 : l\u2019Academy identificateur enseigne le VRAI workflow');
{
  // IDENT-08 (20/10/2026) : le quiz enseignait « 4 statuts » alors que la
  // machine serveur en compte SIX (brouillon/en_attente/approuve/valide/
  // rejete/complement, statuts-identification.ts), et il taisait les outils
  // réels (reprise de brouillon, complément, ONECI, sous-profil, wallet
  // personnel et cotisations). La garde verrouille l'essentiel du curriculum.
  const academy = lire('../components/academy/academyQuestions.ts');
  const academyCode = academy.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/4 statuts : Brouillon, Soumis, Validé, Rejeté/.test(academy),
    'Academy : plus de « 4 statuts » (faux — la machine serveur en a 6) (IDENT-08)');
  ok(/6 états : brouillon, en attente/.test(academy),
    'Academy : la machine à 6 états est enseignée (IDENT-08)');
  ok(/portefeuille personnel|cotisations sociales/.test(academy),
    'Academy : périmètre du portefeuille personnel et des cotisations enseigné');
  ok(/reprise de session/.test(academy) && /ONECI/.test(academy) && /sous-profil/i.test(academy),
    'Academy : outils réels enseignés (reprise brouillon, ONECI, sous-profil)');
  ok(/XXXXXX 6780/.test(academy) && /P0\.0/.test(academy),
    'Academy : PII masquée + activation P0.0 enseignées');
}

console.log('\n[7-quinquies] IDENT-09 : la soumission est idempotente (une clé, un dossier)');
{
  // IDENT-09 (20/10/2026) : la coupure réseau pendant la soumission créait
  // soit un doublon complet, soit un faux « numéro déjà utilisé ». La garde
  // verrouille le contrat client : UNE clé générée, PERSISTÉE en session
  // (reprise après coupure = MÊME clé), envoyée au serveur, consommée après
  // confirmation, et le flag dejaSoumis annoncé honnêtement à
  // l'identificateur. Le contrat serveur est verrouillé par
  // ident-09-idempotence-soumission.spec.ts.
  const fiche = lire('../components/identificateur/FicheIdentificationDynamique.tsx');
  const ficheCode = fiche.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/idempotencyKey:\s*cleIdempotence/.test(ficheCode),
    'Fiche : le POST de soumission porte idempotencyKey (IDENT-09)');
  ok(/julaba_idem_soumission/.test(ficheCode) && /sessionStorage\.getItem/.test(ficheCode),
    'Fiche : la clé PERSISTE en session — la reprise rejoue la MÊME clé');
  ok(/randomUUID/.test(ficheCode),
    'Fiche : clé cryptographique (randomUUID), pas un compteur prévisible');
  ok(/dejaSoumis/.test(ficheCode),
    'Fiche : un rejeu qui retombe sur le dossier existant est ANNONCÉ (« déjà enregistré »), pas un doublon silencieux');
  ok(/removeItem\(CLE_IDEM_STORAGE\)/.test(ficheCode),
    'Fiche : la clé est consommée après confirmation — un NOUVEAU dossier part avec une clé NEUVE');
}

console.log('\n[7-sexies] IDENT-11 : le suivi identificateur n\'est plus un N+1 (la liste embarque l\'acteur)');
{
  // IDENT-11 (20/10/2026) : le contexte chargeait GET /users/:id POUR CHAQUE
  // dossier (Promise.all) et son polling 30 s rejouait le tout — 50 dossiers
  // = jusqu'à 100 requêtes/minute pour des champs que le serveur PEUT joindre.
  // GET /identifications JOIN désormais l'acteur et embarque téléphone, photo,
  // activité, marché et nom (preuve serveur :
  // backend/test/invariants/ident-11-liste-dossiers-batch-acteur.spec.ts,
  // rouge prouvé sur l'ancien code). La garde verrouille le contrat front :
  // plus AUCUN appel unitaire au chargement, le mapping consomme les champs
  // batch, et le JOIN acteur existe dans les DEUX branches serveur.
  const ctx = lire('../contexts/IdentificateurContext.tsx');
  const ctxCode = ctx.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/`\/users\/\$\{/.test(ctxCode),
    'Contexte : plus AUCUN appel GET /users/:id par dossier (N+1 mort, IDENT-11)');
  ok(/acteur_telephone/.test(ctxCode) && /acteur_nom_user/.test(ctxCode),
    'Contexte : le mapping consomme les champs batch du serveur (téléphone + nom, IDENT-11)');
  ok(/acteur_activite/.test(ctxCode) && /acteur_marche/.test(ctxCode),
    'Contexte : activité et marché du participant embarqués (IDENT-11)');
  const ctrl = readFileSync(new URL('../../../../backend/src/identifications/identifications.controller.ts', import.meta.url), 'utf8');
  const joinsActeur = (ctrl.match(/LEFT JOIN users a ON a\.id::text = i\.acteur_id/g) || []).length;
  ok(joinsActeur === 2,
    `Serveur : le JOIN acteur est présent dans les DEUX branches de la liste (trouvé : ${joinsActeur}, IDENT-11)`);
}

console.log('\n[8-bis] PROD-09 : l\'offre du marché producteur vient de la récolte (plafond serveur)');
{
  // PROD-09 (20/10/2026) : POST /publications acceptait une offre SANS
  // recolte_id ni plafond — on pouvait offrir 10 000 kg d'igname sans AUCUNE
  // récolte derrière (PRODUCTEUR-04 du docx). Désormais fail-closed serveur
  // (recolte_id requis, quantité ≤ stock_disponible, ownership — preuve :
  // backend/test/invariants/prod-09-publication-plafond-recolte.spec.ts, rouge
  // prouvé sur l'ancien code). Le SEUL écran de publication vivant
  // (PublierRecolteModal) envoie déjà la récolte liée ; l'écran libre
  // PublierRecolte.tsx est orphelin (importé nulle part) — la garde verrouille
  // ces deux faits.
  const ctrl = readFileSync(new URL('../../../../backend/src/publications-rest/publications-rest.controller.ts', import.meta.url), 'utf8');
  ok(/recolte_id requis/.test(ctrl),
    'Serveur : une offre sans récolte est refusée (recolte_id requis, PROD-09)');
  ok(/dépasse le stock disponible de la récolte/.test(ctrl),
    'Serveur : plafond DUR quantité ≤ stock_disponible de la récolte (PROD-09)');
  ok(/Récolte introuvable ou non autorisée/.test(ctrl),
    'Serveur : ownership — la récolte appartient à l\'auteur de l\'offre (PROD-09)');
  const modal = lire('../components/producteur/PublierRecolteModal.tsx');
  const modalCode = modal.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/recolte_id:\s*recolte\.id/.test(modalCode),
    'Modal : le seul écran de publication vivant envoie la récolte liée (PROD-09)');
  const producteur = lire('../components/producteur/ProducteurProduction.tsx');
  const producteurCode = producteur.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/PublierRecolteModal/.test(producteurCode) && !/import\s+\{\s*PublierRecolte\s*[,\}]/.test(producteurCode),
    'Production : l\'écran vivant n\'importe que le MODAL lié à la récolte (PROD-09)');
}

console.log('\n[8-ter] PROD-11 : les KPIs de production viennent du serveur (récolté / disponible / vendu)');
{
  // PROD-11 (20/10/2026) : ProductionKPIBar sommait r.quantite et l'affichait
  // comme « En stock » — sommer la quantité n'est NI le stock disponible NI le
  // stock vendu : l'écran mentait, pendant que /producteur/stats calculait les
  // trois chiffres justes en base (recoltesKgTotal / stockDisponibleKg /
  // stockVenduKg) sans être jamais affiché. La garde verrouille : les KPIs
  // consomment la source serveur, le faux calcul local est mort.
  const kpi = lire('../components/producteur/ProductionKPIBar.tsx');
  const kpiCode = kpi.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/stats\?\.recoltesKgTotal/.test(kpiCode),
    'KPI : « Récolté » vient du serveur (stats.recoltesKgTotal, PROD-11)');
  ok(/stats\?\.stockDisponibleKg/.test(kpiCode),
    'KPI : « Disponible » vient du serveur (stats.stockDisponibleKg, PROD-11)');
  ok(/stats\?\.stockVenduKg/.test(kpiCode),
    'KPI : « Vendu » vient du serveur (stats.stockVenduKg, PROD-11)');
  ok(!/Number\(r\.quantite\)\s*\|\|\s*Number\(r\.stockDisponible\)/.test(kpiCode),
    'KPI : le faux calcul local « quantité affichée comme stock » est mort (PROD-11)');
}

console.log('\n[8-quater] PROD-06 : les conditions de vente sont saisies, persistées, affichées');
{
  // PROD-06 (20/10/2026) : publications.conditions_vente était une colonne
  // ORPHELINE — jamais envoyée par l'UI, jamais écrite, jamais lue (docx
  // étape 5 « Publier » : le producteur décrit ses conditions). Désormais :
  // le modal vivant les saisit (optionnel), le serveur les persiste (preuve :
  // backend/test/invariants/prod-06-conditions-vente.spec.ts, rouge prouvé :
  // 2/3 échecs sur l'ancien code), et le détail produit du marché les affiche.
  const modal = lire('../components/producteur/PublierRecolteModal.tsx');
  const modalCode = modal.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/conditions_vente:\s*conditionsVente\.trim\(\)/.test(modalCode),
    'Modal : le POST porte les conditions de vente saisies (PROD-06)');
  ok(/Conditions de vente/.test(modalCode) && /optionnel/i.test(modalCode),
    'Modal : champ conditions de vente présent et optionnel (rien d\'inventé, PROD-06)');
  const marche = lire('../components/marchand/MarcheVirtuel.tsx');
  const marcheCode = marche.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/conditions_vente/.test(marcheCode) && /Conditions de vente/.test(marcheCode),
    'Marché : le détail produit affiche les conditions de vente (PROD-06)');
  const ctrl = readFileSync(new URL('../../../../backend/src/publications-rest/publications-rest.controller.ts', import.meta.url), 'utf8');
  ok(/conditions_vente\s*=\s*EXCLUDED\.conditions_vente/.test(ctrl),
    'Serveur : l\'upsert met à jour les conditions (PROD-06)');
}

console.log('\n[8-quinquies] PROD-07 : le producteur voit QUOI et COMBIEN réunir (agrégat des demandes)');
{
  // PROD-07 (20/10/2026) : les demandes de marchands restaient une liste
  // unitaire — aucun agrégat « quantités à fournir par produit » (étape 6 du
  // docx). La page Commandes du producteur consolide désormais les demandes
  // en attente par produit (somme des quantités + nombre de demandes).
  const page = lire('../components/producteur/CommandesProducteurPage.tsx');
  const pageCode = page.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/aFournirParProduit/.test(pageCode),
    'Commandes : l\'agrégat « à fournir par produit » existe (PROD-07)');
  ok(/À réunir pour ces demandes/.test(pageCode),
    'Commandes : l\'agrégat est affiché au-dessus de la liste (PROD-07)');
  ok(/ex\.quantite \+= q; ex\.nb \+= 1/.test(pageCode),
    'Commandes : somme des quantités + compte des demandes par produit (PROD-07)');
}

console.log('\n[8-sexies] PROD-08 : « Mes stocks » n\'est plus un mensonge — inventaire boutique découplé du marché');
{
  // PROD-08 (20/10/2026) : double modèle de stock — l'écran « Mes stocks »
  // du producteur lit la table stocks (le carnet boutique du détaillant)
  // PENDANT que le marché porte recoltes.stock_disponible. Le libellé laissait
  // croire qu'il pilote les offres du marché. Arbitrage minimal assumé
  // (fusion des modèles = chantier PRODUCTEUR-11/COO-04, hors lot) :
  // RENOMMER + DÉCOUPLER explicitement dans l'écran.
  const wrapper = lire('../components/producteur/StocksWrapper.tsx');
  const wrapperCode = wrapper.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/title="Mes stocks"/.test(wrapperCode) && /Mon inventaire boutique/.test(wrapperCode),
    'Stocks : l\'écran s\'appelle « Mon inventaire boutique » (plus « Mes stocks », PROD-08)');
  ok(/Inventaire boutique ≠ stock du marché/.test(wrapperCode),
    'Stocks : la bannière découple inventaire boutique et stock du marché (PROD-08)');
  ok(/récoltes déclarées/.test(wrapperCode) && /Production/.test(wrapperCode),
    'Stocks : renvoie vers Production pour le stock vu par les acheteurs (PROD-08)');
}

console.log('\n[8-septies] PROD-12 : l\'endpoint mensonger /revenus est SUPPRIMÉ');
{
  // PROD-12 (20/10/2026) : GET /revenus sommait prixUnitaire × quantite de
  // TOUTES les récoltes (même jamais vendues) — un « revenu » fictif qui
  // contredisait /producteur/stats (revenu = ENCAISSÉ, PROD-05), et zéro
  // écran n'y recourait. Supprimé (option honnête de l'audit). Preuve :
  // backend/test/invariants/prod-12-revenus-orphelin-supprime.spec.ts —
  // rouge prouvé sur l'ancien code (200 reçu, 404 attendu).
  const ctrlRevenus = (() => {
    try { return readFileSync(new URL('../../../../backend/src/revenus/revenus.controller.ts', import.meta.url), 'utf8'); }
    catch { return ''; }
  })();
  ok(ctrlRevenus === '',
    'Serveur : plus AUCUN controller /revenus (route morte, PROD-12)');
  const appMod = readFileSync(new URL('../../../../backend/src/app.module.ts', import.meta.url), 'utf8');
  ok(!appMod.includes('RevenusModule'),
    'Serveur : RevenusModule retiré de l\'application (PROD-12)');
}

console.log('\n[8-huities] PROD-10 : le financement est une vitrine HONNÊTE (A-07), pas un faux flux');
{
  // PROD-10 (20/10/2026, fermé par A-07 du lot vitrine financement) : la page
  // Banque montrait des banques génériques (SIB, SG, NSIA) et une fausse
  // carte « BICICI connectée ». Arbitrage A-07 (révocable par écrit) : vitrine
  // d'orientation au pilote — partenaires du docx (Celpaid, Orange Bank,
  // UNACOOPEC), ZÉRO flux de demande annoncé, bannière honnête ; le socle
  // d'éligibilité réel est /partner/financial-score sous ApiKeyGuard.
  const banque = lire('../components/wallet/BanquePage.tsx');
  const banqueCode = banque.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/Celpaid/.test(banqueCode) && /Orange Bank/.test(banqueCode) && /UNACOOPEC/.test(banqueCode),
    'Banque : les partenaires affichés sont ceux du workflow (A-07/PROD-10)');
  ok(!/SIB|NSIA|BICICI/.test(banqueCode),
    'Banque : plus AUCUN placeholder bancaire générique (PROD-10)');
  ok(/dépose une demande/.test(banqueCode),
    'Banque : la bannière expose le parcours de demande de financement (PROD-10)');
}

console.log('\n[9] Conclusion');
{
  const apk = readFileSync(new URL('../../../../.github/workflows/apk.yml', import.meta.url), 'utf8');
  ok(!apk.includes(NOM), 'apk.yml ne pose pas le drapeau → APK masqué');
  ok(accueilDuProfil('/inconnu/x') === '/', 'un chemin hors profil repart de la porte unique `/`');
  ok(MODULES_HORS_PILOTE.length > 0, `${MODULES_HORS_PILOTE.length} règles de masquage déclarées`);
}

console.log(echecs === 0
  ? '\n✅ Modules hors pilote masqués hors drapeau, visibles avec — rien de supprimé.\n'
  : `\n❌ ${echecs} échec(s).\n`);
process.exit(echecs === 0 ? 0 : 1);
