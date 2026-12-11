/**
 * POSER UN PRODUIT SUR SON ÉTAL — LA MAQUETTE « NOUVEAU PRODUIT » (12/12/2026).
 *
 *   Étape 1 sur 3 — Produit & photo   : la dictée, la photo, le nom, la catégorie
 *   Étape 2 sur 3 — Prix & unité      : l'unité (voix, grille, mot libre), le prix
 *   Étape 3 sur 3 — Stock & validation: la quantité prête à vendre, puis l'accusé
 *
 * CE QUI CHANGE EST LE DESSIN, PAS LES MACHINES. Chaque machine du parcours
 * historique vit toujours ici, au même endroit, avec les mêmes gardes :
 *
 *   · TROIS QUESTIONS OBLIGATOIRES (STK-03 §2) — nom, unité, prix. Le stock
 *     reste facultatif (« Je ne sais pas » aussi visible qu'« Enregistrer »).
 *   · LA DICTÉE REMPLIT PLUSIEURS CHAMPS D'UN COUP (STK-05/STK-25) — « ajoute
 *     10 piments à 500 » arrive avec son unité et son prix ; rien n'avance
 *     seul, chaque étape relit ce qu'elle a donné.
 *   · LE TRI SE FAIT À L'UNITÉ (A1 v2) — une ligne homonyme À CETTE unité
 *     ouvre le complément d'étal, une autre ouvre une nouvelle ligne.
 *   · LE REFUS EST UN MOMENT DE PAROLE (STK-24) — les boutons ne sont pas
 *     `disabled` : ils répondent et disent ce qui manque.
 *   · LA QUESTION DE CHAQUE ÉTAPE EST DITE (STK-23) et le micro n'écoute
 *     qu'après la fin réelle de la parole (VOX-05a).
 *
 * CE QUE LA MAQUETTE AJOUTE ET QUI S'ÉCRIT VRAIMENT :
 *   · la photo (`image`) — prise à la caméra du téléphone, réduite avant
 *     stockage pour ne pas gonfler la caisse hors ligne ;
 *   · la catégorie (`categorie`) — quatre familles, un doigt, sans taxonomie
 *     cachée : c'est une étiquette d'étal, pas une arborescence.
 *
 * UNE SEULE ÉCRITURE : `addProduct` / `updateProduct` de la caisse. Le
 * rattachement au référentiel reste notre travail, fait ailleurs.
 *
 * ET LE BOUTON « ÉCOUTER » DE L'EN-TÊTE EST UNE VOIX, PAS UN MICRO : il
 * rejoue la question de l'étape courante, par le rendu du catalogue — le
 * retour terrain du 12/12 (« il ouvre le micro ») ne se répète pas ici.
 */
import { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft, ArrowRight, Camera, Check, CheckCircle2, Minus, Plus, Volume2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useCaisse } from '../../contexts/CaisseContext';
import { guidageVocal } from '../../utils/accessMode';
import { toast } from 'sonner';
import { resoudreMessage } from '../../i18n/voice/runtime';
import { rendreMessage } from '../../i18n/voice/contrat-audio';
import {
  etapeCourante, unitesProposees, produitACreer, peutValider, etapeSuivante, raisonDuRefus,
  produitDejaSurEtal, produitNomDejaSurEtal, stockComplete,
  type BrouillonProduit, type EtapeAjout, type RaisonRefus,
} from '../../services/premierProduit';
import type { CaisseProduct } from '../../contexts/CaisseContext';
import { BoutonDirePrix } from './BoutonDirePrix';
import { BoutonDireNom } from './BoutonDireNom';
import { BoutonDireUnite } from './BoutonDireUnite';
import { BoutonDireQuantite } from './BoutonDireQuantite';
import { ClavierQuantite } from './ClavierQuantite';
import { ComplementEtal } from './ComplementEtal';

const ORANGE = 'var(--commerce-action)';
const VERT = 'var(--color-green-700)';
/** Même cible tactile que le reste de la caisse : un doigt, pas un curseur. */
const CIBLE = 44;

const CHIFFRES = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** LES QUATRE FAMILLES DE L'ÉTAL — la maquette les fixe. Une étiquette, pas
 *  une arborescence : elle la pose d'un doigt, ou pas du tout (le champ reste
 *  facultatif, le produit se pose sans elle). */
const CATEGORIES = ['Légumes', 'Céréales', 'Fruits', 'Tubercules'] as const;

/** LES PRIX QUE L'OREILLE CONNAÎT DÉJÀ — un doigt pose le chiffre, le clavier
 *  reste pour le prix qui n'est pas un rond. JAMAIS prérempli (STK-02) : ces
 *  pastilles ne proposent pas, elles posent SEULEMENT si elle les touche. */
const PRIX_PRESETS = [200, 500, 1000, 2500] as const;

/**
 * LA QUESTION DU PRIX A SA VRAIE VOIX — clip `vente-06.mp3`.
 *
 * Le texte ci-dessous est EXACTEMENT celui que `tataUiClips` associe au clip :
 * `speak` le reconnaît et joue la voix embarquée de Tata, hors-ligne, au lieu
 * de la synthèse. L'écran garde sa formulation avec l'unité (« Le tas, à
 * combien ? ») : l'oreille entend la question du prix, l'œil garde de quoi
 * lever l'ambiguïté entre le tas et le kilo.
 */
const QUESTION_PRIX_EMBARQUEE = "Et puis c'est à combien ?";

interface Props {
  /** Ses unités déjà employées : elles passent devant celles du marché. */
  sesUnites: readonly string[];
  /**
   * CE QU'ELLE A DÉJÀ DIT — STK-05.
   *
   * Quand elle a nommé son produit à voix haute (« ajoute 10 piments à
   * 500 »), il serait absurde de le lui redemander. Le parcours démarre sur
   * ce qu'elle a donné et `etapeCourante` l'amène directement à la seule
   * question qui reste. Ce qui n'est pas là n'est JAMAIS inventé : c'est
   * précisément ce qu'on lui demande.
   *
   * VOIX-06 — LA QUANTITÉ N'EST PLUS JETÉE. « Ajoute dix kassos » disait
   * « dix » : ce dix arrive ICI (préremplit la question qu'elle confirmera
   * d'un geste — rien n'avance seul), il n'était plus un champ mort.
   */
  depart?: { nom?: string; unite?: string; prix?: number | null; quantite?: number | null };
  /** Le produit est sur son étal. Le parent referme et rafraîchit. */
  onPose: () => void;
  onAnnuler: () => void;
}

