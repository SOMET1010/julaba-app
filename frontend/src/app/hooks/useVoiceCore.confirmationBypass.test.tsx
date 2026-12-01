/**
 * useVoiceCore — bypass de confirmation PAR INSTANCE (Lot 2, convergence
 * voix/tactile POS). Preuve que `confirmationBypassIntents` :
 * - supprime bien l'état "confirming" (et la fausse question visuelle
 *   résiduelle, `response`) pour une intention listée, quand elle est passée ;
 * - laisse le comportement PAR DÉFAUT strictement intact quand elle n'est
 *   pas passée (Tata Nanti Lou générique, `TantieSagesseModal`, qui ne passe
 *   jamais cette option) ;
 * - ne bypasse QUE les intentions listées : « dépense » reste confirmée même
 *   quand « vendre » est bypassée pour la même instance.
 *
 * Et, depuis le 12/11/2026, la PORTE DE L'ÉCRAN (`lireLocal`) :
 * - une phrase que `intentLocal` refuse (« Orange 500 ») mais que la caisse
 *   sait lire n'est plus un échec — elle arrive au flux commun intacte ;
 * - sans `lireLocal`, la même phrase reste non comprise (défaut inchangé
 *   pour toutes les autres surfaces : l'option est PAR INSTANCE) ;
 * - `lireLocal` n'est jamais appelé quand `intentLocal` a déjà compris.
 *
 * Et, depuis le 17/11/2026, la DEMANDE de vente :
 * - « enregistrer une vente » n'est plus une vente à 1 franc (l'article
 *   « une » était lu comme un montant) : sur la caisse elle pose la question
 *   « Que veux-tu vendre ? » et ne produit aucune action « vendre ».
 *
 * Lancer : npm run test:voice-confirmation-bypass
 */
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
  url: "https://julaba.local/",
});
Object.defineProperties(globalThis, {
  window: { configurable: true, value: dom.window },
  document: { configurable: true, value: dom.window.document },
  navigator: { configurable: true, value: dom.window.navigator },
  localStorage: { configurable: true, value: dom.window.localStorage },
  sessionStorage: { configurable: true, value: dom.window.sessionStorage },
  CustomEvent: { configurable: true, value: dom.window.CustomEvent },
});
Object.defineProperty(dom.window.navigator, "onLine", { configurable: true, value: true });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalFetch = globalThis.fetch;
Object.defineProperty(globalThis, "fetch", {
  configurable: true,
  value: async () => { throw new Error("Le test interdit tout appel réseau"); },
});

class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  createOscillator() { return { connect() {}, type: "sine", frequency: { value: 0 }, start() {}, stop() {} }; }
  createGain() { return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
}
Object.defineProperty(dom.window, "AudioContext", { configurable: true, value: FakeAudioContext });
Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: FakeAudioContext });

const React = await import("react");
const { act, render } = await import("@testing-library/react");
const audioManager = await import("../services/audioManager.js");
const { useVoiceCore } = await import("./useVoiceCore.js");
const { intentLocal, intentLocalCaisse } = await import("../voice-offline/localIntent.js");

let failures = 0;
function ok(condition: boolean, label: string): void {
  if (condition) console.log(`  ✓ ${label}`);
  else { failures++; console.error(`  ✗ ${label}`); }
}

audioManager.__reset();
audioManager.__setPlayers(
  () => ({ promise: Promise.resolve("ended"), stop() {} }),
  () => ({ promise: Promise.resolve("ended"), stop() {} }),
);

type Core = ReturnType<typeof useVoiceCore>;

function makeHarness(options: {
  confirmationBypassIntents?: string[];
  onAction?: (data: unknown) => void;
  lireLocal?: (texte: string) => Partial<import("./useVoiceCore.js").VoiceProcessResponse> | null;
}) {
  let core: Core | null = null;
  const stateHistory: string[] = [];
  function Harness() {
    const value = useVoiceCore({
      context: { module: "caisse", userId: "user-test", sessionOpen: true },
      confirmationBypassIntents: options.confirmationBypassIntents,
      lireLocal: options.lireLocal,
      onAction: async (data) => { options.onAction?.(data); },
    });
    React.useEffect(() => { core = value; stateHistory.push(value.state); }, [value]);
    return React.createElement("div", null, value.liveTranscript);
  }
  return { Harness, stateHistory, get core() { return core; } };
}

