/**
 * Où l'application parle-t-elle ? — tests de `resoudreUrlApi`.
 * Lancer : npm run test:api-url   (tsx, sans DOM ni navigateur)
 *
 * CE QUE CE FICHIER PROTEGE, ET C'EST TOUT L'ENJEU DE LA PORTE ANDROID :
 * dans un APK, la page est servie par Capacitor depuis `localhost`. Un chemin
 * RELATIF comme « /api/v1 » y designe les fichiers embarques dans le
 * telephone, PAS un backend. Une application native qui retombe sur ce chemin
 * est une coquille : elle se lance, n'affiche aucune erreur, et aucune requete
 * n'atteint jamais un serveur.
 *
 * Le test central est donc une NEGATION : en natif, jamais « /api/v1 ».
 */
import { resoudreUrlApi, URL_API_PAR_DEFAUT, API_URL } from "./api.js";

let failures = 0;
function eq(a: unknown, b: unknown, label: string) {
  if (JSON.stringify(a) === JSON.stringify(b)) console.log("  ✅", label);
  else { console.log("  ❌", label, `(attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)})`); failures++; }
}
function vrai(c: boolean, label: string) { eq(c, true, label); }

console.log("web — l'URL injectee au build gagne toujours");
eq(resoudreUrlApi({ viteApiUrl: "https://api.exemple.test/api/v1", plateforme: "web", hostname: "app.julaba.example" }),
   { url: "https://api.exemple.test/api/v1", natifSansConfiguration: false },
   "VITE_API_URL passe avant tout repli implicite");
eq(resoudreUrlApi({ viteApiUrl: "  https://api.exemple.test/api/v1  ", plateforme: "web", hostname: "x" }).url,
   "https://api.exemple.test/api/v1", "espaces autour de VITE_API_URL ignores");

console.log("web — sans VITE_API_URL");
eq(resoudreUrlApi({ plateforme: "web", hostname: "app.julaba.example" }),
   { url: URL_API_PAR_DEFAUT, natifSansConfiguration: false },
   "web sans VITE_API_URL : cible Azure par défaut");
eq(resoudreUrlApi({ plateforme: "web", hostname: "localhost" }),
   { url: "/api/v1", natifSansConfiguration: false },
   "dev local sans VITE_API_URL : proxy Vite vers le backend local");
eq(resoudreUrlApi({ viteApiUrl: "   ", plateforme: "web", hostname: "localhost" }).url,
   "/api/v1", "VITE_API_URL vide equivaut au proxy local");
eq(resoudreUrlApi({ plateforme: "web", hostname: "127.0.0.1" }).url,
   "/api/v1", "127.0.0.1 utilise aussi le proxy local");

console.log("natif — avec VITE_API_URL : rien de special");
for (const plateforme of ["android", "ios"] as const) {
  eq(resoudreUrlApi({ viteApiUrl: "https://api.exemple.test/api/v1", plateforme, hostname: "localhost" }),
     { url: "https://api.exemple.test/api/v1", natifSansConfiguration: false },
     `${plateforme} configure : l'URL du build, sans alerte`);
}

console.log("natif — SANS VITE_API_URL : cible Azure par défaut");
for (const plateforme of ["android", "ios"] as const) {
  const r = resoudreUrlApi({ plateforme, hostname: "localhost" });
  eq(r, { url: URL_API_PAR_DEFAUT, natifSansConfiguration: false },
     `${plateforme} : cible Azure par défaut`);
}

console.log("la cible par défaut utilise HTTPS et le préfixe API");
vrai(URL_API_PAR_DEFAUT.startsWith("https://julaba-dev.ansut.ci/api/v1"),
     "cible Azure complète");

console.log("le module s'importe hors Vite sans exploser");
// Sous tsx, `import.meta.env` n'existe pas. Si ce fichier a pu importer
// API_URL, c'est que la lecture est defensive — sinon rien ci-dessus n'aurait
// tourne. On verifie juste qu'il en sort une chaine utilisable.
vrai(typeof API_URL === "string" && API_URL.length > 0, "API_URL est une chaine non vide");

if (failures > 0) { console.log(`\n${failures} test(s) en échec.`); process.exit(1); }
console.log("\nTous les tests api-url sont verts ✅");