/**
 * CE QU'ON DIT POUR CHAQUE REFUS — STK-24.
 *
 * `raisonDuRefus` sait ce qui manque ; cette table sait comment le dire. Le
 * `Record` n'est pas décoratif : ajouter une raison sans lui donner de phrase
 * ne compile pas. C'est la seule façon qu'un refus ne puisse pas redevenir
 * muet par oubli — et c'est exactement par un oubli qu'il l'était.
 *
 * Chaque phrase nomme le GESTE, pas seulement le défaut : un refus qui dit
 * seulement ce qui cloche laisse deviner la suite (leçon AUTH_12).
 */
const PHRASE_DU_REFUS: Record<RaisonRefus, string> = {
  'nom-absent': 'STOCK_050',
  'nom-trop-court': 'STOCK_051',
  'unite-absente': 'STOCK_052',
  'prix-absent': 'STOCK_053',
};

/** L'ÉTAPE MACHINE → L'ÉTAPE MAQUETTE. Le parcours affiche trois écrans ;
 *  la machine en connaît quatre (l'unité ouvre le prix OU le complément
 *  d'étal). Les deux sous-étapes de l'argent partagent l'écran « Prix &
 *  unité » : elle ne voit jamais un numéro d'étape bouger sous ses doigts. */
const etapeMaquette = (e: EtapeAjout): 1 | 2 | 3 => e === 'nom' ? 1 : e === 'quantite' ? 3 : 2;

/** LA PHOTO NE DOIT PAS GONFLER LA CAISSE. Une photo d'appareil fait 3 à
 *  8 Mio ; la caisse vit dans le stockage local du téléphone. On la redessine
 *  dans un canevas de 800 px de large, en JPEG modéré — assez pour l'œil à
 *  la caisse, 20 à 40 fois plus léger pour le stockage. */
const reduirePhoto = (fichier: File): Promise<string> => new Promise((resoudre, rejeter) => {
  const lecture = new FileReader();
  lecture.onerror = () => rejeter(new Error('photo illisible'));
  lecture.onload = () => {
    const source = new Image();
    source.onerror = () => rejeter(new Error('photo illisible'));
    source.onload = () => {
      const largeurMax = 800;
      const echelle = Math.min(1, largeurMax / source.width);
      const toile = document.createElement('canvas');
      toile.width = Math.round(source.width * echelle);
      toile.height = Math.round(source.height * echelle);
      const stylo = toile.getContext('2d');
      if (!stylo) { rejeter(new Error('canevas absent')); return; }
      stylo.drawImage(source, 0, 0, toile.width, toile.height);
      resoudre(toile.toDataURL('image/jpeg', 0.72));
    };
    source.src = String(lecture.result);
  };
  lecture.readAsDataURL(fichier);
});