async function run() {
  // A — bypass actif pour "vendre" : jamais d'état "confirming", exécution immédiate.
  {
    let onActionCalls = 0;
    const h = makeHarness({ confirmationBypassIntents: ["vendre"], onAction: () => { onActionCalls++; } });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    await act(async () => { await h.core?.sendText("vends 2 tomates à 1000 francs"); });
    await act(async () => { await new Promise((r) => setTimeout(r, 1100)); }); // laisse le setState("idle") final se produire

    ok(!h.stateHistory.includes("confirming"), "A « vendre » bypassée : l'état 'confirming' n'est JAMAIS atteint");
    ok(h.core?.pendingResponse == null, "A jamais de pendingResponse posé (aucun cycle de confirmation amorcé)");
    ok(onActionCalls === 1, "A l'effet métier (onAction) s'exécute immédiatement, sans confirmation orale");
    ok(h.core?.response === null, "A aucune fausse question de confirmation résiduelle affichée (response=null)");
  }

  // B — SANS l'option (comportement par défaut = Tata générique) : la même
  // phrase continue d'exiger une confirmation orale, comme aujourd'hui.
  {
    let onActionCalls = 0;
    const h = makeHarness({ onAction: () => { onActionCalls++; } });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    await act(async () => { await h.core?.sendText("vends 2 tomates à 1000 francs"); });

    // Comme dans useVoiceCore.offline.multiuser.test.tsx : dans ce harnais
    // JSDOM sans vraie API micro, `startRecording()` (auto-écoute post-
    // question) peut faire retomber `state` sur "error" juste après être
    // passé par "confirming" — un artefact d'environnement de test, pas un
    // signal métier. `pendingResponse` reste truthy tant que la confirmation
    // orale n'a pas eu lieu : c'est la preuve robuste qu'on est bien entré
    // dans le cycle de confirmation, indépendamment de cet artefact.
    ok(h.core?.state === "confirming" || !!h.core?.pendingResponse, "B sans confirmationBypassIntents : « vendre » exige toujours une confirmation (Tata générique inchangée)");
    ok(onActionCalls === 0, "B l'effet métier n'est PAS exécuté tant que la confirmation orale n'a pas eu lieu");
  }

  // C — le bypass est bien LISTE PAR INTENTION, pas global : "dépense" reste
  // confirmée même quand "vendre" est bypassée pour la même instance.
  {
    let onActionCalls = 0;
    const h = makeHarness({ confirmationBypassIntents: ["vendre"], onAction: () => { onActionCalls++; } });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    await act(async () => { await h.core?.sendText("dépense de 500 francs pour le transport"); });

    ok(h.core?.state === "confirming" || !!h.core?.pendingResponse, "C « dépense » reste confirmée même avec confirmationBypassIntents:['vendre'] actif sur la même instance");
    ok(onActionCalls === 0, "C aucune exécution avant confirmation pour la dépense");
  }

  // D — setResponse(null) efface bien une carte de réponse RÉSIDUELLE d'une
  // interaction précédente, pas seulement l'absence de nouvelle question.
  {
    const h = makeHarness({ confirmationBypassIntents: ["vendre"] });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    // 1) une dépense (non bypassée) entre en confirming → response est peuplé
    //    avec la question de confirmation (jamais confirmée volontairement ici).
    await act(async () => { await h.core?.sendText("dépense de 500 francs pour le transport"); });
    ok(h.core?.response !== null, "D (pré-requis) une question de confirmation résiduelle est bien affichée après la dépense");

    // 2) puis une vente bypassée : la carte résiduelle doit disparaître,
    //    pas seulement ne pas être remplacée par une nouvelle question.
    await act(async () => { await h.core?.sendText("vends 2 tomates à 1000 francs"); });
    ok(h.core?.response === null, "D la carte de réponse résiduelle est explicitement effacée (pas juste laissée telle quelle)");
  }

  // E — PORTE DE L'ÉCRAN (`lireLocal`) : « Orange 500 », produit + prix sans
  // verbe, que `intentLocal` refuse volontairement (strict, partagé). Avant ce
  // point d'extension, le moteur disait « Je n'ai pas bien compris » et coupait
  // la relecture de la caisse, qui avait pourtant compris la vente.
  {
    const vus: string[] = [];
    let recu: any = null;
    const h = makeHarness({
      confirmationBypassIntents: ["vendre"],
      lireLocal: (texte) => {
        vus.push(texte);
        return {
          transcript: texte,
          normalizedText: texte,
          intent: "vendre",
          action: { type: "vendre", produit: "orange", montant: 500 },
          response: "J'ai compris : 1 Orange.",
          needsConfirmation: true,
          audioBase64: null,
        };
      },
      onAction: (data) => { recu = data; },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    let resultat: boolean | undefined;
    await act(async () => { resultat = await h.core?.sendText("Orange 500"); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    ok(vus.length === 1 && vus[0] === "Orange 500", "E la porte de l'écran est consultée UNE fois, avec la phrase exacte");
    ok(resultat === true, "E la dictée est un SUCCÈS (plus de « pas compris » sur une vente que l'écran a comprise)");
    ok(recu?.action?.type === "vendre" && recu?.action?.produit === "orange" && recu?.action?.montant === 500,
      "E l'action de l'écran arrive intacte au flux commun (produit + montant)");
    ok(h.core?.error === "", "E aucune erreur affichée sur cette phrase");
  }

  // F — SANS `lireLocal` (toutes les autres surfaces) : la même phrase reste
  // un échec, exactement comme avant. L'option est PAR INSTANCE, pas globale.
  {
    let onActionCalls = 0;
    const h = makeHarness({ confirmationBypassIntents: ["vendre"], onAction: () => { onActionCalls++; } });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    let resultat: boolean | undefined;
    await act(async () => { resultat = await h.core?.sendText("Orange 500"); });

    ok(resultat === false, "F sans lireLocal, « Orange 500 » reste non comprise (comportement par défaut intact)");
    ok(onActionCalls === 0, "F aucune action métier déclenchée pour une phrase que le moteur commun refuse");
  }

  // G — L'ORDRE EST CELUI PROMIS : `lireLocal` n'est JAMAIS appelé quand
  // `intentLocal` comprend déjà. La porte de l'écran ne recouvre rien.
  {
    const vus: string[] = [];
    const h = makeHarness({
      confirmationBypassIntents: ["vendre"],
      lireLocal: (texte) => { vus.push(texte); return null; },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    await act(async () => { await h.core?.sendText("vends 2 tomates à 1000 francs"); });
    ok(vus.length === 0, "G lireLocal n'est pas consulté quand intentLocal a compris (aucun recouvrement)");
  }

  // H — « ENREGISTRER UNE VENTE » N'EST PAS UNE VENTE À 1 FRANC — 17/11/2026.
  //
  // Terrain : « Quand je veux enregistrer un vente, il ne comprend pas. »
  // L'extraction prenait l'article « une » pour un montant, et la demande
  // partait comme `{type:'vendre', montant:1}` : la caisse inscrivait une ligne
  // « veux enregistrer » à 1 F, ou répondait « Je n'ai pas bien compris ».
  // Sur la CAISSE (et elle seule), la phrase est une DEMANDE de vente : elle
  // doit poser la question que l'écran pose déjà à l'arrivée, sans jamais
  // produire d'action « vendre » — donc sans écrire d'argent.
  {
    const vus: string[] = [];
    const actions: any[] = [];
    const h = makeHarness({
      confirmationBypassIntents: ["vendre"],
      lireLocal: (texte) => { vus.push(texte); return intentLocalCaisse(texte); },
      onAction: (data) => { actions.push(data); },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(React.createElement(h.Harness), { container });

    let resultat: boolean | undefined;
    await act(async () => { resultat = await h.core?.sendText("enregistrer une vente"); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    ok(vus.length === 1 && vus[0] === "enregistrer une vente",
      "H la caisse est consultée une fois, avec la phrase exacte (intentLocal ne l'a pas comprise)");
    ok(resultat === true, "H la demande est un SUCCÈS (plus de « pas compris »)");
    ok(actions.length === 1 && actions[0]?.action?.type === "demander_vente",
      "H la seule action reçue est la demande de vente, pas une vente");
    ok(!actions.some((a) => a?.action?.type === "vendre"),
      "H AUCUNE action « vendre » n'est produite (aucun argent inventé)");
    ok(!h.stateHistory.includes("confirming"),
      "H aucune confirmation financière n'est demandée (il n'y a rien à confirmer)");
    ok(h.core?.response?.response === "Que veux-tu vendre ?",
      "H la réponse est la question que l'écran pose déjà : « Que veux-tu vendre ? »");
    ok(h.core?.error === "", "H aucune erreur affichée sur cette phrase");
  }

  audioManager.__resetPlayers();
  audioManager.__reset();
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: originalFetch });

  console.log(failures === 0 ? "\nBypass de confirmation par instance validé." : `\n${failures} échec(s).`);
  if (failures > 0) process.exit(1);
}

run();
