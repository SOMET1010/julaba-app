import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Garde-fou : la PORTE D'ENTRÉE EST UNIQUE — et cette garde est de nouveau
 * VIVANTE (réinscrite dans la chaîne `verify` le 05/10/2026, AUTH-01).
 *
 * L'HISTOIRE DE CETTE GARDE, POUR NE PAS LA REJOUER. Écrite pour empêcher
 * Welcome/LoginPassword d'être montés hors EntryGate, elle s'est retrouvée
 * ORPHELINE (hors `verify`) pendant que `routes.tsx` — état hérité du
 * snapshot d'origine — remontait les deux écrans en direct. Une garde rouge,
 * jamais exécutée, contredisant les routes : le pire des deux mondes
 * (« une garde qui ne s'exécute pas n'est pas une garde » — verify-tout.mjs).
 *
 * LE TRANCHÉ DU 05/10/2026 (audit UI auth, AUTH-01) : ce sont les ROUTES qui
 * se sont mises au niveau de la garde. /welcome et /login renvoient à `/` par
 * `Navigate replace` — EntryGate reste le seul juge du splash, de
 * l'onboarding et du rôle (drapeaux + redirection par rôle). Le détail et le
 * pourquoi sont dans routes.tsx, à l'endroit des deux routes.
 */

const ici = dirname(fileURLToPath(import.meta.url));
const routes = readFileSync(join(ici, '..', 'src/app/routes.tsx'), 'utf8');
const maestro = readFileSync(join(ici, '..', '..', 'maestro/02-connexion.yaml'), 'utf8');
const profilBO = readFileSync(join(ici, '..', 'src/app/components/backoffice/BOProfil.tsx'), 'utf8');
const loginBO = readFileSync(join(ici, '..', 'src/app/components/backoffice/BOLogin.tsx'), 'utf8');
const contexteBO = readFileSync(join(ici, '..', 'src/app/contexts/BackOfficeContext.tsx'), 'utf8');
const contexteApp = readFileSync(join(ici, '..', 'src/app/contexts/AppContext.tsx'), 'utf8');
const debutLogoutApp = contexteApp.indexOf('const logout = async (options:');
const finLogoutApp = contexteApp.indexOf('const logoutRef = useRef(logout)', debutLogoutApp);
const handlerLogoutApp = debutLogoutApp >= 0 && finLogoutApp > debutLogoutApp
  ? contexteApp.slice(debutLogoutApp, finLogoutApp)
  : '';

let echecs = 0;
const ok = (condition, label) => {
  console.log(condition ? '  ✅' : '  ❌', label);
  if (!condition) echecs += 1;
};

console.log('\n[1] Porte d’entrée unique');
ok(/path: "\/", element: <EntryGate/.test(routes), 'la racine monte EntryGate');
ok(/path: "\/welcome", element: <Navigate to="\/" replace/.test(routes), '/welcome revient à EntryGate');
ok(/path: "\/login", element: <Navigate to="\/" replace/.test(routes), '/login revient à EntryGate');
ok(!/path: "\/welcome", element: <Welcome/.test(routes), 'Welcome ne peut plus être monté hors EntryGate');
ok(!/path: "\/login", element: <LoginPassword/.test(routes), 'LoginPassword ne peut plus être monté hors EntryGate');

console.log('\n[2] Retour de session Back-Office vers l’entrée publique');
const debutLogout = profilBO.indexOf('const handleLogout = async () => {');
const finLogout = profilBO.indexOf('const handleSaveProfile', debutLogout);
const handlerLogout = debutLogout >= 0 && finLogout > debutLogout
  ? profilBO.slice(debutLogout, finLogout)
  : '';
ok(/await logoutApp\(\{\s*revokeServerSession:\s*false\s*\}\)/.test(handlerLogout), 'la déconnexion BO vide AppContext sans double révocation serveur');
ok(/logoutBO\(\)/.test(handlerLogout), 'la déconnexion utilise le nettoyage officiel de BackOfficeContext');
ok(/navigate\('\/', \{ replace: true \}\)/.test(handlerLogout), 'après déconnexion, retour à l’entrée publique');
ok(!/setBOUser\(null\)|localStorage\.removeItem\('julaba_(?:bo_user|access_token|refresh_token)'\)/.test(handlerLogout), 'aucun nettoyage manuel incomplet ne remplace les deux logout officiels');
ok(/setBoAccessToken\(null\)/.test(contexteBO) && /setUser\(null\)/.test(contexteBO), 'le logout BO vide son jeton et son utilisateur');
ok(/setUser\(null\)/.test(contexteApp) && /setAccessToken\(null\)/.test(contexteApp), 'le logout partagé vide son utilisateur et son jeton');
ok(/if \(options\.revokeServerSession !== false\)/.test(handlerLogoutApp), 'le nettoyage local peut éviter une seconde révocation serveur');
ok(/onClick=\{\(\) => navigate\('\/', \{ replace: true \}\)\}/.test(loginBO), 'le lien BO ramène à la racine publique');
ok(/Retour à la connexion Marchand \/ Producteur/.test(loginBO) && /minHeight:\s*48/.test(loginBO), 'le lien vers l’entrée publique est visible et dispose d’une cible tactile de 48 px');

console.log('\n[3] Sentinel mobile fidèle');
const iBienvenue = maestro.indexOf('visible: "Bienvenue"');
const iTata = maestro.indexOf('visible: "Moi, c\'est Tata Nanti Lou"');
const iContinuer = maestro.indexOf('tapOn: "Continuer"');
const iNumero = maestro.indexOf('visible: "Ton numéro"');
ok(iBienvenue >= 0 && iTata > iBienvenue && iContinuer > iTata && iNumero > iContinuer, 'Maestro valide Bienvenue → Tata → Numéro dans cet ordre');

console.log(echecs === 0 ? '\nTous les garde-fous d’entrée sont verts ✅\n' : `\n${echecs} échec(s) ❌\n`);
if (echecs) process.exit(1);