export function AjoutProduitGuide({ sesUnites, depart, onPose, onAnnuler }: Props) {
  const { speak } = useApp();
  const { addProduct, updateProduct, refreshProducts, products } = useCaisse();
  const produitDejaNomme = Boolean(depart?.nom && produitNomDejaSurEtal(depart.nom, products));
  const [nom, setNom] = useState(depart?.nom ?? '');
  const [unite, setUnite] = useState(produitDejaNomme ? '' : depart?.unite ?? '');
  const [prix, setPrix] = useState(
    typeof depart?.prix === 'number' && depart.prix > 0 ? String(depart.prix) : '');
  const [uniteLibre, setUniteLibre] = useState(false);
  const [valide, setValide] = useState(false);
  const [enCours, setEnCours] = useState(false);
  /** LA MAQUETTE — la photo et la famille s'écrivent avec le produit. */
  const [categorie, setCategorie] = useState('');
  const [photo, setPhoto] = useState('');
  const refPhoto = useRef<HTMLInputElement>(null);

  /** VOX-05a — LE DIRE REND LA PROMESSE de speak. Les micros qui s'ouvrent
   *  tout seul (BoutonDire*) attendent la FIN RÉELLE de la parole avant
   *  d'écouter (+ 250 ms de marge). En rendant `undefined`, le micro retombait
   *  sur le délai fixe de 1 400 ms — mesuré sur l'APK (journal du 03/10) :
   *  « TTS_COUPEE depuisMs:1393 ». La question était coupée en plein mot sur
   *  le téléphone, et le micro se refermait sur la voix de Tantie. */
  const dire = (t: string): void | Promise<void> => { if (guidageVocal()) return speak(t); };
  /** Une CLÉ du catalogue, résolue dans la langue active, PUIS rendue par le
   *  contrat audio — qui choisit la forme PARLÉE. Passer par le catalogue ne
   *  suffit pas : `.texte` est la forme ÉCRAN, avec son espace fine, et la
   *  synthèse l'épelle chiffre par chiffre. */
  const direMessage = (id: string, vars?: Record<string, string | number>, texteEmbarque?: string) => {
    // Une phrase dont la voix existe déjà en clip : on dit le texte EXACT du
    // clip au lieu de la synthèse. L'écran garde sa formulation (ici l'unité),
    // l'oreille reçoit la vraie voix de Tata.
    if (texteEmbarque) { void dire(texteEmbarque); return; }
    // LA FORME PARLÉE, PAS LA FORME ÉCRAN — terrain du 24/09.
    //
    // Ici on faisait `dire(resoudreMessage(id, vars).texte)`. Or un message du
    // catalogue porte DEUX formes : `.texte` pour l'ŒIL (« 2 000 francs »,
    // avec son espace fine qui le rend lisible) et la forme PARLÉE pour
    // l'OREILLE (« deux mille francs »). En envoyant la première au moteur de
    // voix, la synthèse recevait un nombre coupé et l'épelait : « 2 zéro zéro
    // zéro ». Passer par le catalogue ne suffit pas — il faut passer par le
    // RENDU, qui choisit la bonne forme. C'est ce que font déjà SaisieGuidee,
    // ConfirmationLigne et speakMessage.
    const m = resoudreMessage(id, vars);
    void rendreMessage(m, dire);
  };

  /** STK-04 — ce qu'elle a répondu à « Tu en as combien ? ». Vide = pas dit.
   *  VOIX-06 — SAUF si elle l'a déjà dit dans la dictée du nom : « Ajoute dix
   *  kassos » arrive avec son dix, la question reste posée (elle confirme),
   *  mais elle ne repart pas de zéro. Un zéro dicté ne préremplit pas : la
   *  question décidera si son zéro est une réponse ou un passager. */
  const [quantite, setQuantite] = useState(
    () => (typeof depart?.quantite === 'number' && depart.quantite > 0 ? String(depart.quantite) : ''));
  const brouillon: BrouillonProduit = {
    nom, unite,
    // `undefined` tant qu'elle n'a rien tapé : le stock restera INCONNU, et
    // c'est tout l'objet de STK-04 — jamais un zéro qui voudrait dire deux
    // choses.
    quantite: quantite === '' ? null : Number(quantite),
    // Le champ est vide tant qu'elle n'a rien tapé : `null`, pas zéro. Un
    // zéro se laisserait enregistrer.
    prix: prix === '' ? null : Number(prix),
  };
  /**
   * OÙ ELLE EN EST — recette DTDI du 24/09.
   *
   * L'étape affichée était `etapeCourante(brouillon)`, donc recalculée À CHAQUE
   * TOUCHE. Dès la première lettre du nom, l'étape passait à « unite » et
   * l'input était démonté sous ses doigts : son produit s'appelait « T ». Le
   * champ d'unité libre avait le même défaut.
   *
   * L'étape affichée est maintenant un ÉTAT, qui n'avance que sur un geste
   * explicite. `etapeCourante` reste la règle de complétude — elle sert ici à
   * DÉMARRER au bon endroit quand elle a déjà parlé (STK-05).
   */
  const [etapeVue, setEtapeVue] = useState<EtapeAjout>(() => produitDejaNomme ? 'unite' : etapeCourante({
    nom: depart?.nom ?? '', unite: depart?.unite ?? '',
    prix: typeof depart?.prix === 'number' && depart.prix > 0 ? depart.prix : null,
  }));
  /**
   * A1 — LE PRODUIT QU'ELLE A DÉJÀ (retour terrain PIE, 07/10). Trouvé dès
   * qu'elle l'a nommé : on ne lui fait pas reposer un produit qui est sur son
   * étal, on lui demande combien elle en AJOUTE.
   */
  const [existant, setExistant] = useState<CaisseProduct | null>(null);
  const aCreer = produitACreer(brouillon);
  const peutAvancer = peutValider(etapeVue, brouillon);
  /**
   * Avancer est un GESTE : le grand bouton, ou la touche OK du clavier.
   *
   * ET LE REFUS EST UN MOMENT DE PAROLE — STK-24. Ici on ne faisait rien
   * quand elle ne pouvait pas avancer, et le bouton était `disabled` : elle
   * appuyait, rien ne bougeait, rien ne le lui disait. Le bouton grisé est
   * une information PUREMENT VISUELLE dans un parcours fait pour l'oreille.
   */
  const avancer = () => {
    if (peutAvancer && etapeVue === 'nom') {
      if (produitNomDejaSurEtal(nom, products)) {
        // A1 v2 — L'UNITÉ EST RE-DEMANDÉE (Patrick, 06/11) : « celle-ci peut
        // varier d'une opération à l'autre ». On ne pose plus l'unité de la
        // ligne existante comme allant de soi : elle la re-dit ou la
        // re-touche, et le TRI nom + unité décide ensuite (compléter le
        // stock, ou une NOUVELLE ligne à l'unité du jour). La question de
        // l'étape est dite par le bouton (STOCK_048) — elle sait quoi faire.
        setUnite('');
        setExistant(null);
        setEtapeVue('unite');
        return;
      }
    }
    if (peutAvancer && etapeVue === 'unite') { poserUniteEtTrier(unite.trim()); return; }
    if (peutAvancer) { setEtapeVue(etapeSuivante(etapeVue)); return; }
    const refus = raisonDuRefus(etapeVue, brouillon);
    if (refus) direMessage(PHRASE_DU_REFUS[refus]);
  };

  /** LE PAS EN ARRIÈRE DE LA MAQUETTE — « Précédent ». Il ne rejette rien de
   *  ce qu'elle a donné : chaque champ garde sa valeur, elle change d'avis,
   *  pas d'histoire. */
  const precedent = () => {
    if (etapeVue === 'prix') { setEtapeVue('unite'); return; }
    if (etapeVue === 'quantite') { setEtapeVue(existant ? 'unite' : 'prix'); return; }
    if (etapeVue === 'unite') { setExistant(null); setEtapeVue('nom'); }
  };

  /**
   * A1 v2 — LE TRI SE FAIT À L'UNITÉ, PLUS AU NOM. Même accusé de réception
   * (TATA_UNITE_CHOISIE), puis DEUX issues : une ligne homonyme À CETTE
   * unité existe → son écran de complément (le stock s'ajoute, le prix
   * reste le sien) ; une AUTRE unité → c'est une NOUVELLE ligne, l'étape du
   * prix suit. Le doigt (grille), la voix (BoutonDireUnite) et le champ
   * libre (avancer) passent TOUS par ici — une seule lecture de la règle.
   */
  const poserUniteEtTrier = (u: string) => {
    setUnite(u);
    direMessage('TATA_UNITE_CHOISIE', { unite: u });
    const deja = produitDejaSurEtal({ nom, unite: u }, products);
    if (deja) {
      setExistant(deja);
      setEtapeVue('quantite');
    } else {
      setExistant(null);
      setEtapeVue('prix');
    }
  };

  /**
   * LA QUESTION DE CHAQUE ÉTAPE EST DITE — STK-23, 26/09/2026.
   *
   * Retour terrain : « elle ne parle pas à toutes les étapes ». Mesuré : le
   * parcours n'émettait que des ACCUSÉS de réception — l'unité choisie, le
   * montant tapé, le produit posé. Les trois QUESTIONS restaient à l'écran.
   *
   * Une marchande qui ne lit pas entendait donc seulement qu'on avait pris
   * note de ce qu'elle venait de faire, jamais ce qu'on attendait d'elle.
   * Elle savait qu'on l'écoutait ; elle ne savait pas quoi dire.
   *
   * On passe par `direMessage`, donc par le RENDU : à l'étape du prix la
   * forme parlée compte, et c'est déjà la raison d'être de cette fonction.
   */
  useEffect(() => {
    if (etapeVue === 'prix') direMessage('STOCK_049', { unite }, QUESTION_PRIX_EMBARQUEE);
    else if (etapeVue === 'quantite') direMessage('STOCK_054');
    // On ne redit pas la question à chaque frappe : seul le changement
    // d'ÉTAPE la déclenche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapeVue]);

  useEffect(() => {
    if (existant) direMessage('STOCK_055', { produit: existant.nom, unite: existant.unite });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existant]);

  /** « ÉCOUTER » DE L'EN-TÊTE — la maquette le demande, le terrain l'a
   *  imposé : ce bouton REJOUE la question de l'étape, il n'ouvre JAMAIS le
   *  micro (le retour du 12/12 : cliquer « consigne » ouvrait le micro). Le
   *  micro reste le geste des blocs dictée — un seul micro par écran
   *  (caisseUnSeulMicro). */
  const reecouter = () => {
    if (existant) { direMessage('STOCK_055', { produit: existant.nom, unite: existant.unite }); return; }
    if (etapeVue === 'nom') direMessage('STOCK_047');
    else if (etapeVue === 'unite') direMessage('STOCK_048', { nom });
    else if (etapeVue === 'prix') direMessage('STOCK_049', { unite }, QUESTION_PRIX_EMBARQUEE);
    else direMessage('STOCK_054');
  };

  /**
   * A1 — COMPLÉTER, PAS CRÉER. Même chemin que « + Ajouter » du stock
   * (`updateProduct(id, { stock })`). Son PRIX reste le sien : s'il en a dit
   * un autre, on le lui dit, on ne l'écrit pas. Quantité non dite : rien
   * n'est écrit, et on le dit.
   */
  const completer = async (deja: CaisseProduct, ajout: unknown, prixDit: number | null) => {
    const stock = stockComplete(deja, ajout);
    if (stock == null) { direMessage('STOCK_058'); return; }
    setEnCours(true);
    try {
      await updateProduct(deja.id, { stock: stock });
      await refreshProducts();
      const dit = { produit: deja.nom, stock, unite: deja.unite };
      if (prixDit != null && prixDit !== deja.prix) direMessage('STOCK_057', { ...dit, montant: deja.prix });
      else direMessage('STOCK_056', dit);
      setValide(true);
    } catch {
      direMessage('TATA_VENTE_ECHEC');
      setEnCours(false);
    }
  };

  /**
   * `quantiteForcee` — STK-04. « Je ne sais pas » doit poser le produit avec un
   * stock INCONNU, même si elle avait déjà tapé un chiffre avant de changer
   * d'avis. Un `setQuantite('')` suivi d'un `poser()` ne suffirait pas : React
   * ne remet pas l'état à jour avant la fin du gestionnaire, et on
   * enregistrerait le chiffre qu'elle vient justement de renier. On passe donc
   * la valeur, on ne la relit pas.
   */
  const poser = async (quantiteForcee?: null) => {
    if (enCours) return;
    const aPoser = quantiteForcee === null
      ? produitACreer({ ...brouillon, quantite: null })
      : aCreer;
    // STK-24 — le bouton final n'est plus `disabled` : il reçoit le clic pour
    // pouvoir DIRE ce qui manque. `enCours` reste un verrou dur : sur
    // l'argent, un double-clic poserait deux fois le même produit.
    if (!aPoser) {
      const refus = raisonDuRefus(etapeVue, brouillon);
      if (refus) direMessage(PHRASE_DU_REFUS[refus]);
      return;
    }
    const deja = produitDejaSurEtal(aPoser, products);
    if (deja) { await completer(deja, aPoser.stock, aPoser.prix); return; }
    setEnCours(true);
    try {
      // LA MAQUETTE ÉCRIT TOUT CE QU'ELLE A MONTRÉ : la photo et la famille
      // voyagent avec le produit — s'ils restent dans l'écran, l'accusé
      // promettrait une fiche qui n'existe pas.
      const pose = { ...(aPoser as unknown as Record<string, unknown>), categorie: categorie || undefined, image: photo || undefined };
      await addProduct(pose as never);
      // Son étal se relit : la tuile doit être là TOUT DE SUITE, sinon elle
      // croit que ça n'a pas marché et recommence.
      await refreshProducts();
      direMessage('TATA_PRODUIT_POSE', { produit: aPoser.nom, montant: aPoser.prix, unite: aPoser.unite });
      setValide(true);
    } catch {
      // T7 : l'échec s'écrit aussi (même phrase que le catalogue dit).
      toast.error("La vente n'a pas pu être enregistrée. Réessaie.");
      direMessage('TATA_VENTE_ECHEC');
      setEnCours(false);
    }
  };

  const taperChiffre = (d: string) => {
    const v = (prix === '0' ? d : prix + d).slice(0, 7);
    setPrix(v);
    direMessage('TATA_MONTANT_DEVISE', { montant: Number(v) });
  };

  /** LE PASSEUR DE PHOTO — la caméra du téléphone, réduite avant stockage. */
  const poserPhoto = (fichier: File | undefined) => {
    if (!fichier) return;
    reduirePhoto(fichier)
      .then((dataUrl) => setPhoto(dataUrl))
      .catch(() => toast.error('Cette photo n’a pas pu être chargée.'));
  };

  const etape = etapeMaquette(etapeVue);
  const TITRES: Record<1 | 2 | 3, string> = { 1: 'Produit & photo', 2: 'Prix & unité', 3: 'Stock & validation' };

  if (valide) {
    // ─── L'ACCUSÉ DE LA MAQUETTE — « Produit ajouté au catalogue ! » ──────
    // Elle reste MAÎTRESSE : c'est son geste (« Vendre ») qui referme. Plus
    // de minuteur qui la juge trop lente — elle lit lentement, elle relit.
    return (
      <div style={{ background: 'var(--commerce-surface)', border: '1.5px solid var(--commerce-gray-100)', borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
        <motion.div initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          style={{ marginTop: 8 }}>
          <CheckCircle2 size={72} color={VERT} strokeWidth={2.4} aria-hidden="true" />
        </motion.div>
        <div style={{ font: '700 20px/1.3 inherit', color: 'var(--encre)' }}>Produit ajouté au catalogue !</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, background: 'var(--caisse-ivoire)', border: '1.5px solid var(--commerce-gray-100)', borderRadius: 14, padding: '10px 14px', width: '100%' }}>
          <strong style={{ font: '800 17px/1.3 inherit', color: 'var(--encre)' }}>{nom}</strong>
          <span style={{ font: '700 15px/1.4 inherit', color: 'var(--encre)' }}>
            {brouillon.prix != null ? `${brouillon.prix.toLocaleString('fr-FR')} F / ${unite}` : `À l'unité : ${unite}`}
          </span>
          <span style={{ font: '600 13px/1.4 inherit', color: 'var(--encre-3)' }}>
            {categorie ? `${categorie} · ` : ''}Stock : {quantite === '' ? 'inconnu — tu le compléteras' : quantite}
          </span>
        </div>
        <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={onPose}
          aria-label="Vendre ce produit"
          style={{ width: '100%', minHeight: CIBLE + 12, borderRadius: 16, border: 'none', background: VERT, color: 'white', fontSize: 18, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          Vendre
        </motion.button>
        <button type="button" onClick={onAnnuler}
          style={{ minHeight: CIBLE, background: 'none', border: 'none', color: 'var(--encre-4)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
          Retourner à l'étal
        </button>
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--commerce-surface)', border: '1.5px solid var(--commerce-gray-100)', borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', gap: 14, position: 'relative', overflow: 'hidden' }}>
      {/* ─── EN-TÊTE DE LA MAQUETTE — retour, titre, « Écouter » ──────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button type="button" onClick={onAnnuler} aria-label="Quitter l'ajout de produit"
          style={{ width: CIBLE, height: CIBLE, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', border: '1.5px solid var(--commerce-gray-100)', background: 'white', color: 'var(--encre)', cursor: 'pointer' }}>
          <ArrowLeft size={22} aria-hidden="true" />
        </button>
        <h2 style={{ font: '800 20px/1.2 inherit', color: 'var(--encre)', margin: 0, flex: 1 }}>Nouveau produit</h2>
        {/* UNE VOIX, PAS UN MICRO — rejoue la question de l'étape (reecouter). */}
        <motion.button type="button" whileTap={{ scale: 0.95 }} onClick={reecouter} aria-label="Écouter la consigne de l'étape"
          style={{ minHeight: CIBLE, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 14px', borderRadius: 999, border: `2px solid ${ORANGE}`, background: 'white', color: ORANGE, font: '800 14px inherit', cursor: 'pointer', fontFamily: 'inherit' }}>
          <Volume2 size={18} aria-hidden="true" /> Écouter
        </motion.button>
      </div>

      {/* ─── OÙ ELLE EN EST — « Étape N sur 3 » + titre de l'étape ────────── */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }} aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <span key={n} style={{ flex: n === etape ? 1 : '0 0 28px', height: 6, borderRadius: 999, background: n <= etape ? ORANGE : 'var(--commerce-gray-100)', transition: 'flex 0.2s ease' }} />
          ))}
        </div>
        <div style={{ font: '700 12px/1.4 inherit', color: 'var(--encre-4)', letterSpacing: '0.04em' }}>
          Étape {etape} sur 3
        </div>
        <div style={{ font: '800 20px/1.3 inherit', color: 'var(--encre)' }}>{TITRES[etape]}</div>
      </div>

      {/* ─── A1. ELLE L'A DÉJÀ : COMBIEN ELLE EN AJOUTE ─────────────────────
          Le tri a trouvé son produit À CETTE unité : le complément d'étal
          prend l'écran de l'étape 3, avec son Précédent. */}
      {existant && etapeVue === 'quantite' && (
        <ComplementEtal existant={existant} enCours={enCours}
          onValider={(ajout) => { void completer(existant, ajout, brouillon.prix); }}
          onAutre={() => { setExistant(null); setEtapeVue('unite'); }} />
      )}

      {/* ─── ÉTAPE 1 SUR 3 — PRODUIT & PHOTO ─────────────────────────────── */}
      {!existant && etapeVue === 'nom' && (
        <>
          {/* LE BLOC DICTÉE DE LA MAQUETTE — « Remplir à la voix ». Le micro
              vit ICI (BoutonDireNom), il n'y en a pas d'autre à l'écran : la
              consigne est dite AVANT l'écoute (VOX-05a), le champ reste pour
              qui préfère taper. */}
          <div style={{ background: 'var(--caisse-ivoire)', border: '1.5px solid var(--commerce-gray-100)', borderRadius: 16, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ font: '800 15px/1.3 inherit', color: 'var(--encre)' }}>Remplir à la voix</div>
            <div style={{ font: '600 13px/1.4 inherit', color: 'var(--encre-3)' }}>Dis le nom, le prix et le stock.</div>
          {/* DIRE LE NOM — audit 20/10 §5.3. L'étape du nom était la SEULE du
              parcours sans micro : venue par le tactile, ou après une dictée
              manquée, une non-lectrice devait TAPER un nom. Le bloc dictée
              écoute ici, reprend SON orthographe (son étal est passé à la
              lecture), et ce qu'elle a donné en même temps (unité, prix) est
              conservé — jamais jeté (STK-25), jamais suffisant pour avancer
              seul : c'est toujours elle qui appuie sur « Continuer ».

              LE MICRO S'OUVRE TOUT SEUL (retour Patrick, 28/10 : « pour chaque
              étape, il passe pas » — elle parlait dans un micro fermé). Même
              arbitrage que l'unité, le prix et la quantité (VOX-03) : la
              question est dite, puis le micro écoute. Le champ reste là pour
              qui préfère taper.

              LA CORRECTION PASSE PAR L'OREILLE : le nom transcrit est relu
              (STOCK_059). Si c'est faux, TROIS gestes, une seule règle :
              REMPLACER — redire (le micro reste là), corriger À LA VOIX
              mot à mot (« non, pas kasso, gombo » — le nom affiché est passé
              au micro via nomActuel : la réfutation et le mot réfuté sortent,
              ce qui reste est son produit), ou corriger mot à mot au clavier
              dans le champ ci-dessus, qui reste éditable. */}
            <BoutonDireNom
              ouvrirToutSeul
              question={resoudreMessage('STOCK_047').texte}
              messageQuestion={resoudreMessage('STOCK_047')}
              afficherEcoutePleinEcran
              onAnnulerEcoute={onAnnuler}
              sesProduits={(products || []).map(p => ({ nom: p.nom }))}
              dire={dire}
              nomActuel={nom}
              onNom={(lu) => {
                setNom(lu.brouillon.nom);
                // Ce qu'elle a donné EN MÊME TEMPS que le nom n'est pas jeté :
                // « piment au kilo à 500 » remplit les trois champs D'ELLE. Les
                // étapes suivantes les relisent chacun — rien ne se pose sans
                // son geste.
                if (lu.brouillon.unite) setUnite(lu.brouillon.unite);
                if (lu.brouillon.prix) setPrix(String(lu.brouillon.prix));
                direMessage('STOCK_059', { produit: lu.brouillon.nom });
              }}
            />
          </div>

          {/* LA PHOTO — la maquette la veut, la caisse sait la porter. */}
          <input ref={refPhoto} type="file" accept="image/*" capture="environment" style={{ display: 'none' }}
            onChange={(e) => { poserPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          {photo ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <img src={photo} alt="Photo du produit" style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 14, border: '1.5px solid var(--commerce-gray-100)' }} />
              <button type="button" onClick={() => refPhoto.current?.click()} aria-label="Changer la photo du produit"
                style={{ minHeight: CIBLE, borderRadius: 12, border: `2px solid ${ORANGE}`, background: 'white', color: ORANGE, font: '800 14px inherit', cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Camera size={18} aria-hidden="true" /> Changer la photo
              </button>
            </div>
          ) : (
            <motion.button type="button" whileTap={{ scale: 0.98 }} onClick={() => refPhoto.current?.click()}
              aria-label="Prendre une photo du produit"
              style={{ minHeight: 110, borderRadius: 14, border: '2px dashed var(--commerce-gray-100)', background: 'white', cursor: 'pointer', fontFamily: 'inherit', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <span style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--caisse-ivoire)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: ORANGE }}>
                <Camera size={22} aria-hidden="true" />
              </span>
              <span style={{ font: '800 15px inherit', color: 'var(--encre)' }}>Photo du produit</span>
              <span style={{ font: '600 12px inherit', color: 'var(--encre-4)' }}>Aide à reconnaître vite en caisse.</span>
            </motion.button>
          )}

          {/* SON NOM — la question affichée est celle qui est dite. */}
          <p style={{ fontSize: 18, fontWeight: 800, color: 'var(--encre)', margin: 0 }}>
            {resoudreMessage('STOCK_047').texte}
          </p>
          <input autoFocus value={nom} onChange={e => setNom(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); avancer(); } }}
            aria-label="Quel produit tu veux ajouter ?" placeholder="Son nom"
            style={{ width: '100%', boxSizing: 'border-box', minHeight: CIBLE, border: '1.5px solid var(--commerce-gray-100)', borderRadius: 12, padding: '12px 14px', fontSize: 18, fontWeight: 700, color: 'var(--encre)', outline: 'none', fontFamily: 'inherit', background: 'white' }} />

          {/* SA FAMILLE — quatre étiquettes d'étal, un doigt. Facultative : le
              produit se pose sans elle, jamais elle ne bloque le parcours. */}
          <div>
            <div style={{ font: '700 13px/1.4 inherit', color: 'var(--encre-3)', marginBottom: 8 }}>Catégorie</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }} role="group" aria-label="Catégorie du produit">
              {CATEGORIES.map((c) => (
                <motion.button key={c} type="button" whileTap={{ scale: 0.95 }}
                  onClick={() => { setCategorie(categorie === c ? '' : c); }}
                  aria-pressed={categorie === c}
                  style={{ minHeight: CIBLE, borderRadius: 999, border: `2px solid ${categorie === c ? ORANGE : 'var(--trait)'}`, background: categorie === c ? ORANGE : 'white', color: categorie === c ? 'white' : 'var(--encre)', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                  {c}
                </motion.button>
              ))}
            </div>
          </div>

          {/* LES DEUX GESTES — arbitrage de Patrick, 24/09, option C.
              Le grand bouton pour elle : c'est le geste qu'elle sait faire.
              La touche OK du clavier pour qui va vite. Rien n'avance tout
              seul : c'est ce qui effaçait son nom a chaque lettre. */}
          {/* STK-24 — PAS `disabled` : un bouton désactivé ne reçoit pas le clic,
              donc le code n'a nulle part où dire ce qui manque. Il reste gris
              pour l'œil et `aria-disabled` pour le lecteur d'écran, mais il
              répond : c'est le seul moyen qu'elle apprenne ce qui bloque. */}
          <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={avancer}
            aria-disabled={!peutAvancer} aria-label="Continuer vers le prix et l'unité"
            style={{ width: '100%', minHeight: CIBLE + 12, borderRadius: 16, border: 'none',
              background: peutAvancer ? ORANGE : 'var(--commerce-line)', color: 'white', fontSize: 18, fontWeight: 800,
              cursor: peutAvancer ? 'pointer' : 'not-allowed', fontFamily: 'inherit',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            Continuer <ArrowRight size={22} aria-hidden="true" />
          </motion.button>
        </>
      )}

      {/* ─── ÉTAPE 2 SUR 3 — PRIX & UNITÉ ──────────────────────────────────
          LA MAQUETTE RÉUNIT CE QUE LA MACHINE SÉPARE : l'unité d'abord (elle
          décide du tri), le prix juste dessous dès qu'elle est posée. Le
          numéro d'étape ne bouge pas entre les deux — c'est le même écran. */}
      {!existant && (etapeVue === 'unite' || etapeVue === 'prix') && (
        <>
          {/* SON RÉCAP — elle sait toujours POUR QUI elle pose un prix. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ font: '800 16px/1.3 inherit', color: 'var(--encre)' }}>{nom}</strong>
            {categorie && (
              <span style={{ font: '700 12px inherit', color: ORANGE, background: 'var(--caisse-ivoire)', border: `1.5px solid ${ORANGE}`, borderRadius: 999, padding: '3px 10px' }}>
                {categorie}
              </span>
            )}
          </div>

          {/* SON UNITÉ — la question affichée est celle qui est dite. */}
          <p style={{ fontSize: 18, fontWeight: 800, color: 'var(--encre)', margin: 0 }}>
            {nom}, tu le vends comment ?
          </p>
          {!uniteLibre ? (
            <>
              {/* VOIX-06 — LA QUESTION ÉCOUTE. La question est DITE (STK-23) ;
                  la réponse existait en boutons écrits seulement : la seule
                  étape du parcours où une non-lectrice devait LIRE pour
                  répondre. Le micro s'ouvre tout seul (arbitrage de Patrick,
                  VOX-03), lit SON mot par la règle pure `uniteDite`, et la
                  grille reste dessous — la voix est le geste par défaut, pas
                  le seul. L'unité posée est relit (TATA_UNITE_CHOISIE) : elle
                  entend ce qui a été écrit, comme au doigt. */}
              <BoutonDireUnite
                ouvrirToutSeul
                question={resoudreMessage('STOCK_048', { nom }).texte}
                messageQuestion={resoudreMessage('STOCK_048', { nom })}
                dire={dire}
                proposees={unitesProposees(sesUnites)}
                onUnite={poserUniteEtTrier}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }} role="group" aria-label="Unité de vente">
                {unitesProposees(sesUnites).map(u => (
                  <motion.button key={u} type="button" whileTap={{ scale: 0.95 }}
                    onClick={() => poserUniteEtTrier(u)}
                    style={{ minHeight: CIBLE + 8, borderRadius: 14, border: '2px solid var(--trait)', background: 'white', fontSize: 16, fontWeight: 800, color: 'var(--encre)', cursor: 'pointer', fontFamily: 'inherit' }}>
                    {u}
                  </motion.button>
                ))}
              </div>
              {/* « Autre » n'est pas une unité : c'est le geste par lequel elle
                  dit SON mot. Une liste, si longue soit-elle, en oublie un. */}
              <button type="button" onClick={() => setUniteLibre(true)}
                style={{ minHeight: CIBLE, background: 'none', border: 'none', color: ORANGE, fontSize: 14, fontWeight: 800, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }}>
                Autre
              </button>
            </>
          ) : (
            <>
              <input autoFocus value={unite} onChange={e => setUnite(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); avancer(); } }}
                aria-label="Tu le vends comment ?" placeholder="Comment tu le vends"
                style={{ width: '100%', boxSizing: 'border-box', minHeight: CIBLE, border: '1.5px solid var(--commerce-gray-100)', borderRadius: 12, padding: '12px 14px', fontSize: 18, fontWeight: 700, color: 'var(--encre)', outline: 'none', fontFamily: 'inherit', background: 'white' }} />
            </>
          )}

          {/* SON PRIX — visible dès que l'unité est posée (machine : l'unité
              décide du tri, le prix suit). TANT QUE l'unité n'est pas posée,
              la section prix reste en retrait : une question à la fois. */}
          {etapeVue === 'prix' && (
            <>
              <p style={{ fontSize: 18, fontWeight: 800, color: 'var(--encre)', margin: 0 }}>
                Le {unite}, à combien ?
              </p>
              {/* JAMAIS PRÉREMPLI. C'est STK-02 : un prix qu'elle n'a pas donné
                  n'existe pas, et il ne se devine pas à partir d'un catalogue. */}
              <div aria-live="polite" style={{ minHeight: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'white', border: `2px solid ${prix ? VERT : 'var(--commerce-gray-100)'}`, borderRadius: 14, fontSize: 26, fontWeight: 800, color: 'var(--encre)' }}>
                {prix ? `${Number(prix).toLocaleString('fr-FR')} F` : '—'}
              </div>
              {/* LES PRIX RONDS DE LA MAQUETTE — un doigt pose le chiffre, la
                  voix et le clavier restent pour les autres prix. */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }} role="group" aria-label="Prix déjà connus">
                {PRIX_PRESETS.map((p) => (
                  <motion.button key={p} type="button" whileTap={{ scale: 0.95 }}
                    onClick={() => { setPrix(String(p)); direMessage('TATA_MONTANT_DEVISE', { montant: p }); }}
                    aria-label={`Prix à ${p} francs`}
                    style={{ minHeight: CIBLE, borderRadius: 999, border: prix === String(p) ? `2px solid ${VERT}` : '2px solid var(--trait)', background: prix === String(p) ? 'var(--caisse-ivoire)' : 'white', fontSize: 15, fontWeight: 800, color: 'var(--encre)', cursor: 'pointer', fontFamily: 'inherit' }}>
                    {p.toLocaleString('fr-FR')} F
                  </motion.button>
                ))}
              </div>
              {/* VOX-03 — LE GESTE PAR DÉFAUT EST CELUI QU'ELLE SAIT FAIRE.
                  Ici vivait une icône `aria-hidden` sous « ou dis-le à Tantie » :
                  une image qui promettait la voix sans la donner. Le micro s'ouvre
                  maintenant tout seul, Tantie pose la question, et le clavier reste
                  juste dessous pour qui préfère taper. */}
              <BoutonDirePrix
                ouvrirToutSeul
                question={QUESTION_PRIX_EMBARQUEE}
                dire={dire}
                onMontant={(m) => setPrix(String(m))}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {CHIFFRES.map(d => (
                  <button key={d} type="button" onClick={() => taperChiffre(d)}
                    style={{ minHeight: CIBLE + 8, borderRadius: 12, border: '1.5px solid var(--trait)', background: 'white', fontSize: 20, fontWeight: 800, color: 'var(--encre)', cursor: 'pointer', fontFamily: 'inherit' }}>{d}</button>
                ))}
                <button type="button" onClick={() => setPrix(prix.slice(0, -1))} aria-label="Effacer un chiffre"
                  style={{ minHeight: CIBLE + 8, borderRadius: 12, border: '1.5px solid var(--trait)', background: 'white', fontSize: 20, fontWeight: 800, color: ORANGE, cursor: 'pointer', fontFamily: 'inherit' }}>⌫</button>
                <button type="button" onClick={() => taperChiffre('0')}
                  style={{ minHeight: CIBLE + 8, borderRadius: 12, border: '1.5px solid var(--trait)', background: 'white', fontSize: 20, fontWeight: 800, color: 'var(--encre)', cursor: 'pointer', fontFamily: 'inherit' }}>0</button>
                {/* STK-04 — LE ✓ NE POSE PLUS, IL AVANCE. Le produit est déjà
                    complet ici ; l'étape suivante ne conditionne rien, elle
                    PROPOSE la quantité — et elle se saute d'un geste. */}
                <button type="button" onClick={() => { if (aCreer) setEtapeVue('quantite'); else avancer(); }} disabled={enCours}
                  aria-disabled={!aCreer} aria-label="C'est bon"
                  style={{ minHeight: CIBLE + 8, borderRadius: 12, border: 'none', background: aCreer ? VERT : 'var(--commerce-line)', color: 'white', fontSize: 20, fontWeight: 800, cursor: aCreer ? 'pointer' : 'not-allowed', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Check size={22} aria-hidden="true" />
                </button>
              </div>
            </>
          )}

          {/* LA NAVIGATION DE LA MAQUETTE — « Précédent » ne jette rien. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={precedent}
              aria-label="Revenir à l'étape précédente"
              style={{ minHeight: CIBLE + 8, borderRadius: 16, border: '2px solid var(--trait)', background: 'white', color: 'var(--encre)', fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <ArrowLeft size={20} aria-hidden="true" /> Précédent
            </motion.button>
            {/* STK-24 — il répond même incomplet : c'est lui qui dit ce qui
                manque (STOCK_050…053). */}
            <motion.button type="button" whileTap={{ scale: 0.97 }}
              onClick={() => { if (etapeVue === 'prix') { if (aCreer) setEtapeVue('quantite'); else avancer(); } else avancer(); }}
              aria-disabled={etapeVue === 'unite' && !peutAvancer}
              aria-label="Continuer vers le stock"
              style={{ minHeight: CIBLE + 8, borderRadius: 16, border: 'none',
                background: (etapeVue === 'prix' ? Boolean(aCreer) : peutAvancer) ? ORANGE : 'var(--commerce-line)',
                color: 'white', fontSize: 16, fontWeight: 800,
                cursor: (etapeVue === 'prix' ? Boolean(aCreer) : peutAvancer) ? 'pointer' : 'not-allowed', fontFamily: 'inherit',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              Continuer <ArrowRight size={20} aria-hidden="true" />
            </motion.button>
          </div>
        </>
      )}

      {/* ── STK-04 — TU EN AS COMBIEN ? (ÉTAPE 3 SUR 3 — STOCK) ────────────
          Arbitrage de Patrick, 29/09 : « quatrième question facultative […]
          si elle passe, on conserve un stock inconnu, et il faut alors
          empêcher toute alerte rupture ».

          DEUX SORTIES AUSSI VISIBLES L'UNE QUE L'AUTRE, et c'est la moitié du
          correctif : si « Enregistrer » était mis en avant et « Je ne sais
          pas » relégué en petit, la question redeviendrait obligatoire dans
          les faits pour celle qui ne lit pas. STK-03 §2 tient — le parcours
          obligatoire reste à trois questions.

          ET SON ZÉRO EST UNE RÉPONSE. Si elle tape 0, le stock vaut zéro : elle
          a dit qu'elle n'en avait plus. C'est « passer » qui laisse inconnu. */}
      {!existant && etapeVue === 'quantite' && (
        <>
          <p style={{ fontSize: 18, fontWeight: 800, color: 'var(--encre)', margin: 0 }}>
            Tu en as combien ?
          </p>
          {/* LA CARTE STOCK DE LA MAQUETTE — « Stock initial / Quantité prête
              à vendre », avec son pas à pas. Le − ne descend jamais sous
              zéro, le ＋ ne commence jamais à rien. */}
          <div style={{ background: 'var(--caisse-ivoire)', border: '1.5px solid var(--commerce-gray-100)', borderRadius: 16, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ font: '800 15px/1.3 inherit', color: 'var(--encre)' }}>Stock initial</div>
            <div style={{ font: '600 12px/1.4 inherit', color: 'var(--encre-3)' }}>Quantité prête à vendre</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              <motion.button type="button" whileTap={{ scale: 0.92 }}
                onClick={() => { const n = Number(quantite === '' ? 0 : quantite); if (n > 0) { setQuantite(String(n - 1)); } }}
                aria-label="Enlever une unité au stock"
                style={{ width: CIBLE + 4, height: CIBLE + 4, borderRadius: '50%', border: '2px solid var(--trait)', background: 'white', color: 'var(--encre)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                <Minus size={22} aria-hidden="true" />
              </motion.button>
              <div aria-live="polite" style={{ minWidth: 120, textAlign: 'center', font: '800 26px/1.2 inherit', color: quantite ? 'var(--encre)' : 'var(--encre-4)' }}>
                {quantite === '' ? '—' : `${Number(quantite).toLocaleString('fr-FR')} ${unite}`}
              </div>
              <motion.button type="button" whileTap={{ scale: 0.92 }}
                onClick={() => { const n = Number(quantite === '' ? 0 : quantite); setQuantite(String(n + 1)); }}
                aria-label="Ajouter une unité au stock"
                style={{ width: CIBLE + 4, height: CIBLE + 4, borderRadius: '50%', border: '2px solid var(--trait)', background: 'white', color: 'var(--encre)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                <Plus size={22} aria-hidden="true" />
              </motion.button>
            </div>
          </div>
          {/* VOIX-06 — LA QUESTION ÉCOUTE. « Tu en as combien ? Si tu ne sais
              pas, passe. » était DITE (STK-04) et n'écoutait pas : pavé et
              bouton. La phrase disait elle-même qu'on pouvait passer — rien
              n'écoutait le mot. Le micro lit SON nombre (zéro compris : son
              zéro est une réponse) et son « passe » déclenche EXACTEMENT le
              geste du bouton « Je ne sais pas » : stock INCONNU, jamais un
              zéro inventé. Le nombre posé est relit (STOCK_072). Le pavé et
              le bouton restent ; le geste final reste le sien — rien
              n'avance seul (décision du 24/09). */}
          <BoutonDireQuantite
            ouvrirToutSeul
            question="Tu en as combien ?"
            dire={dire}
            onNombre={(n) => { setQuantite(String(n)); direMessage('STOCK_072', { nombre: n, unite }); }}
            onPasse={() => { void poser(null); }}
          />
          <ClavierQuantite valeur={quantite} onChange={setQuantite}
            onValider={() => { void poser(); }} enCours={enCours} />
          <button type="button" onClick={() => { void poser(null); }} disabled={enCours}
            aria-label="Je ne sais pas combien j'en ai"
            style={{ minHeight: CIBLE + 8, borderRadius: 14, border: `2px solid ${ORANGE}`, background: 'white', color: ORANGE, fontSize: 17, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
            Je ne sais pas
          </button>

          {/* LA NAVIGATION DE LA MAQUETTE — « Précédent » et « Enregistrer ». */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={precedent}
              aria-label="Revenir au prix"
              style={{ minHeight: CIBLE + 8, borderRadius: 16, border: '2px solid var(--trait)', background: 'white', color: 'var(--encre)', fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <ArrowLeft size={20} aria-hidden="true" /> Précédent
            </motion.button>
            <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={() => { void poser(); }} disabled={enCours}
              aria-label="Enregistrer le produit"
              style={{ minHeight: CIBLE + 8, borderRadius: 16, border: 'none', background: ORANGE, color: 'white', fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Check size={20} aria-hidden="true" /> Enregistrer
            </motion.button>
          </div>
        </>
      )}

      <button type="button" onClick={onAnnuler}
        style={{ minHeight: CIBLE, background: 'none', border: 'none', color: 'var(--encre-4)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
        Laisser pour l'instant
      </button>
    </div>
  );
}
