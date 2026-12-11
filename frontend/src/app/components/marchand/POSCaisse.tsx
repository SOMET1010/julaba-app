import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { Search, Plus, Minus, Trash2, X, Check, Package, FileText, Banknote, ChevronRight, Leaf, Zap, Volume2, CloudOff, Smartphone, Lock } from 'lucide-react';
import { useCaisse, type StatutEnregistrement } from '../../contexts/CaisseContext';
import { SyncEchecsBanner } from './SyncEchecsBanner';
import { useApp } from '../../contexts/AppContext';
import { useNavigate, useLocation } from 'react-router';
import { ImageWithFallback } from '../figma/ImageWithFallback';
import { CreditModal } from './CreditModal';
import { SubPageLayout } from '../layout/SubPageLayout';
import { OuvertureCaisseVoix } from './OuvertureCaisseVoix';
import { OpenDayModal } from './MarchandModals';
import { promoActive, prixEffectif, remisePct } from '../../utils/promo.utils';
import { partagerRecu } from '../../utils/recu.utils';
import { quantiteAvecUnite, uniteSeule } from '../../utils/unite.utils';
import { MOBILE_OPERATORS, getMobileOperator } from '../../types/payment';
import { COUPURES, decomposerMonnaie, direCoupure, formatF } from '../../utils/fcfa';
import { BilletDessine, PieceDessinee } from './CoupureDessinee';
import { vibrerSucces, vibrerErreur, vibrerTic, vibrerAttente } from '../../utils/haptique';
import { getPictogrammeByNom } from '../../data/catalogue-produits';
import { guidageVocal } from '../../utils/accessMode';
import { relectureDeuxFormes, ligneAjouteeDeuxFormes, type EtatEncaissement as EtatRelu } from '../../services/relectureSpontanee';
import { ChoixUnite } from './ChoixUnite';
import { useCatalogueMaitre, ReferenceMaitre } from '../../hooks/useCatalogueMaitre';
import { RaccourcisProvider } from '../../contexts/RaccourcisContext';
import { ObjectifProvider } from '../../contexts/ObjectifContext';
import { FournisseurDemandePrix, MicroVenteCaisse, type ProduitPreselectionne } from './MicroVenteCaisse';
import { BoutonDirePrix } from './BoutonDirePrix';
import { resoudrePrix } from '../../services/ligneProvisoire';
import { ETAT_INITIAL, empreintePanier, reduire, type EffetEncaissement, type EtatEncaissement, type EtatFinancier } from '../../services/machineEncaissement';
import type { IntentionEncaissement } from '../../voice-offline/grammaireEncaissement';
import { PaveMontant } from '../shared/PaveMontant';
import { useSpeakMessage } from '../../i18n/voice/speakMessage';
import { t as texteMessage } from '../../i18n/voice/runtime';
import { t } from '../../i18n/voice/runtime';
import { avertirEtalGarde } from '../../services/etatCatalogueCaisse';

// PLUS AUCUNE COULEUR EN DUR ICI (VOIX-01, lot F). Les constantes `P` et `BG`
// portaient l'ancienne charte ; la caisse lit maintenant la charte de la
// maquette dans styles/commerce.css (`--caisse-*`), seule source de vérité —
// garde-fou : caisseCharte.test.mts.
//
// Les icônes lucide prennent une TAILLE en nombre (attribut SVG), pas une
// variable CSS : la planche dit 24 px, on le recopie ici, une fois.
const ICONE = 24;

// Pilote ESPÈCES uniquement : la vente à crédit est désactivée en caisse tant
// que les blockers « argent gelé » (I4/I5/I6) ne sont pas traités — le backend
// ne décrémente pas encore le stock pour le crédit et la chaîne crédit n'est pas
// idempotente. Réactivation = chantier crédit dédié (décrément stock backend +
// idempotence), pas un simple retour d'UI. Typé `boolean` volontairement pour
// ne pas figer les conditions en littéral. Voir docs / suivi pré-recette #16.
const CAISSE_CREDIT_ACTIF: boolean = false;

// Pilote ESPÈCES uniquement : le « mobile money » de caisse est DÉCLARATIF
// (aucune intégration ni encaissement réel — on note juste l'opérateur). Le
// laisser visible crée une promesse fonctionnelle contradictoire avec un pilote
// espèces. On le masque tant qu'il n'est pas branché à un vrai encaissement.
// Réactivation = chantier mobile money dédié. Typé `boolean` volontairement.
const CAISSE_MOBILE_MONEY_ACTIF: boolean = false;

function POSCaisseInner() {
  const navigate = useNavigate();
  const location = useLocation();
  // PRODUIT PRÉSÉLECTIONNÉ — arrive par l'ÉTAT DE ROUTE, jamais par une
  // variable globale ni un état caché : « Vendre » depuis la fiche d'un
  // produit (Mon stock) ouvre CETTE page avec le produit déjà choisi. C'est la
  // convention déjà en place dans JULABA (voir RoleDashboard, LoginPassword…),
  // donc lisible, testable, et vide quand on arrive autrement.
  const produitPreselectionne = ((location.state as { produitPreselectionne?: ProduitPreselectionne } | null)?.produitPreselectionne) ?? null;
  const { products, cart, addToCart, removeFromCart, updateCartItemQuantity, updateCartItemPrice, clearCart, getTotalCart, enregistrerVente, refreshProducts, transactions, etatCatalogue, addProduct, getVentesJour } = useCaisse();
  const { speak, reloadTransactions, user, isOnline, currentSession, openDay, closeDay } = useApp();
  const marchandNom = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || (user as any)?.nom || 'Ma boutique';
  // La caisse SUIT le sous-profil (docs/SOUS_PROFILS_MARCHAND.md) : en négoce
  // (demi-grossiste, grossiste), le prix unitaire se discute à chaque vente et
  // les quantités se tapent directement (on ne vend pas 40 cuvettes au +1/+1).
  const sousProfil = user?.sousProfilMarchand ?? null;
  const estNegoce = sousProfil === 'demi_grossiste' || sousProfil === 'grossiste';
  // Confirmations vocales AUTO selon le profil (le même que la connexion) :
  // silencieuses en mode 'lecture' (l'écran affiche déjà tout), parlées en voix/mixte.
  // VOX-05a — `speak` est `async` et attend la fin RÉELLE de la parole
  // (`await audioManager.speak`). On rend sa promesse : c'est elle qui permet
  // à `BoutonDirePrix` d'ouvrir le micro quand Tantie a fini, et non après un
  // délai deviné. Les appelants qui l'ignorent ne changent pas de comportement.
  const dire = (t: string) => { if (guidageVocal()) return speak(t) as unknown as void | Promise<void>; };
  // LES PHRASES SONT DES CLÉS (lot langues, 20/09/2026). `direMessage` suit
  // la même règle de profil que `dire`, mais résout une clé du catalogue i18n
  // dans la langue active et la remet au rendu vocal (contrat-audio.ts), dont
  // le défaut est ce même `speak`. Les phrases de la MACHINE d'encaissement
  // (`effet.texte`) ne passent pas ici : elles sont déjà résolues par la
  // machine et restent dites ET affichées telles quelles.
  const speakMessage = useSpeakMessage();
  const direMessage = (id: string, vars?: Record<string, string | number>) => { if (guidageVocal()) speakMessage(id, vars); };

  const [search, setSearch] = useState('');
  // ── LA MAQUETTE « VENDRE » — TROIS ONGLETS, UNE SURFACE (12/12/2026) ────
  // La vue vente demandée : « Vendre / Historique / Journée » en pastilles, la
  // vente sur la surface, l'encaissement en feuille modale, la journée du
  // marchand à un geste. Même logique, mêmes machines — seule la disposition
  // change.
  const [onglet, setOnglet] = useState<'vendre' | 'historique' | 'journee'>('vendre');
  // L'ENCAISSEMENT VIT EN FEUILLE MODALE (maquette) : « Encaisser · total »
  // ouvre la feuille du bas qui porte reçu, billets, monnaie et validation —
  // exactement le contenu de `renderCartFooter()`, inchangé.
  const [showEncaissement, setShowEncaissement] = useState(false);
  // LE VERROU DE CAISSE (retour terrain 12/12/2026) : vendre exige une
  // journée OUVERTE. Le flux d'ouverture vocal de l'accueil est monté ICI :
  // « Ouvrir ma caisse » depuis la caisse même.
  const [showOuverture, setShowOuverture] = useState(false);
  const [showOpenDayManuel, setShowOpenDayManuel] = useState(false);
  const caisseVerrouillee = !currentSession?.opened;
  // LE COMPTAGE DE CLÔTURE (onglet Journée) : montant compté → écart →
  // Clôturer (closeDay, la même machine que l'accueil).
  const [comptageJour, setComptageJour] = useState('');
  // Aperçu produits sur téléphone (lot A) : la grille est repliée à quelques
  // vignettes tant que la marchande ne demande pas à voir plus. Le panier et
  // l'encaissement sont SOUS la grille — sans ce repli ils seraient à
  // plusieurs écrans de défilement, et la « surface unique » serait un mot.
  const [voirPlusProduits, setVoirPlusProduits] = useState(false);
  const [showCredit, setShowCredit] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>('cash');

  // Montant libre « Autre article » (Phase 3, lot 1) : vendre sans produit listé.
  const [showLibre, setShowLibre] = useState(false);
  const [libreMontant, setLibreMontant] = useState('');
  const [libreDesc, setLibreDesc] = useState('');
  // C-01 (audit catalogue 19/10) — la création d'un VRAI produit depuis la
  // feuille « Autre article » est async : l'écran le DIT pendant l'attente.
  const [creationLibreEnCours, setCreationLibreEnCours] = useState(false);
  // COMBIEN, AU DOIGT — 25/09/2026. La quantité existait déjà quand la vente
  // était DICTÉE (`quantiteDictee`) ; ouverte au doigt, la feuille restait à 1.
  // L'agent de test : « une marchande risque d'entrer directement 2 000 F comme
  // montant libre » pour deux tas. La vente serait juste sur l'ARGENT et fausse
  // sur la QUANTITÉ — donc sur le produit vedette et sur ses statistiques.
  const [libreQte, setLibreQte] = useState(1);
  /** AMB-01 — le prix DIT, tant qu'on ne sait pas s'il vaut pour un ou pour tous. */
  const [prixDitAArbitrer, setPrixDitAArbitrer] = useState<{ montant: number; quantite: number } | null>(null);
  /** Posé AVANT le rendu suivant : un `useState` arriverait trop tard entre
   *  deux relevés de dictée espacés de quelques dizaines de millisecondes. */
  const arbitrageDemandeRef = useRef(false);
  // Une confirmation de vente est dite en DEUX phrases (accusé core-ack-06,
  // puis le montant). Si l'écran est quitté entre les deux, la seconde ne doit
  // pas partir seule sur un autre écran.
  const monteRef = useRef(true);
  useEffect(() => {
    monteRef.current = true;
    return () => { monteRef.current = false; };
  }, []);
  /**
   * AMB-02 — PENDANT L'ARBITRAGE, LA FEUILLE NE DOIT RIEN DEMANDER D'ÉCRIT.
   *
   * AMB-01 pose la bonne question (« 500 F chacun ? 500 F en tout ? ») sur deux
   * grands boutons qui portent chacun leur total. Mais elle la pose SUR LE MÊME
   * PANNEAU que le champ du montant — un champ de saisie, `inputMode="numeric"`,
   * qui appelle le pavé numérique d'Android dès qu'on le touche.
   *
   * Pour celle qui ne lit pas, ce qui s'ouvre alors n'est pas une question à
   * deux réponses : c'est un FORMULAIRE, donc « l'application me demande
   * d'écrire ». Elle se bloque — au moment précis où il ne lui reste qu'à
   * toucher l'une des deux cases. QTE-03 avait déjà retiré l'`autoFocus` pour
   * que le pavé ne s'impose plus ; il reste à ne pas PROPOSER d'écrire pendant
   * qu'on attend un choix.
   *
   * CE N'EST VRAI QUE QUAND ON LUI PARLE. Pour le profil « je lis »
   * (`guidageVocal()` faux), le clavier est la voie NORMALE d'entrée du prix :
   * la feuille ne bouge pas d'un pixel. Même logique qu'`autoFocus`, ligne plus
   * bas — on ne retire jamais à l'une ce qui sert à l'autre.
   *
   * CE QUI RESTE À L'ÉCRAN : le rappel de ce qu'elle a dit, et les deux grands
   * boutons. Tout ce qui se remplit disparaît — le champ du montant et son pavé
   * numérique, la recherche au catalogue, le libellé, le choix d'unité, le
   * « combien », le bouton « Ajouter » (qui est de toute façon désactivé tant
   * qu'aucun prix n'est posé). Une question à deux réponses, et rien d'autre.
   *
   * CE QUI RESTE AUSSI, ET IL LE FAUT : `BoutonDirePrix`. Le masquer le
   * DÉMONTERAIT, et son `ouvrirToutSeul` reposerait « Quel est ton prix ? » en
   * rouvrant le micro au retour de l'arbitrage — on ferait rentrer par la
   * fenêtre la boucle de questions que `arbitrageDemandeRef` vient de fermer.
   * Ce n'est pas un champ à remplir : c'est le micro, et il ne demande rien
   * d'écrit.
   *
   * ET C'EST TRANSITOIRE : dès que l'un des deux boutons est touché,
   * `prixDitAArbitrer` retombe à `null` et la feuille reprend sa forme, inchangée.
   */
  const arbitrageSansClavier = !!prixDitAArbitrer && guidageVocal();
  // « Autre article » sert maintenant DEUX gestes : chercher dans le
  // référentiel maître (Odoo) pour ajouter un vrai article à son catalogue,
  // ou vendre un montant libre quand rien ne correspond. Le second reste
  // disponible tel quel — on n'enlève rien à la marchande.
  const catalogueMaitre = useCatalogueMaitre((user as any)?.id);
  const [refRecherche, setRefRecherche] = useState('');
  const [refChoisie, setRefChoisie] = useState<ReferenceMaitre | null>(null);
  const [refUnite, setRefUnite] = useState('unité');
  // L'UNITÉ DE L'ARTICLE LIBRE SE CHOISIT (lot E). Elle était écrite en dur
  // (« unite ») : la marchande vendait « quelque chose à 500 F » et le code
  // décidait à sa place que c'était « à l'unité » — un tas de gombo devenait
  // une unité de gombo au reçu. Le chemin voisin (référence du catalogue
  // maître) demandait, lui, l'unité ; celui-ci ne demandait rien.
  const [libreUnite, setLibreUnite] = useState('unité');
  const [adoptionEnCours, setAdoptionEnCours] = useState(false);
  const [adoptionMessage, setAdoptionMessage] = useState<string | null>(null);
  // CE QU'ELLE VIENT DE DICTER, quand il n'en manque que le prix (21/09/2026).
  // Porte le nom, la QUANTITÉ et l'unité entendus : sans elle, la feuille
  // « Autre article » s'ouvrait vide et la marchande devait tout retaper —
  // alors que « cinq tomates » venait d'être compris. `null` = la feuille a
  // été ouverte au doigt, comme avant.
  const [venteDictee, setVenteDictee] = useState<{ nom: string; quantite: number; unite: string } | null>(null);

  // Encaissement (Phase 3, lots 2-4) : montant reçu (espèces) + écran « Vente réussie ».
  const [montantRecu, setMontantRecu] = useState('');
  // CHIFFRES OU COUPURES — un choix d'AFFICHAGE, rien d'autre. Les deux
  // chemins écrivent le même `montantRecu` par le même `setMontantRecu` :
  // celle qui touche les billets et celle qui tape le montant produisent
  // exactement la même vérité. Aucun calcul, aucune garde, aucun envoi ne
  // dépend de ce choix — il ne décide que de ce qui est dessiné.
  //
  // LE DÉFAUT RESTE « COUPURES », et c'est délibéré (lot A9). La maquette
  // Manus ouvre sur le pavé de chiffres ; ce serait déplacer le geste premier
  // de la caisse. Toucher les billets qu'on vient de recevoir est le geste du
  // marché (inclusion §2.2) et c'est celui que ce socle rend par défaut depuis
  // le lot F — le mettre derrière un onglet changerait le parcours, pas son
  // habillage. Le pavé est AJOUTÉ comme second chemin, à un doigt d'ici.
  const [saisieEspeces, setSaisieEspeces] = useState<'chiffres' | 'coupures'>('coupures');
  // UI-02 — AFFICHAGE SEULEMENT : le champ montre « 5 000 » hors saisie et la
  // valeur brute pendant qu'elle tape (le curseur ne se bat pas avec les
  // espaces de milliers). `montantRecu` et son `onChange` restent la seule
  // vérité ; ce booléen ne dit que si le clavier est ouvert sur ce champ.
  const [recuEnSaisie, setRecuEnSaisie] = useState(false);
  // `statut` : ce que la vente est VRAIMENT devenue (OFF-01). Il vient du
  // contexte de caisse et de nulle part ailleurs — l'écran ne le redéduit
  // jamais de `navigator.onLine`, qui ment quand l'envoi tombe.
  const [lastSale, setLastSale] = useState<{ montant: number; moyen: string; monnaie: number; produits: any[]; statut: StatutEnregistrement } | null>(null);
  // Mobile money DÉCLARÉ (Chemin A) : opérateur choisi, aucune intégration/argent.
  const [mmOperator, setMmOperator] = useState<string | null>(null);

  const [showSuccess, setShowSuccess] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  // Verrou SYNCHRONE anti double-clic : l'état React (et donc `disabled`) ne se
  // met à jour qu'au render suivant ; un ref bloque le 2e tap dès la même frame.
  const paiementEnCoursRef = useRef(false);

  // Ajout au panier VOCALISÉ : une non-lectrice entend ce qu'elle vient d'ajouter
  // et peut vérifier son panier avant d'encaisser.
  const ajouterAuPanier = (p: any) => {
    // LE VERROU D'ABORD (retour terrain 12/12/2026) : vendre commence au
    // premier produit — tant que la journée n'est pas ouverte, le geste ouvre
    // la porte du matin, pas le panier.
    if (caisseVerrouillee) {
      direMessage('TATA_AJOUTE_PRODUITS_D_ABORD');
      setShowOuverture(true);
      return;
    }
    // CE QU'ELLE ENTEND : la ligne AVEC son unité, et le TOTAL du panier
    // (lot D). « Tomate ajouté » ne disait ni combien, ni à quel prix, ni où
    // en est le panier — et le total ne se disait que si on touchait le
    // chiffre. Le calcul se fait AVANT que l'état ne bouge, sur le panier du
    // rendu courant : un seul addToCart par geste, même fusion de ligne que
    // CaisseContext.addToCart.
    const existante = cart.find(i => i.productIdCatalogue === p.id);
    const q = (existante?.quantite ?? 0) + 1;
    const prixU = prixEffectif(p);
    const totalLigne = (existante?.totalExact ?? (existante ? existante.prix * existante.quantite : 0)) + prixU;
    addToCart(p, 1);
    dire(ligneAjouteeDeuxFormes({ nom: p?.nom || p?.name || 'Produit', quantite: q, unite: p?.unite, totalLigne, totalPanier: total + prixU }).texteParle);
  };

  const fermerAutreArticle = () => {
    setShowLibre(false);
    setLibreMontant(''); setLibreDesc(''); setLibreUnite('unité');
    setRefRecherche(''); setRefChoisie(null); setRefUnite('unité'); setAdoptionMessage(null);
    setVenteDictee(null);
  };

  useEffect(() => {
    if (!showLibre) return;
    const fermerAvecEchap = (event: KeyboardEvent) => {
      if (event.key === 'Escape') fermerAutreArticle();
    };
    window.addEventListener('keydown', fermerAvecEchap);
    return () => window.removeEventListener('keydown', fermerAvecEchap);
  }, [showLibre]);

  /**
   * LA VENTE DICTÉE DONT LE PRIX MANQUE ARRIVE ICI — 21/09/2026, terrain.
   *
   * Elle dit « cinq tomates », son catalogue est vide : jusqu'ici l'écran
   * affichait « J'ai compris : Cinq tomates » et il ne se passait plus RIEN —
   * ni ligne, ni question, ni un mot. Elle n'avait aucun moyen de savoir
   * qu'il fallait appuyer sur « + Autre article ».
   *
   * On ne réécrit pas de chemin : on branche celui qui existe déjà et qui
   * fait exactement ce qu'il faut — chercher la référence, demander SON prix
   * (`TATA_QUEL_PRIX`), puis adopter l'article au catalogue ET au panier
   * (`TATA_ARTICLE_AJOUTE_CATALOGUE`). La seule différence : il s'ouvre
   * PRÉ-REMPLI de ce qu'elle a dit — le nom, la quantité, l'unité — pour
   * qu'il ne reste que le prix à donner. Et tant qu'il n'est pas donné,
   * aucune ligne n'entre au panier : jamais une vente sans montant.
   */
  const ouvrirPrixManquant = ({ nom, quantite, unite, raison, montant }: { nom: string; quantite: number; unite: string | null; raison?: 'prix_manquant' | 'unite_incompatible' | 'ambiguite_prix'; montant?: number }) => {
    const propre = (nom || '').trim();
    const qte = quantite > 0 ? quantite : 1;
    const uniteDite = unite || 'unité';
    setVenteDictee({ nom: propre, quantite: qte, unite: uniteDite });
    // QTE-01 — L'ÉCRAN DOIT DIRE CE QUE LE PANIER VA RECEVOIR.
    //
    // Mesuré sur l'APK `a525fe6`, 03/10/2026 : « cinq piments », prix dit
    // 2 000 F, et l'écran affichait « Combien ? 1 · Total : 2 000 F » pendant
    // que `ajouterMontantLibre` ajoutait bien CINQ piments pour 10 000 F.
    //
    // Les deux lisaient des états DIFFÉRENTS : l'ajout prend `venteDictee`
    // (« la dictée prime quand elle a parlé »), l'affichage prend `libreQte`,
    // qui restait à son défaut de 1 parce que rien ne le posait ici.
    //
    // Ce n'était pas une vente fausse — c'était un ÉCRAN faux, au moment exact
    // où elle décide. Sur l'argent, c'est la même faute : on ne donne jamais
    // deux sens à la même donnée.
    setLibreQte(qte);
    arbitrageDemandeRef.current = false;
    setAdoptionMessage(null);
    setLibreMontant('');
    setLibreDesc(propre);
    setLibreUnite(uniteDite);
    setRefUnite(uniteDite);
    setRefRecherche(propre);
    setShowLibre(true);
    // Une référence du catalogue maître porte le MÊME nom : on la choisit pour
    // elle, et son prix la fera entrer dans son catalogue (elle n'aura plus
    // jamais à le redonner). Sinon on reste sur le montant libre, pré-rempli.
    const exacte = catalogueMaitre.rechercher(propre)
      .find(r => r.nom.trim().toLowerCase() === propre.toLowerCase() && !catalogueMaitre.estAdoptee(r.default_code));
    if (exacte) { choisirReference(exacte); return; }
    setRefChoisie(null);
    // DEUX RAISONS D'OUVRIR CET ÉCRAN, DEUX QUESTIONS. Le prix introuvable se
    // demande (« Quel est ton prix ? ») ; le montant AMBIGU se fait préciser
    // en lui relisant SON chiffre (« 500, c'est le prix d'un seul, ou de tous
    // les 3 ? »). Redemander « quel est ton prix » à quelqu'un qui vient de le
    // dire, c'est lui faire croire qu'on ne l'a pas entendue.
    if (raison === 'ambiguite_prix' && montant != null) {
      direMessage('TATA_AMBIGUITE', { montant, quantite: String(qte) });
      return;
    }
    // QTE-02 — LA QUESTION EST DITE PAR LE BOUTON, QUI ÉCOUTE ENSUITE.
    //
    // Constat de Patrick, 03/10/2026 : « en vocal on est obligé d'appuyer sur
    // le micro pour parler ; si elle ne sait pas lire, elle n'appuiera jamais
    // dessus. » Il a raison, et ma décision précédente était fausse : j'avais
    // écarté l'ouverture automatique pour une raison TECHNIQUE (le micro
    // risquait d'écouter Tantie poser sa question) en oubliant que le bouton
    // ne sert à rien s'il faut savoir qu'il est là.
    //
    // `BoutonDirePrix` sait déjà faire les deux dans le bon ordre : il DIT la
    // question, attend 1 400 ms, PUIS ouvre le micro. L'écran ne dit donc plus
    // la question lui-même — sinon elle serait prononcée deux fois.
  };

  const choisirReference = (r: ReferenceMaitre) => {
    setRefChoisie(r);
    setAdoptionMessage(null);
    setLibreDesc(r.nom);
  };

  /**
   * ADOPTION : la référence devient un article de CETTE marchande, au prix
   * qu'elle vient de poser. Odoo a dit ce qu'est le produit, elle dit combien
   * elle le vend — tant que cette seconde phrase n'est pas dite, il n'y a pas
   * d'article, et donc jamais de vente à 0 F.
   *
   * Elle était en train d'encaisser : une fois l'article créé, on le met
   * DIRECTEMENT au panier. Lui faire rechercher son propre produit juste
   * après l'avoir ajouté serait un pas de plus pour rien, devant une cliente
   * qui attend.
   */
  /** Quantité à poser sur la ligne : celle qu'elle a DITE, sinon 1 (geste tactile). */
  const quantiteDictee = venteDictee?.quantite && venteDictee.quantite > 0 ? venteDictee.quantite : 1;

  const adopterReference = async () => {
    if (!refChoisie || adoptionEnCours) return;
    const prix = Number(libreMontant);
    if (!prix || prix <= 0) {
      setAdoptionMessage('Il faut indiquer ton prix de vente.');
      direMessage('TATA_INDIQUE_PRIX');
      vibrerErreur();
      return;
    }
    setAdoptionEnCours(true);
    setAdoptionMessage(null);
    try {
      const res = await catalogueMaitre.adopter({
        default_code: refChoisie.default_code, prix, unite: refUnite, stock: 0,
      });
      if (!res.ok || !res.produit) {
        setAdoptionMessage(res.message || "Impossible d'ajouter cet article.");
        dire(res.message || t('TATA_ARTICLE_IMPOSSIBLE'));
        vibrerErreur();
        return;
      }
      await refreshProducts();
      // LA QUANTITÉ DITE COMPTE (21/09/2026). Ouverte au doigt, la feuille
      // ajoute 1 comme avant ; ouverte par « cinq tomates », elle ajoute 5 —
      // sinon la marchande donnerait son prix, verrait une seule tomate, et
      // devrait recommencer quatre fois. Le prix qu'elle vient de poser est
      // celui d'UNE unité (c'est la question de TATA_QUEL_PRIX) : le total de
      // la ligne est ce prix multiplié, jamais un chiffre inventé.
      addToCart({
        id: res.produit.id, nom: res.produit.nom, prix: Number(res.produit.prix),
        categorie: res.produit.categorie, stock: Number(res.produit.stock),
        unite: res.produit.unite,
      } as any, quantiteDictee);
      vibrerSucces();
      direMessage('TATA_ARTICLE_AJOUTE_CATALOGUE', { produit: res.produit.nom });
      fermerAutreArticle();
    } finally {
      setAdoptionEnCours(false);
    }
  };

  // Une vente ne peut pas devenir une ligne libre : elle doit viser un produit
  // existant du catalogue pour que le stock soit toujours contrôlable.
  const ajouterMontantLibre = () => {
    const nom = libreDesc.trim() || 'Autre article';
    const message = `Produit absent du catalogue : ${nom}`;
    toast.error(message);
    dire(message);
    vibrerErreur();
  };

  /**
   * C-01 (audit catalogue 19/10) — CRÉER SON PRODUIT DEPUIS LA CAISSE.
   *
   * LE MUR. La dictée sait déjà poser un produit au nom libre
   * (`MicroVenteCaisse.accepterCreation` → `addProduct`) ; le tactile,
   * lui, n'offrait que la ligne synthétique `libre-*` — un montant sans
   * produit : jamais dans Mon stock, marge fausse (0 F d'achat),
   * introuvable demain. Un catalogue pré-enregistré ne doit pas être la
   * SEULE porte vers un article nommé : elle nomme SON produit, l'app
   * le crée tel quel — le back n'a jamais consulté aucun catalogue
   * (`POST /caisse/produits` → `nomDeProduitSaisi`).
   *
   * GARDE ANTI-DOUBLON : le nom tapé existe déjà sur son étal → c'est LUI
   * qui part au panier, au prix qu'elle vient de poser (règle `produitDit` :
   * l'appariement sert à ne pas la dédoubler). Sinon, création réelle
   * (stock 0), puis entrée directe au panier — comme l'adoption : elle est
   * en train d'encaisser, on ne la fait pas chercher son propre produit.
   */
  const creerProduitDepuisFeuille = async () => {
    const nom = libreDesc.trim();
    const montant = Number(libreMontant);
    if (!nom || !montant || montant <= 0 || creationLibreEnCours) return;
    // La quantité DITE compte, même règle que partout ici : le montant posé
    // est celui d'UNE unité, le total de la ligne est ce prix multiplié.
    const qte = venteDictee?.quantite && venteDictee.quantite > 0 ? venteDictee.quantite : Math.max(1, libreQte);
    setCreationLibreEnCours(true);
    try {
      const dejaLa = products.find(p => p.nom.trim().toLowerCase() === nom.toLowerCase());
      const produit = dejaLa ?? await addProduct({ nom, prix: montant, categorie: 'Autre', stock: 0, unite: libreUnite });
      await refreshProducts();
      addToCart({ ...produit, prix: montant, prix_promo: null, promo_fin: null } as any, qte);
      vibrerSucces();
      direMessage('TATA_PRODUIT_AJOUTE_BOUTIQUE', { produit: produit.nom });
      fermerAutreArticle();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Impossible d'ajouter ce produit.";
      setAdoptionMessage(message);
      dire(message);
      vibrerErreur();
    } finally {
      setCreationLibreEnCours(false);
    }
  };

  /** Le geste unique du bouton final : trois portes, une seule phrase.
   *  Référence choisie → adoption ; nom saisi → création réelle ;
   *  sans nom → montant libre (la vente ponctuelle sans produit). */
  const validerFeuilleAutreArticle = () => {
    if (refChoisie) { void adopterReference(); return; }
    if (libreDesc.trim().length > 0) { void creerProduitDepuisFeuille(); return; }
    ajouterMontantLibre();
  };

  const total = getTotalCart();
  const nbItems = cart.reduce((s, i) => s + i.quantite, 0);
  // ── HISTORIQUE DU JOUR (onglet maquette) — les ventes D'AUJOURD'HUI, la
  // même source que « Mes ventes », lue ici sans changer d'écran. ────────
  const ventesJour = useMemo(() => getVentesJour().filter((v) => v.type === 'vente'), [getVentesJour, transactions]);
  const ventesJourTotal = useMemo(() => ventesJour.reduce((somme, v) => somme + (Number(v.montant) || 0), 0), [ventesJour]);
  const ventesJourEnAttente = useMemo(() => ventesJour.filter((v) => v.synced === false).length, [ventesJour]);
  // ── JOURNÉE (onglet maquette) — le résumé de caisse et sa clôture. ───────
  const fondDeCaisseJour = Number(currentSession?.fondInitial || 0);
  const comptage = parseInt(comptageJour.replace(/[^\d]/g, ''), 10) || 0;
  const caisseTheoriqueJour = fondDeCaisseJour + ventesJourTotal;
  const ecartJour = comptage > 0 ? comptage - caisseTheoriqueJour : 0;

  // Espèces : montant reçu composé EN BILLETS (le geste réel du marché — elle
  // touche les coupures reçues au lieu de déchiffrer « 12 500 », inclusion §2.2)
  // + monnaie à rendre décomposée en coupures concrètes.
  const recu = Number(montantRecu) || 0;
  const monnaie = Math.max(0, recu - total);
  const insuffisant = recu > 0 && recu < total;
  const ajouterCoupure = (valeur: number) => {
    setMontantRecu(String(recu + valeur));
    vibrerTic(); // se SENT aussi (bruit du marché, marchande qui n'entend pas)
    dire(direCoupure(valeur));
  };
  const monnaieDecomposee = useMemo(() => decomposerMonnaie(monnaie), [monnaie]);


  const topProducts = useMemo(() => {
    const salesCount: Record<string, number> = {};
    (transactions || []).forEach((t: any) => {
      if (t.type === 'vente' && t.productName) {
        const prod = products.find(p => p.nom === t.productName);
        if (prod) salesCount[prod.id] = (salesCount[prod.id] || 0) + 1;
      }
    });
    return [...products]
      .sort((a, b) => (salesCount[b.id] || 0) - (salesCount[a.id] || 0))
      .slice(0, 2);
  }, [products, transactions]);

  const filtered = useMemo(() => {
    if (search === '') return products;
    return products.filter(p => p.nom.toLowerCase().includes(search.toLowerCase()));
  }, [products, search]);



  const handlePay = async () => {
    if (paiementEnCoursRef.current) return; // anti double-clic (synchrone)
    if (cart.length === 0) return;
    // Vérifier l'existence de chaque produit avant tout encaissement, effet
    // optimiste, annonce de succès ou envoi serveur. Le catalogue courant est
    // la seule source autorisée pour identifier une ligne vendable.
    const produitAbsent = cart.find((ligne) =>
      !ligne.productIdCatalogue || !products.some((produit) => produit.id === ligne.productIdCatalogue),
    );
    if (produitAbsent) {
      const message = `Produit absent du catalogue : ${produitAbsent.nom}`;
      toast.error(message);
      dire(message);
      vibrerErreur();
      return;
    }
    if (total <= 0) {
      direMessage('TATA_MONTANT_TOTAL_INVALIDE');
      return;
    }
    if (paymentMethod === 'credit') return;
    if (paymentMethod === 'cash' && insuffisant) { direMessage('TATA_MONTANT_RECU_INSUFFISANT'); return; }
    if (paymentMethod === 'mobile_money' && !mmOperator) { direMessage('TATA_CHOISIS_OPERATEUR'); return; }
    const estMM = paymentMethod === 'mobile_money';
    const moyen = estMM ? getMobileOperator(mmOperator as string).name : 'Espèces';
    paiementEnCoursRef.current = true;
    setIsProcessing(true);
    try {
      const details = cart.map(i => ({
        // P0.1 — SEUL l'identifiant CATALOGUE traverse. L'identité de ligne
        // est technique : la laisser passer pour un produit est exactement ce
        // que `identifiantProduit` (ARG-16) devait rattraper côté serveur.
        productId: i.productIdCatalogue ?? undefined,
        nom: i.nom,
        quantite: i.quantite,
        prix: i.prix,
        // Total exact (voix/guidé) prioritaire : 500F/3 ne retombe pas juste
        // en FCFA, `prix` n'est qu'un unitaire arrondi (voir CartItem.totalExact).
        total: i.totalExact ?? i.prix * i.quantite,
        prix_achat: (i as any).prixAchat ?? (i as any).prix_achat ?? 0,
        // L'UNITÉ PART AVEC LA VENTE — arbitrage du 19/09/2026. Elle est
        // enregistrée dans `details` (jsonb déjà persisté), donc figée au
        // moment de la vente. Sans elle, changer l'unité d'un produit
        // réécrivait le sens de tout l'historique : « 3 × Tomate » vendues au
        // tas se relisaient au kilo, sans aucun moyen de le savoir.
        unite: i.unite,
      }));
      // D'OÙ VIENT CETTE VENTE. La voix ne fait que remplir le panier : c'est
      // toujours ce bouton qui enregistre. La seule chose qui sache si la
      // marchande a parlé, c'est donc la LIGNE. Une vente compte comme dictée
      // dès qu'au moins une de ses lignes l'est — un panier commencé à la voix
      // puis complété au doigt reste un panier où la voix a servi, et c'est ce
      // qu'elle cherchera dans « Par la voix ».
      const source = cart.some((i) => i.origine === 'vocal') ? 'vocal' : 'kassa';
      // CE QUE LA VENTE EST DEVENUE — OFF-01, 21/09/2026. Le résultat était
      // jeté : les trois issues d'`enregistrerVente` (hors ligne, acceptée par
      // le serveur, envoi tombé alors que le navigateur se croyait en ligne)
      // rendaient `undefined` et s'annonçaient toutes « Vente réussie ».
      const resultat = await enregistrerVente(total, details, moyen, undefined, source);
      // Stock : le BACKEND est seul maître. `/caisse/vente` contrôle et décrémente
      // de façon atomique (SELECT … FOR UPDATE) dans la MÊME transaction. On ne
      // réécrit plus un stock ABSOLU depuis le front : c'était
      // la « double autorité » (R-A) — en concurrence ou au rejeu offline, ce PUT
      // absolu, calculé sur un état local possiblement périmé, écrasait le
      // décrément serveur (stock trop haut, divergence stock/ledger). On reflète
      // désormais l'état autoritaire par un simple refetch.
      void refreshProducts();
      // Écran de fin (Phase 3, lot 4) — capturé AVANT de vider le panier. Il
      // porte le statut : c'est lui qui décide ce que l'écran dit.
      setLastSale({ montant: total, moyen, monnaie: estMM ? 0 : monnaie, produits: details, statut: resultat.statut });
      // LE PANIER EST VIDÉ DANS LES DEUX CAS, et c'est voulu : confirmée ou
      // seulement gardée, la vente est PRISE EN CHARGE (file durable, clé
      // d'idempotence, rejeu automatique). La laisser au panier la ferait
      // ressaisir, donc compter deux fois.
      clearCart();
      setPaymentMethod('cash');
      setMmOperator(null);
      setMontantRecu('');
      setShowSuccess(true);
      if (resultat.statut === 'confirmee') {
        // Confirmation qui se VOIT (écran vert), s'ENTEND (parlée) et se SENT
        // (vibration) : une non-lectrice ou une sourde sait que c'est passé.
        vibrerSucces();
        // L'ACCUSÉ DE RÉCEPTION DE LA VENTE (clip core-ack-06, voix embarquée).
        // Il est dit AVANT le montant, puis on enchaîne : le montant reste la
        // dernière chose entendue, et les deux phrases ne se coupent pas
        // (audioManager ne joue qu'une source à la fois — d'où l'attente).
        void Promise.resolve(dire("C'est calé, ta vente est bien entrée dans la machine.")).then(() => {
          if (!monteRef.current) return;
          direMessage('TATA_VENTE_ENREGISTREE', { total });
        });
      } else {
        // EN ATTENTE D'ENVOI. Aucun signe de succès : pas de `vibrerSucces()`,
        // et surtout pas sous un autre nom. Mais l'attente DOIT se sentir —
        // arbitrage de Patrick du 21/09/2026, qui ferme VOIX-06 : sans canal
        // tactile, l'état ne tenait plus qu'au TTS, et une marchande qui
        // n'entend pas (bruit du marché, voix coupée) et qui ne lit pas
        // n'avait plus rien. Une impulsion COURTE et UNIQUE (90 ms) : ni la
        // double du succès, ni la longue de l'erreur.
        vibrerAttente();
        // Et elle s'ENTEND aussi : doctrine voix — aucune information
        // importante uniquement à l'écran.
        direMessage('TATA_VENTE_GARDEE_TELEPHONE', { total });
      }
    } catch (e) {
      console.error(e);
      vibrerErreur();
      // LE SERVEUR DIT POURQUOI — 25/09/2026. Agent de test : après la
      // fermeture de la journée, « Payer en espèces » ne faisait RIEN. Ni
      // message, ni voix. Or le serveur répondait, mot pour mot : « Ta journée
      // de caisse est fermée. Rouvre-la pour continuer. » — une phrase déjà
      // écrite POUR LA MARCHANDE, que ce `catch` remplaçait par un générique.
      //
      // Une caisse qui refuse une vente sans dire pourquoi est une caisse
      // morte : elle touche, rien ne se passe, elle recommence. C'est le
      // scénario vécu par l'agent, qui a dû aller lire la console.
      //
      // On DIT et on ÉCRIT la raison quand le serveur en donne une (4xx : une
      // vraie réponse métier, pas une panne). Sinon le message générique reste.
      const httpStatus = (e as { status?: unknown } | null)?.status;
      const raison = typeof httpStatus === 'number' && httpStatus >= 400 && httpStatus < 500
        ? String((e as Error).message ?? '').trim()
        : '';
      if (raison) {
        toast.error(raison);
        dire(raison);
      } else {
        // T7 (AUDIT-UX-...-VOIX-2026-10-07, F-V1) : tout ce qui est parlé
        // doit être écrit — la branche 4xx écrit sa raison, le générique
        // écrit la MÊME phrase que dit le catalogue.
        toast.error("La vente n'a pas pu être enregistrée. Réessaie.");
        direMessage('TATA_VENTE_ECHEC');
      }
    }
    finally { paiementEnCoursRef.current = false; setIsProcessing(false); }
  };

  // ── ENCAISSEMENT À LA VOIX (VOIX-01, lot C) ──────────────────────────────
  // « Encaisse » ne paie jamais : Tata relit le compte (« Elle doit 4 000.
  // Elle t'a donné 5 000. Tu rends 1 000. Je valide ? ») et attend « oui
  // valide ». La décision est prise par `reduire` (machineEncaissement.ts),
  // une fonction pure : cet écran ne fait que lui donner l'état financier de
  // l'instant et exécuter l'effet qu'elle rend. Quand l'effet est
  // `encaisser`, on appelle `handlePay` — LA MÊME primitive que le bouton
  // « Payer en espèces », avec le même verrou `paiementEnCoursRef` et les
  // mêmes gardes. Il n'existe pas de second chemin vers `enregistrerVente`.
  //
  // L'ÉTAT FINANCIER DE L'INSTANT. Ce sont les trois nombres que Tata relit
  // et que « oui valide » doit retrouver à l'identique. Les lignes portent le
  // même total que `handlePay` envoie au serveur : l'exact dicté quand il
  // existe, sinon prix × quantité — l'empreinte confirme la vente qui sera
  // écrite, pas une approximation.
  const etatFinancier: EtatFinancier = {
    panierVide: cart.length === 0,
    total,
    recu,
    monnaie,
    // Le bouton accepte un reçu à 0 (elle n'a pas touché les billets) ; la
    // voix, non : « Elle t'a donné 0 » n'est pas un compte qu'on peut relire.
    // Tata demande alors de toucher les billets — au doigt, jamais dictés.
    suffisant: recu > 0 && !insuffisant,
    empreinte: {
      total,
      recu,
      // P0.1 — l'empreinte protège « ces lignes EXACTES n'ont pas changé », donc
      // elle prend l'identité de LIGNE. Avec un identifiant catalogue nullable,
      // deux articles libres différents auraient la même signature et un panier
      // modifié passerait pour celui qu'elle a relu.
      lignes: empreintePanier(cart.map(i => ({ ligneId: i.ligneId, quantite: i.quantite, total: i.totalExact ?? i.prix * i.quantite }))),
    },
  };
  // UN REF, PAS UN useState, et c'est une décision de sécurité : la
  // transition doit être SYNCHRONE. Deux « oui valide » qui arrivent dans la
  // même frame liraient le même état React (« attente ») et paieraient deux
  // fois avant le re-render ; avec un ref, le premier consomme l'attente et
  // le second trouve « repos ». Rien n'est rendu à partir de cet état — il ne
  // pilote que la voix — donc aucun re-render n'est perdu.
  const etatEncaissementRef = useRef<EtatEncaissement>(ETAT_INITIAL);
  // LA RELECTURE SE VOIT AUSSI (décision de Patrick, 20/09/2026) : « conserver
  // speak ; afficher simultanément à l'écran la même relecture financière
  // exacte que celle prononcée, dérivée du même snapshot de machine ». Cet
  // état ne reçoit JAMAIS autre chose que `effet.texte` — pas de phrase
  // reconstruite depuis `total`/`recu` du rendu, qui pourrait différer du
  // compte que la machine a réellement relu. Une seule chaîne, dite et
  // affichée ; null dès que la machine revient au repos (paiement,
  // annulation, panier vidé), et remplacée par la relecture suivante.
  const [relectureAffichee, setRelectureAffichee] = useState<string | null>(null);
  const afficherRelecture = (etat: EtatEncaissement, effet: EffetEncaissement) => {
    if (etat.phase === 'repos') setRelectureAffichee(null);
    else if (effet.type === 'dire') setRelectureAffichee(effet.texte);
  };
  const traiterIntentionEncaissement = (intention: IntentionEncaissement) => {
    const { etat, effet } = reduire(etatEncaissementRef.current, intention, etatFinancier);
    etatEncaissementRef.current = etat;
    if (effet.type === 'rien') return;
    // LA RELECTURE SE VOIT (maquette, encaissement en feuille) : « encaisse »
    // ouvre la feuille qui porte le reçu, les billets et la monnaie — le
    // compte que Tata relit est celui qui est écrit dedans.
    if (etat.phase !== 'repos') setShowEncaissement(true);
    // La réponse à une PHRASE se dit toujours — `speak`, pas `dire`. `dire`
    // tait les confirmations automatiques en mode lecture, parce que l'écran
    // les affiche déjà ; ici la relecture EST la garantie : une marchande qui
    // dit « encaisse » et n'entend rien dirait « oui valide » sans avoir
    // entendu le compte qu'elle confirme. Même règle que les réponses du
    // micro (MicroVenteCaisse parle par `speak`). Et l'écran montre la même
    // phrase, pour celle qui n'a pas entendu — le bruit, le doute.
    afficherRelecture(etat, effet);
    // ARG-17 — LA FORME PARLÉE, et c'est ici que ça compte le plus : le
    // commentaire ci-dessus le dit, cette phrase EST la garantie. Elle
    // s'apprête à confirmer un compte ; l'entendre « 2 zéro zéro zéro » ne lui
    // apprend rien. Second site du défaut, que ni l'audit externe ni moi
    // n'avions vu — c'est la garde qui l'a trouvé.
    if (effet.texteParle) speak(effet.texteParle);
    if (effet.type === 'encaisser') void handlePay();
  };
  // Le moteur vocal tient son gestionnaire dans des fermetures qui peuvent
  // dater d'un rendu antérieur (l'enregistrement a commencé avant que la
  // cliente ajoute un article). Un ref « dernier rendu » garantit que la
  // phrase est jugée sur le panier, le reçu et le `handlePay` d'AUJOURD'HUI —
  // jamais sur ceux d'il y a trois gestes.
  const traiterIntentionRef = useRef(traiterIntentionEncaissement);
  traiterIntentionRef.current = traiterIntentionEncaissement;
  const onIntentionEncaissement = useCallback((intention: IntentionEncaissement) => traiterIntentionRef.current(intention), []);

  // ── « ENCAISSER » (maquette) — ouvre la feuille modale du paiement. ─────────
  // Le verrou d'abord : encaisser sans journée ouverte, c'est compter de
  // l'argent sans point de départ — la porte du matin s'ouvre à la place.
  const ouvrirEncaissement = () => {
    if (nbItems === 0) { direMessage('TATA_AJOUTE_PRODUITS_D_ABORD'); return; }
    if (caisseVerrouillee) { setShowOuverture(true); return; }
    setShowEncaissement(true);
  };

  // ── CLÔTURER LA JOURNÉE (onglet Journée) — la même machine que l'accueil. ───
  const clôturerJournee = async () => {
    if (comptage <= 0) return;
    await closeDay(comptage);
    setComptageJour('');
    toast.success('Journée clôturée. Bon repos.');
  };
  // LE PANIER OU LE REÇU BOUGE → LA CONFIRMATION TOMBE. Un article ajouté
  // pendant que la cliente cherche sa monnaie, un billet touché, « Vider »,
  // le bouton « Payer » lui-même (qui vide le panier) : tout passe par ici, et
  // la machine ne garde une attente que si l'empreinte relue est encore la
  // vraie. Et c'est ici que Tata relit D'ELLE-MÊME (parcours cible, étapes
  // 6→8) : « encaisse », elle touche les billets, et dès que le reçu couvre,
  // la machine rend la relecture du compte de l'instant — on la DIT et on
  // l'AFFICHE, par le même geste que plus haut. Cet effet ne peut jamais
  // être `encaisser` (la machine ne paie que sur « oui valide », et
  // l'énumération exhaustive de son test le prouve) : on ne traite donc que
  // la parole ici, jamais le paiement — `handlePay` n'a qu'un seul appelant
  // vocal, plus haut.
  const etatFinancierRef = useRef(etatFinancier);
  etatFinancierRef.current = etatFinancier;
  const cleEmpreinte = `${total}|${recu}|${etatFinancier.empreinte.lignes}`;
  useEffect(() => {
    const { etat, effet } = reduire(etatEncaissementRef.current, 'etat_financier_change', etatFinancierRef.current);
    etatEncaissementRef.current = etat;
    afficherRelecture(etat, effet);
    // ARG-17 — L'OREILLE REÇOIT LA FORME PARLÉE, PAS LA FORME ÉCRAN.
    // Ici partait `effet.texte`, celui-là même qu'on affiche : « Elle doit
    // 2 000 francs. » avec son espace fine insécable, que la synthèse épelle
    // « 2 zéro zéro zéro ». Au moment où elle doit entendre combien on lui doit.
    if (effet.type === 'dire') speak(effet.texteParle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ne réagit qu'à l'empreinte financière ; `speak` est stable (contexte), `afficherRelecture` n'est qu'un setter
  }, [cleEmpreinte]);

  // RELECTURE SPONTANÉE (lot D) : ce que l'écran recalcule, Tata le redit
  // d'elle-même — « Il manque 2 000 », « Compte juste », « Tu rends 1 000 ».
  // Le total, la monnaie et « compte juste » ne parlaient que si on les
  // touchait : pour une non-lectrice, une information derrière un appui sur
  // un chiffre n'existe pas.
  //
  // DEUX VOIX, UNE SEULE À LA FOIS. Quand la marchande a dit « encaisse », la
  // machine du lot C tient la parole et relit le compte complet (« …Je
  // valide ? ») dès que le reçu suffit ; cette relecture-ci se tait alors
  // sur le compte suffisant pour ne pas dire deux fois la même chose, mais
  // continue de dire « Il manque… » pendant qu'elle compte les billets — la
  // machine, elle, ne parle qu'au moment du compte plein.
  //
  // On mémorise le dernier état SOUMIS, pas le dernier état DIT : sinon vente
  // A → panier vidé → vente B identique rendrait B muette (cas testé dans
  // relectureSpontanee.test.mts).
  const dernierEtatReluRef = useRef<EtatRelu | null>(null);
  useEffect(() => {
    const etat: EtatRelu = { total, recu, nbLignes: cart.length };
    // DEUX FORMES, UNE SOURCE (22/09/2026) : on AFFICHE `texte` (inchangé) et
    // on DIT `texteParle` — « Il manque trois mille francs » au lieu de
    // « 3 000 », que le moteur de synthèse épelait « trois zéro zéro zéro ».
    const relu = relectureDeuxFormes(etat, dernierEtatReluRef.current);
    dernierEtatReluRef.current = etat;
    if (!relu) return;
    const machineParle = etatEncaissementRef.current.phase !== 'repos' && recu >= total;
    if (!machineParle) dire(relu.texteParle);
  }, [total, recu, cart.length]);

  // Crédit désactivé en pilote espèces (CAISSE_CREDIT_ACTIF=false) : ce handler
  // n'est plus atteignable (modal non monté). Conservé pour la réactivation
  // future — mais SANS écriture stock front : le stock reste backend-autoritaire
  // (leçon R-A). Au retour du crédit, le décrément passera par le backend puis un
  // refreshProducts(), jamais par un PUT absolu depuis l'écran de caisse.
  const handleCreditSuccess = () => {
    const details = cart.map(i => ({
      // P0.1 — même règle que le chemin espèces : seul l'identifiant
      // CATALOGUE traverse. Ce chemin est désactivé en pilote, mais il ne doit
      // pas être le seul à pouvoir renvoyer une identité de ligne au serveur.
      productId: i.productIdCatalogue ?? undefined,
      nom: i.nom,
      quantite: i.quantite,
      prix: i.prix,
      total: i.totalExact ?? i.prix * i.quantite,
      prix_achat: (i as any).prixAchat ?? (i as any).prix_achat ?? 0,
      // Même règle que la vente en espèces : l'unité est figée à la vente.
      unite: i.unite,
    }));
    void refreshProducts();
    // Confirmation parlée ET sentie aussi pour la vente à crédit.
    vibrerSucces();
    direMessage('TATA_VENTE_CREDIT_ENREGISTREE', { total });
    // Recharge les totaux du jour (la vente à crédit doit apparaître : convention A).
    void reloadTransactions?.();
    // Le crédit a déjà son accusé de réception serveur quand ce handler tourne.
    setLastSale({ montant: total, moyen: 'Crédit', monnaie: 0, produits: details, statut: 'confirmee' });
    clearCart();
    setPaymentMethod('cash');
    setMontantRecu('');
    setShowCredit(false);
    setShowSuccess(true);
  };

  // « 500 F / tas » — le prix ET l'unité, comme l'étiquette de la maquette
  // (« Unité toujours affichée » : le client comprend immédiatement). Le prix
  // en texte courant semibold, l'unité en gris : deux poids, une seule ligne
  // qui se replie proprement quand la vignette est étroite (« 1 000 F » puis
  // « / kg » dessous).
  const Prix = ({ prix, unite }: { prix: number; unite: string }) => (
    <div style={{ marginTop:'var(--caisse-esp-1)', display:'flex', flexWrap:'wrap', columnGap:'var(--caisse-esp-1)', alignItems:'baseline', justifyContent:'center', font:'var(--caisse-font-bouton)', color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums' }}>
      <span>{prix.toLocaleString('fr-FR')} F</span>
      <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>/ {unite}</span>
    </div>
  );

  // Le stock, en pastille discrète sur la photo : rouge (alerte) quand il
  // reste peu, sinon un chiffre sur fond sombre translucide. Sans le mot
  // « restants » : la vignette fait 80 px, et une non-lectrice lit la
  // couleur, pas le mot — le mot reste dans l'infobulle.
  const StockBadge = ({ stock }: { stock: number }) => {
    const low = stock < 10;
    return (
      <div title={`${stock} ${low ? 'restants' : 'en stock'}`} style={{ position:'absolute', top:'var(--caisse-esp-1)', left:'var(--caisse-esp-1)', background: low ? 'var(--caisse-alerte)' : 'var(--caisse-vert-fonce)', opacity: low ? 1 : 0.8, borderRadius:'var(--caisse-rayon-2)', padding:'2px 6px', font:'var(--caisse-font-legende)', fontWeight:600, color:'white', fontVariantNumeric:'tabular-nums' }}>
        {stock}
      </div>
    );
  };

  // Lignes du panier — factorisées pour être identiques dans le panneau
  // permanent (grand écran) et le panneau coulissant (mobile) : même logique
  // de négoce/prix/quantité, un seul endroit à faire évoluer.
  //
  // LA LIGNE DE LA MAQUETTE (lot F) : vignette · nom · « 3 tas » · 500 F ·
  // 1 500 F · − / +. Sur deux rangées et non une, et c'est un arbitrage
  // lisibilité : à 390 px, une seule rangée obligerait à des boutons de 32 px
  // — sous la cible tactile de 44 px du dépôt — ou à un nom tronqué. Rangée 1 :
  // la vignette, le nom, le total de la ligne (ce qu'elle regarde). Rangée 2 :
  // les gestes − / + autour de la quantité, l'unité et le prix unitaire.
  // Les boutons − / + appellent `updateCartItemQuantity`, la même fonction que
  // les vignettes de la grille appelaient déjà ; la corbeille reste, parce
  // qu'en gros une ligne de 40 cuvettes ne s'enlève pas en 40 gestes.
  const renderCartLines = () => (
    <>
      {cart.map(item => (
        <div key={item.ligneId} style={{ padding:'var(--caisse-esp-3) 0', borderBottom:'1px solid var(--commerce-line)' }}>
          <div style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-2)' }}>
            <ImageWithFallback src={products.find(p => p.id === item.productIdCatalogue)?.image || undefined} fallbackSrc={getPictogrammeByNom(item.nom)} alt="" aria-hidden="true"
              style={{ width:44, height:44, borderRadius:'var(--caisse-rayon-2)', objectFit:'cover', flexShrink:0, background:'var(--caisse-sable)' }} />
            <div style={{ flex:1, minWidth:0, font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{item.nom}</div>
            <div style={{ font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums', whiteSpace:'nowrap' }}>{(item.totalExact ?? item.prix * item.quantite).toLocaleString('fr-FR')} F</div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-2)', marginTop:'var(--caisse-esp-2)', flexWrap:'wrap' }}>
            <div style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-1)' }}>
              <motion.button type="button" whileTap={{ scale:0.86 }} onClick={() => updateCartItemQuantity(item.ligneId, item.quantite-1)} aria-label={`Un ${item.nom} de moins`}
                style={{ width:'var(--caisse-cible-tactile)', height:'var(--caisse-cible-tactile)', borderRadius:'50%', border:'1.5px solid var(--caisse-vert)', background:'var(--caisse-succes)', color:'var(--caisse-vert-fonce)', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', padding:0 }}>
                <Minus size={ICONE} strokeWidth={2.5} />
              </motion.button>
              {estNegoce ? (
                /* Quantité TAPÉE directement (indispensable en gros). */
                <input key={`q-${item.ligneId}-${item.quantite}`} defaultValue={item.quantite}
                  inputMode="numeric" aria-label={`Quantité de ${item.nom}`}
                  onBlur={e => {
                    const v = parseInt(e.target.value.replace(/[^\d]/g, '')) || 0;
                    if (v > 0 && v !== item.quantite) {
                      updateCartItemQuantity(item.ligneId, v);
                      direMessage('TATA_QUANTITE_LIGNE', { produit: item.nom, quantite: String(v) });
                    } else { e.target.value = String(item.quantite); }
                  }}
                  style={{ width:56, minHeight:'var(--caisse-cible-tactile)', border:'1.5px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-2)', padding:'0 var(--caisse-esp-1)', font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)', textAlign:'center', background:'var(--caisse-ivoire)', fontVariantNumeric:'tabular-nums' }} />
              ) : (
                <span style={{ minWidth:32, textAlign:'center', font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)', fontVariantNumeric:'tabular-nums' }}>{item.quantite}</span>
              )}
              <motion.button type="button" whileTap={{ scale:0.86 }} onClick={() => updateCartItemQuantity(item.ligneId, item.quantite+1)} aria-label={`Un ${item.nom} de plus`}
                style={{ width:'var(--caisse-cible-tactile)', height:'var(--caisse-cible-tactile)', borderRadius:'50%', border:'none', background:'var(--caisse-vert)', color:'white', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', padding:0 }}>
                <Plus size={ICONE} strokeWidth={2.5} />
              </motion.button>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-1)', font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)', fontVariantNumeric:'tabular-nums' }}>
              {/* L'UNITÉ, SUR LA LIGNE DE PANIER (lot A — VOIX-01).
                  Elle n'existait, sur téléphone, que dans la barre flottante
                  « Encaisser » — qui vient de disparaître avec la feuille. Sans
                  elle, le panier dit « 3 » : trois quoi ? Trois tas, trois
                  kilos, trois pièces ? C'est la même information que
                  l'étiquette du produit (500 F / tas) et que le reçu ; elle
                  doit se lire au même endroit que la quantité qu'on modifie.
                  Vide quand l'unité n'apprend rien (« unité »). */}
              {uniteSeule(item.quantite, item.unite) && (
                <span style={{ fontWeight:600, color:'var(--encre)' }}>{uniteSeule(item.quantite, item.unite)}</span>
              )}
              <span>·</span>
              {estNegoce ? (
                /* Prix CONVENU pour cette vente — modifiable (négoce). */
                <input key={`p-${item.ligneId}-${item.prix}`} defaultValue={item.prix}
                  inputMode="numeric" aria-label={`Prix unitaire convenu pour ${item.nom}`}
                  onBlur={e => {
                    const v = parseInt(e.target.value.replace(/[^\d]/g, '')) || 0;
                    if (v > 0 && v !== item.prix) {
                      updateCartItemPrice(item.ligneId, v);
                      direMessage('TATA_PRIX_UNITE_LIGNE', { produit: item.nom, prix: v });
                    } else { e.target.value = String(item.prix); }
                  }}
                  style={{ width:72, minHeight:'var(--caisse-cible-tactile)', border:'1.5px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-2)', padding:'0 var(--caisse-esp-1)', font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)', textAlign:'right', background:'var(--caisse-ivoire)', fontVariantNumeric:'tabular-nums' }} />
              ) : (
                <span>{item.prix.toLocaleString('fr-FR')}</span>
              )}
              <span>F</span>
            </div>
            <motion.button type="button" whileTap={{ scale:0.9 }} onClick={() => removeFromCart(item.ligneId)} aria-label={`Enlever ${item.nom}`}
              style={{ marginLeft:'auto', width:'var(--caisse-cible-tactile)', height:'var(--caisse-cible-tactile)', background:'none', border:'none', borderRadius:'var(--caisse-rayon-2)', color:'var(--caisse-gris-texte)', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', padding:0 }}>
              <Trash2 size={ICONE} />
            </motion.button>
          </div>
        </div>
      ))}
    </>
  );

  // Total + moyen de paiement + encaissement — même remarque : une seule
  // version de cette logique, affichée soit dans le sheet mobile, soit dans
  // le panneau permanent grand écran (mockup validé : « Payer en espèces »
  // comme CTA principal unique).
  //
  // LA BARRE TOTAL de la maquette : fond succès, « Total » en titre de
  // section, le montant en grand titre — c'est LE chiffre de l'écran, celui
  // qu'elle regarde avant de dire le prix à la cliente. EN TÊTE DU PANIER, pas
  // sous les lignes (UI-03, arbitrage de Patrick : « faire remonter au minimum
  // le début du panier + la barre Total dans le premier viewport ») : sous les
  // lignes, trois articles suffisaient à la pousser hors du premier écran, et
  // dix l'auraient mise à deux écrans de défilement. Le même bouton, dans les
  // deux dispositions ; il parle toujours (« touche pour entendre »).
  const renderCartTotal = () => (
    <button type="button" onClick={() => direMessage('TATA_TOTAL', { total })}
      aria-label={`Total ${total.toLocaleString('fr-FR')} francs — touche pour entendre`}
      style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-2)', marginBottom:'var(--caisse-esp-3)', background:'var(--caisse-succes)', border:'1.5px solid var(--caisse-vert)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-3) var(--caisse-esp-4)', minHeight:64, cursor:'pointer', fontFamily:'inherit' }}>
      <span style={{ font:'var(--caisse-font-h1)', fontSize:24, color:'var(--encre)' }}>Total</span>
      <span style={{ font:'var(--caisse-font-h1)', fontSize:34, lineHeight:'40px', color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums' }}>{total.toLocaleString('fr-FR')} F</span>
    </button>
  );

  const renderCartFooter = () => (
    <>
      {/* Le total s'ENTEND d'un toucher (tout montant affiché doit
          pouvoir être entendu — docs/INCLUSION.md §2.2). */}
      <h2 style={{ font:'var(--caisse-font-h2)', color:'var(--encre)', margin:'0 0 var(--caisse-esp-2)' }}>Paiement</h2>

      {/* Moyen de paiement — espèces / mobile money (déclaré) / crédit.
          En pilote il n'y a qu'un chip : il ne s'étire pas sur toute la
          largeur, et la mention « espèces uniquement » tient à côté. */}
      <div style={{ display:'flex', alignItems:'center', flexWrap:'wrap', gap:'var(--caisse-esp-2)', marginBottom:'var(--caisse-esp-3)' }}>
        <button type="button" onClick={() => setPaymentMethod('cash')}
          style={{ flex:'0 1 auto', minHeight:'var(--caisse-cible-tactile)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit',
            border: paymentMethod==='cash' ? '2px solid var(--caisse-vert)' : '1.5px solid var(--commerce-line)',
            background: paymentMethod==='cash' ? 'var(--caisse-succes)' : 'var(--caisse-ivoire)', color: paymentMethod==='cash' ? 'var(--caisse-vert-fonce)' : 'var(--caisse-gris-texte)' }}>
          Espèces
        </button>
        {CAISSE_MOBILE_MONEY_ACTIF && (
        <button type="button" onClick={() => setPaymentMethod('mobile_money')}
          style={{ flex:1, minHeight:'var(--caisse-cible-tactile)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit', lineHeight:1.15,
            border: paymentMethod==='mobile_money' ? '2px solid var(--caisse-vert)' : '1.5px solid var(--commerce-line)',
            background: paymentMethod==='mobile_money' ? 'var(--caisse-succes)' : 'var(--caisse-ivoire)', color: paymentMethod==='mobile_money' ? 'var(--caisse-vert-fonce)' : 'var(--caisse-gris-texte)' }}>
          Mobile money
        </button>
        )}
        {CAISSE_CREDIT_ACTIF && (
        <button type="button" onClick={() => { setPaymentMethod('credit'); setShowCredit(true); }}
          style={{ flex:1, minHeight:'var(--caisse-cible-tactile)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit',
            border:'1.5px solid var(--commerce-line)', background:'var(--caisse-ivoire)', color:'var(--caisse-gris-texte)' }}>
          Crédit
        </button>
        )}

        {/* Pilote ESPÈCES : crédit et/ou mobile money désactivés (voir #16). */}
        {(!CAISSE_CREDIT_ACTIF || !CAISSE_MOBILE_MONEY_ACTIF) && (
          <div style={{ font:'var(--caisse-font-legende)', color:'var(--caisse-gris-texte)' }}>
            Caisse pilote : espèces uniquement.
          </div>
        )}
      </div>

      {/* Mobile money DÉCLARÉ : choix de l'opérateur (aucune intégration) */}
      {CAISSE_MOBILE_MONEY_ACTIF && paymentMethod === 'mobile_money' && (
        <div style={{ display:'flex', gap:'var(--caisse-esp-2)', marginBottom:'var(--caisse-esp-3)', flexWrap:'wrap' }}>
          {MOBILE_OPERATORS.map(op => (
            <button type="button" key={op.id} onClick={() => setMmOperator(op.id)}
              style={{ flex:'1 0 30%', minHeight:'var(--caisse-cible-tactile)', padding:'var(--caisse-esp-2)', borderRadius:'var(--caisse-rayon-3)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit',
                border: mmOperator===op.id ? `2px solid ${op.color}` : '1.5px solid var(--commerce-line)',
                background: mmOperator===op.id ? op.color : 'var(--caisse-ivoire)', color: mmOperator===op.id ? op.textColor : 'var(--caisse-gris-texte)' }}>
              {op.name}
            </button>
          ))}
        </div>
      )}

      {/* Espèces : montant reçu EN BILLETS (geste du marché) + monnaie
          à rendre décomposée en coupures. Le champ chiffres reste le
          filet pour celle qui préfère taper.
          ORDRE DES GESTES (lot F) : d'abord les billets qu'elle touche, puis
          la carte « Reçu | Monnaie » de la maquette qui en résulte, juste
          au-dessus du bouton qui termine — le dernier chiffre qu'elle voit
          avant de payer est la monnaie à rendre. */}
      {paymentMethod === 'cash' && (
      <div style={{ marginBottom:'var(--caisse-esp-4)' }}>
        {/* CHIFFRES OU COUPURES — le choix de la maquette. Deux façons
            d'entrer LE MÊME montant reçu : celle qui compte de tête tape, celle
            qui a les billets en main les touche. `aria-pressed` dit lequel est
            actif à une lectrice d'écran ; les deux cibles font 56 px de haut
            (.caisse-cash-choice, styles/commerce.css). */}
        <div role="group" aria-label="Comment entrer le montant reçu" className="caisse-cash-choice">
          <button type="button" aria-pressed={saisieEspeces === 'chiffres'} onClick={() => setSaisieEspeces('chiffres')}>
            <span aria-hidden="true">1 2 3</span><strong>Chiffres</strong>
          </button>
          <button type="button" aria-pressed={saisieEspeces === 'coupures'} onClick={() => setSaisieEspeces('coupures')}>
            <Banknote aria-hidden="true" size={ICONE} /><strong>Billets · Pièces</strong>
          </button>
        </div>

        {saisieEspeces === 'chiffres' ? (
          /* Le PAVÉ de la maquette : grandes touches, montant en grand, aucune
             dépendance au clavier système. Il écrit dans le même `montantRecu`
             que les coupures — `onChange={setMontantRecu}`, rien de plus. */
          <PaveMontant value={montantRecu} onChange={setMontantRecu} color="var(--caisse-vert)"
            ariaLabel="Montant reçu de la cliente" />
        ) : (
          <>
            {/* Les billets qu'elle vient de recevoir : un toucher = un billet
                ajouté (et dit à voix haute). Couleurs proches des vraies coupures. */}
            {/* alignItems:'flex-end' : les billets n'ont plus tous la même hauteur
                (les vraies coupures non plus). Alignés par le bas, ils se lisent
                comme une liasse posée sur la table, pas comme une grille bancale. */}
            <div style={{ display:'flex', gap:'var(--caisse-esp-2)', flexWrap:'wrap', alignItems:'flex-end' }}>
              {COUPURES.filter(c => c.forme === 'billet').map(c => (
                <BilletDessine key={c.valeur} coupure={c} onTouche={() => ajouterCoupure(c.valeur)} />
              ))}
            </div>
            <div style={{ display:'flex', gap:'var(--caisse-esp-2)', marginTop:'var(--caisse-esp-2)', flexWrap:'wrap', alignItems:'center' }}>
              {COUPURES.filter(c => c.forme === 'piece').map(c => (
                <PieceDessinee key={c.valeur} coupure={c} onTouche={() => ajouterCoupure(c.valeur)} />
              ))}
            </div>
          </>
        )}
        {/* « COMPTE JUSTE » SORT DE LA RANGÉE DE PIÈCES et devient pleine
            largeur, sous les deux modes : c'est le geste de celle qui ne compte
            pas les billets. Il porte le total, pour qu'elle voie ce qu'elle
            valide. Le `onClick` n'a pas changé. (Le « montant reçu obligatoire »
            de Manus est HORS de ce lot : catégorie C, non arbitré.) */}
        <button type="button" onClick={() => setMontantRecu(String(total))}
          className="caisse-compte-juste">
          Compte juste · {formatF(total)} F
        </button>

        {/* LA RELECTURE FINANCIÈRE, ÉCRITE. Exactement la phrase que Tata
            vient de dire — la même chaîne, pas une reconstruction — là où
            l'œil est au moment d'encaisser : au-dessus du Reçu | Monnaie et
            du bouton qui termine. Quand elle finit par « Je valide ? », c'est
            la question à laquelle « oui valide » répond, et elle reste
            visible jusqu'à ce que la machine revienne au repos. « Réécouter »
            rejoue la même chaîne. */}
        {relectureAffichee && (
          <div role="status" aria-live="polite"
            style={{ display:'flex', flexDirection:'column', gap:'var(--caisse-esp-3)', marginTop:'var(--caisse-esp-3)', background:'var(--caisse-succes)', border:'1.5px solid var(--caisse-vert)', borderRadius:'var(--caisse-rayon-4)', borderTopLeftRadius:'var(--caisse-rayon-1)', padding:'var(--caisse-esp-3) var(--caisse-esp-4)', minWidth:0 }}>
            {/* Une BULLE, pas une alerte (F2) : le haut-parleur dans son disque
                blanc — le même que celui de la bulle de Tata dans la zone
                voix — et le coin haut-gauche cassé, comme une parole qui
                vient d'en haut. La phrase en texte courant semibold, plus
                grande que les libellés autour : c'est la question à laquelle
                « oui valide » répond. */}
            <div style={{ display:'flex', alignItems:'flex-start', gap:'var(--caisse-esp-3)', minWidth:0 }}>
              <span aria-hidden="true" style={{ width:40, height:40, borderRadius:'50%', background:'white', color:'var(--caisse-vert)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                <Volume2 aria-hidden="true" size={ICONE} style={{ color:'var(--caisse-vert)', flexShrink:0 }} />
              </span>
              <p style={{ flex:1, minWidth:0, margin:0, font:'var(--caisse-font-texte)', fontSize:18, lineHeight:'26px', fontWeight:600, color:'var(--encre)', alignSelf:'center' }}>{relectureAffichee}</p>
            </div>
            <button type="button" onClick={() => speak(relectureAffichee)} aria-label="Réécouter la relecture"
              style={{ alignSelf:'flex-end', display:'flex', alignItems:'center', gap:'var(--caisse-esp-2)', minWidth:'var(--caisse-cible-tactile)', minHeight:'var(--caisse-cible-tactile)', padding:'var(--caisse-esp-2) var(--caisse-esp-4)', borderRadius:'var(--caisse-rayon-3)', border:'1.5px solid var(--caisse-vert)', background:'var(--caisse-ivoire)', color:'var(--caisse-vert-fonce)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit', flexShrink:0 }}>
              <Volume2 aria-hidden="true" size={20} />
              Réécouter
            </button>
          </div>
        )}

        {/* LA CARTE PAIEMENT de la maquette : Reçu | Monnaie. Le reçu reste un
            champ (le filet pour celle qui tape), la monnaie s'entend d'un
            toucher, et se décompose en coupures concrètes dessous. */}
        <div style={{ display:'flex', alignItems:'stretch', gap:'var(--caisse-esp-3)', marginTop:'var(--caisse-esp-3)', background:'var(--caisse-ivoire)', border:'1.5px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-4)', padding:'var(--caisse-esp-4)', minWidth:0 }}>
          <div aria-hidden="true" style={{ alignSelf:'center', width:52, height:52, borderRadius:'50%', background:'var(--caisse-succes)', color:'var(--caisse-vert)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <Banknote size={28} />
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-1)', minHeight:'var(--caisse-cible-tactile)' }}>
              <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>Reçu :</span>
              {recu > 0 && (
                <button type="button" aria-label="Effacer le montant reçu" onClick={() => setMontantRecu('')}
                  style={{ width:'var(--caisse-cible-tactile)', height:'var(--caisse-cible-tactile)', borderRadius:'50%', border:'none', background:'transparent', color:'var(--caisse-alerte)', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', padding:0, flexShrink:0 }}>
                  <X size={ICONE} />
                </button>
              )}
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-1)', minWidth:0 }}>
              {/* minWidth:0 — sans lui, un input vide garde un min-content flexbox
                  qui peut dépasser un conteneur étroit (panneau permanent 400px,
                  repéré en recette visuelle) au lieu de rétrécir avec flex:1. */}
              <input value={recuEnSaisie || recu === 0 ? montantRecu : recu.toLocaleString('fr-FR')} onFocus={() => setRecuEnSaisie(true)} onBlur={() => setRecuEnSaisie(false)} onChange={e => setMontantRecu(e.target.value.replace(/[^\d]/g,''))} inputMode="numeric" placeholder="—" aria-label="Montant reçu"
                style={{ flex:1, minWidth:0, width:'100%', minHeight:'var(--caisse-cible-tactile)', border:'none', outline:'none', textAlign:'left', font:'var(--caisse-font-h1)', fontSize:26, color:'var(--encre)', background:'transparent', fontVariantNumeric:'tabular-nums', padding:0 }} />
              <span style={{ font:'var(--caisse-font-h1)', fontSize:26, color:'var(--encre)' }}>F</span>
            </div>
          </div>
          <div aria-hidden="true" style={{ width:1, background:'var(--commerce-line)', flexShrink:0 }} />
          {recu > 0 && !insuffisant ? (
          <button type="button" onClick={() => direMessage('TATA_MONNAIE_A_RENDRE', { monnaie })}
            aria-label={`Monnaie à rendre ${formatF(monnaie)} francs — touche pour entendre`}
            style={{ flex:1, minWidth:0, background:'none', border:'none', padding:0, cursor:'pointer', fontFamily:'inherit', textAlign:'left' }}>
            <div style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)', minHeight:'var(--caisse-cible-tactile)', display:'flex', alignItems:'center' }}>Monnaie :</div>
            <div style={{ font:'var(--caisse-font-h1)', fontSize:26, color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums', minHeight:'var(--caisse-cible-tactile)', display:'flex', alignItems:'center' }}>{formatF(monnaie)} F</div>
            {/* La monnaie EN COUPURES concrètes : « 2000 ×1 · 500 ×1 » */}
            {monnaie > 0 && monnaieDecomposee.lignes.length > 0 && (
              <div style={{ display:'flex', gap:'var(--caisse-esp-1)', marginTop:'var(--caisse-esp-1)', flexWrap:'wrap' }}>
                {monnaieDecomposee.lignes.map(l => (
                  <span key={l.valeur} style={{ padding:'2px var(--caisse-esp-2)', borderRadius:'var(--caisse-rayon-2)', background:'var(--caisse-succes)', color:'var(--caisse-vert-fonce)', font:'var(--caisse-font-legende)', fontWeight:600, fontVariantNumeric:'tabular-nums' }}>
                    {formatF(l.valeur)} ×{l.nb}
                  </span>
                ))}
                {monnaieDecomposee.reste > 0 && (
                  <span style={{ padding:'2px var(--caisse-esp-2)', borderRadius:'var(--caisse-rayon-2)', background:'var(--caisse-sable)', color:'var(--caisse-gris-texte)', font:'var(--caisse-font-legende)', fontWeight:600 }}>
                    + {formatF(monnaieDecomposee.reste)} F
                  </span>
                )}
              </div>
            )}
          </button>
          ) : (
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)', minHeight:'var(--caisse-cible-tactile)', display:'flex', alignItems:'center' }}>Monnaie :</div>
            <div style={{ font:'var(--caisse-font-h1)', fontSize:26, color:'var(--caisse-gris-texte)', minHeight:'var(--caisse-cible-tactile)', display:'flex', alignItems:'center' }}>—</div>
          </div>
          )}
        </div>
        {insuffisant && (
          <div role="alert" style={{ marginTop:'var(--caisse-esp-2)', font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--caisse-alerte)' }}>Montant reçu insuffisant</div>
        )}
      </div>
      )}

      {(() => {
        const bloque = isProcessing
          || (paymentMethod === 'cash' && insuffisant)
          || (paymentMethod === 'mobile_money' && !mmOperator);
        // CTA unique et fort (mockup validé) : « Payer en espèces » plutôt
        // qu'un « Valider » générique — le moyen de paiement pilote est déjà
        // les espèces par défaut, ce texte le dit directement.
        const label = isProcessing ? 'Traitement...'
          : paymentMethod === 'mobile_money'
            ? (mmOperator ? `Valider — payé par ${getMobileOperator(mmOperator).name}` : 'Choisis l\'opérateur')
            : (monnaie > 0 ? `Payer en espèces · rendre ${monnaie.toLocaleString('fr-FR')} F` : 'Payer en espèces');
        return (
          <motion.button whileTap={{ scale: bloque ? 1 : 0.97 }} onClick={handlePay} disabled={bloque}
            style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:'var(--caisse-esp-3)', border:'none', borderBottom: bloque ? 'none' : '4px solid var(--caisse-vert-fonce)', borderRadius:'var(--caisse-rayon-4)', padding:'var(--caisse-esp-4) var(--caisse-esp-3)', minHeight:72, font:'var(--caisse-font-bouton)', fontSize:22, lineHeight:'28px', color:'white', cursor: bloque ? 'not-allowed':'pointer', textWrap:'balance', background: bloque ? 'var(--caisse-gris-texte)' : 'var(--caisse-vert)' }}>
            <Banknote size={32} aria-hidden="true" style={{ flexShrink:0 }} />
            {label}
          </motion.button>
        );
      })()}

      {/* La signature de la maquette, en légende : la seule ligne de cet
          écran qui ne sert pas à vendre — elle dit pour qui on le fait. */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:'var(--caisse-esp-1)', marginTop:'var(--caisse-esp-3)', font:'var(--caisse-font-legende)', fontStyle:'italic', color:'var(--caisse-vert)' }}>
        <Leaf size={14} aria-hidden="true" />
        <span>Des marchés plus forts, des familles plus heureuses</span>
      </div>
    </>
  );

  return (
    <SubPageLayout
      role="marchand"
      /* RECETTE DU 27/09 — LE TITRE NOMME LE GESTE, PAS LE LIEU.
         On arrive ici par le bouton « Vendre », et l'écran s'annonçait
         « Caisse du jour ». Pour une marchande qui se fait lire l'écran, le
         bouton touché et le titre entendu ne se répondaient pas : elle ne
         pouvait pas savoir qu'elle était arrivée où elle voulait. Même règle
         que CAI-08 — l'étiquette du bouton et le titre de l'écran sont LE
         MÊME MOT. La date et « Bonnes ventes ! » restent juste en dessous :
         rien de ce que « Caisse du jour » disait n'est perdu. */
      title="Vendre"
      variante="caisse"
      fullWidth
      rightContent={
        <div style={{ display:'flex', gap:'var(--caisse-esp-2)', alignItems:'center' }}>
          {/* L'EN-TÊTE DE LA MAQUETTE : la date du jour et « Bonnes ventes ! »
              sous un soleil. Le statut réseau — simple et permanent (mockup
              validé), la donnée existe déjà globalement (useApp().isOnline) —
              reste lisible sans mot : le point vert ou rouge, et « Hors-ligne »
              remplace le souhait quand il n'y a pas de réseau. */}
          <div style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-2)', minHeight:'var(--caisse-cible-tactile)' }} aria-label={isOnline ? 'En ligne' : 'Hors-ligne'}>
            <div style={{ textAlign:'left' }}>
              <div style={{ font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)', whiteSpace:'nowrap' }}>{(d => d.charAt(0).toUpperCase() + d.slice(1))(new Date().toLocaleDateString('fr-FR', { weekday:'short', day:'numeric', month:'short' }))}</div>
              <div style={{ font:'var(--caisse-font-legende)', color: isOnline ? 'var(--caisse-gris-texte)' : 'var(--caisse-alerte)', display:'flex', alignItems:'center', gap:'var(--caisse-esp-1)', whiteSpace:'nowrap' }}>
                <span aria-hidden="true" style={{ width:8, height:8, borderRadius:'50%', background: isOnline ? 'var(--caisse-vert)' : 'var(--caisse-alerte)', flexShrink:0 }} />
                {isOnline ? 'Bonnes ventes !' : 'Hors-ligne'}
              </div>
            </div>
          </div>
          {CAISSE_CREDIT_ACTIF && (
          <motion.button whileTap={{ scale: nbItems > 0 ? 0.95 : 1 }}
            onClick={() => {
              // On n'ouvre le crédit QUE si le panier n'est pas vide (B4).
              if (nbItems === 0) { direMessage('TATA_AJOUTE_PRODUITS_D_ABORD'); return; }
              setPaymentMethod('credit'); setShowCredit(true);
            }}
            style={{ minHeight:'var(--caisse-cible-tactile)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-ivoire)', border:'1px solid var(--commerce-line)', display:'flex', alignItems:'center', justifyContent:'center', padding:'0 var(--caisse-esp-3)', gap:'var(--caisse-esp-1)', cursor: nbItems > 0 ? 'pointer' : 'not-allowed', opacity: nbItems > 0 ? 1 : 0.5 }}>
            <FileText size={ICONE} color="var(--caisse-vert)" />
            <span style={{ font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)' }}>À crédit</span>
          </motion.button>
          )}
          {/* PLUS DE BOUTON « PANIER » ICI (lot A — VOIX-01).
              Il ouvrait une feuille coulissante : le panier et TOUT
              l'encaissement vivaient derrière un bouton que la marchande
              devait savoir chercher. Le panier est maintenant sur la surface,
              sous les produits, aux deux tailles d'écran. Un bouton qui
              n'ouvre plus rien n'a pas à rester. */}
        </div>
      }
    >

      {/* LA MAQUETTE « VENDRE » — LES TROIS PASTILLES (12/12/2026).
          « Vendre / Historique / Journée » : la navigation de la vue vente
          demandée. La pastille active porte le vert d'action, les autres
          restent lisibles et au doigt (cible 44 px). */}
      <div role="tablist" aria-label="Navigation caisse" style={{ display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:'var(--caisse-esp-1)', padding:'var(--caisse-esp-1)', borderRadius:'var(--caisse-rayon-4)', background:'var(--caisse-sable)', border:'1px solid var(--commerce-line)', marginBottom:'var(--caisse-esp-4)' }}>
        {([['vendre', 'Vendre'], ['historique', 'Historique'], ['journee', 'Journée']] as const).map(([id, libelle]) => (
          <button key={id} type="button" role="tab" aria-selected={onglet === id}
            onClick={() => setOnglet(id)}
            style={{ minHeight:44, borderRadius:'var(--caisse-rayon-3)', border:'none', cursor:'pointer', fontFamily:'inherit',
              padding:'var(--caisse-esp-1) var(--caisse-esp-2)',
              font:'var(--caisse-font-bouton)', fontSize:16, lineHeight:'20px',
              background: onglet === id ? 'var(--caisse-vert)' : 'transparent',
              color: onglet === id ? 'white' : 'var(--caisse-gris-texte)' }}>
            {libelle}
          </button>
        ))}
      </div>

      {/* CONTENU — UNE SEULE SURFACE (lot A — VOIX-01).
          Grand écran : grille produits + panier permanent à DROITE.
          Téléphone portrait : grille produits (repliée en aperçu) + panier et
          encaissement SOUS la grille, sur la même page. Dans les deux cas,
          produits, panier, total et « Payer en espèces » vivent sur la même
          route : plus aucune feuille à ouvrir, plus aucun écran à changer. */}
      {onglet === 'vendre' && (
      <div className="lg:flex lg:items-start lg:gap-4">
      <div className="lg:flex-1 lg:min-w-0" style={{ flex:1, overflowY:'auto', padding:'14px 0 0' }}>
        <SyncEchecsBanner />

        {/* LE VERROU DE CAISSE (retour terrain 12/12/2026) — vendre exige une
            journée OUVERTE. La carte porte le cadenas, le pourquoi, et LA
            porte : le flux vocal d'ouverture de l'accueil, monté ici. Tant
            qu'elle est là, aucun produit n'entre au panier et rien ne
            s'encaisse — la même protection que Keiwa sur les dépenses. */}
        {caisseVerrouillee && !showOuverture && (
          <div role="alertdialog" aria-label="Ouvre d'abord ta caisse"
            style={{ display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center', gap:'var(--caisse-esp-2)', padding:'var(--caisse-esp-5) var(--caisse-esp-4)', marginBottom:'var(--caisse-esp-4)', background:'var(--caisse-ivoire)', border:'2px solid var(--caisse-vert)', borderRadius:'var(--caisse-rayon-5)' }}>
            <span aria-hidden="true" style={{ width:56, height:56, borderRadius:'50%', background:'var(--caisse-sable)', color:'var(--caisse-vert-fonce)', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <Lock size={28} />
            </span>
            <div style={{ font:'var(--caisse-font-h2)', color:'var(--encre)' }}>Ouvre d'abord ta caisse</div>
            <p style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)', margin:0, maxWidth:340 }}>
              Dis-moi combien il y a dans ta caisse aujourd'hui — après, tu vends.
              C'est ce qui protège ton argent du jour.
            </p>
            <button type="button" onClick={() => setShowOuverture(true)}
              style={{ minHeight:52, padding:'0 var(--caisse-esp-5)', borderRadius:'var(--caisse-rayon-4)', border:'none', background:'var(--caisse-vert)', color:'white', font:'var(--caisse-font-bouton)', cursor:'pointer', fontFamily:'inherit' }}>
              Ouvrir ma caisse
            </button>
          </div>
        )}
        {showOuverture && (
          <OuvertureCaisseVoix
            dire={(t) => speak(t)}
            onFondDeclare={async (montant) => {
              await openDay(montant);
              speakMessage('MARCHAND_007', { montant });
              setShowOuverture(false);
            }}
            onManuel={() => { setShowOuverture(false); setShowOpenDayManuel(true); }}
            onFermer={() => setShowOuverture(false)}
          />
        )}
        <OpenDayModal isOpen={showOpenDayManuel} onClose={() => setShowOpenDayManuel(false)} />

        {/* LE MICRO — présent AUX TROIS MOMENTS de la vente (lot B).
            Il est rendu ici sans aucune condition : ni sur l'état du panier,
            ni sur celui de l'encaissement. C'est la règle de VOIX-01 rendue
            vérifiable — il n'existe aucun état de la vente où la marchande
            regarde cet écran sans voir le micro. Le moteur vocal est monté
            DANS ce composant : le bouton ne peut pas exister sans lui, ce qui
            interdit le retour du micro décoratif de 2026.
            `onIntentionEncaissement` (lot C) : le micro RECONNAÎT « encaisse »
            et « oui valide », c'est cette page qui décide — elle seule tient
            le compte et la primitive de paiement. */}
        <FournisseurDemandePrix demander={ouvrirPrixManquant}>
        <MicroVenteCaisse produitPreselectionne={produitPreselectionne} onIntentionEncaissement={onIntentionEncaissement} />
        </FournisseurDemandePrix>

        {/* RACCOURCI DE CONTINUITÉ — LE TOTAL AU PREMIER ÉCRAN (règle du
            premier écran, tranchée par Patrick : « sur la caisse portrait le
            Total doit rester visible sans défilement »). Il apparaît dès
            qu'un article est au panier, AU-DESSUS DU PLI (mesuré au banc,
            390x844 : y 520-590), et c'est cette position statique qui satisfait
            la règle. LIMITE CONNUE, dette UI-05 : sa CSS porte bien
            `position: sticky`, mais le conteneur parent (l. 925, `overflowY:
            auto`, antérieur à ce lot) devient son scrollport et ne défile
            jamais sur téléphone — l'épinglage ne s'active donc pas. Un total
            reste malgré tout visible en continu : le raccourci sort vers
            y 590, la barre Total entre vers y 335 de défilement.
            IL NE PAIE RIEN ET N'OUVRE AUCUN ÉCRAN : « Encaisser » fait
            seulement défiler vers le panier complet, déjà présent plus bas sur
            la même surface — la règle « une seule surface » (lot A) tient.
            `role="group"`, ET NON `role="status"` que Manus emploie ici : la
            seule région vivante de cet écran est la relecture financière
            (« Elle doit…, elle t'a donné…, tu rends… »). Avec deux `status`,
            c'est le raccourci — plus haut dans le DOM — qui est lu et mesuré à
            la place du compte : relevé au banc, qui rapportait « Panier · 6 /
            2 900 F » là où il attend la relecture. */}
        {nbItems > 0 && (
          <div className="caisse-panier-raccourci" role="group" aria-label={`Panier : ${nbItems} article${nbItems > 1 ? 's' : ''}, total ${formatF(total)} francs`}>
            <div className="caisse-panier-raccourci-total">
              <span>Panier · {nbItems}</span>
              <strong>{formatF(total)} F</strong>
            </div>
            {/* LA MAQUETTE : « Encaisser » OUVRE LA FEUILLE DE PAIEMENT. Le
                contenu est exactement celui de l'ancien panneau — reçu,
                billets, monnaie, validation — porté par la même logique. */}
            <button type="button" onClick={ouvrirEncaissement}>
              <Banknote size={ICONE} aria-hidden="true" />
              <span>Encaisser</span>
              <ChevronRight size={ICONE} aria-hidden="true" />
            </button>
          </div>
        )}
        {/* UNE ÉTIQUETTE, PAS UNE BOÎTE — le défaut relevé par Patrick le 18/09.
            Il a tapé « banane » et rien n'est arrivé dans le champ : l'écran a
            continué d'afficher l'oignon. La cause n'était pas le filtre, elle
            était ici. Le champ était une <div> : seul le rectangle EXACT de
            l'<input> prenait le focus. La loupe, les 14 px de marge, la bordure
            — tout cela avait l'air d'une barre de recherche et ne répondait
            pas. Une marchande qui vise la loupe tape dans le vide, et ne trouve
            donc AUCUN produit : elle ne peut pas vendre ce qu'elle ne trouve
            pas.
            Une <label> qui ENTOURE l'input donne le focus depuis n'importe
            lequel de ses points. C'est du HTML d'origine, pas un gestionnaire
            de clic à maintenir.
            La hauteur passe à 44 px (13 px de marge haute et basse) : c'est la
            même règle de cible tactile que pour les billets — un doigt, pas un
            curseur. */}
        {/* ── PRODUITS (maquette) — « Produits » à gauche, « Nouveau produit »
            à droite ; la recherche PLEINE LARGEUR dessous. « Voir plus › »
            reste le repli du téléphone (lot A) : il DÉPLIE la grille SUR PLACE,
            il ne change pas d'écran.

            « NOUVEAU PRODUIT » OUVRE LE PARCOURS GUIDÉ — pas la feuille de
            l'article libre. Retour terrain du 12/12 : le bouton ouvrait
            « Chercher un autre produit », elle cherchait ce qu'elle voulait
            CRÉER. La création reste UNIQUE (accueilCableVoix) : la route du
            stock avec son paramètre d'ouverture, le même écran que le vocal
            « ajoute un produit » — et le produit arrive ensuite tout seul
            dans cette grille, via refreshProducts de la caisse. */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-2)', marginBottom:'var(--caisse-esp-1)' }}>
          <h2 style={{ font:'var(--caisse-font-h2)', color:'var(--encre)', margin:0 }}>Produits</h2>
          <motion.button type="button" whileTap={{ scale:0.97 }} onClick={() => navigate('/marchand/stock?ajout=1')}
            aria-label="Nouveau produit"
            style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-1)', minHeight:'var(--caisse-cible-tactile)', padding:'0 var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', border:'1px solid var(--commerce-line)', background:'var(--caisse-ivoire)', color:'var(--caisse-vert)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit' }}>
            <Plus size={ICONE} aria-hidden="true" />
            Nouveau produit
          </motion.button>
        </div>
        {filtered.length > 4 && (
          <div className="lg:hidden" style={{ marginBottom:'var(--caisse-esp-1)' }}>
            <button type="button" onClick={() => setVoirPlusProduits(v => !v)} aria-expanded={voirPlusProduits}
              style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-1)', minHeight:'var(--caisse-cible-tactile)', padding:'0 var(--caisse-esp-2) 0 0', border:'none', background:'transparent', color:'var(--caisse-gris-texte)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit' }}>
              {voirPlusProduits ? 'Voir moins' : 'Voir plus'}
              <ChevronRight size={ICONE} aria-hidden="true" style={{ transform: voirPlusProduits ? 'rotate(90deg)' : 'none' }} />
            </button>
          </div>
        )}

        {/* La recherche PLEINE LARGEUR (maquette) : l'étiquette entoure le
            champ, un doigt sur la loupe donne le focus. Le micro décoratif
            n'y est jamais revenu (VOIX-01) — le seul micro est celui qui marche. */}
        <div style={{ marginBottom:'var(--caisse-esp-1)' }}>
        {/* UNE ÉTIQUETTE, PAS UNE BOÎTE — le défaut relevé par Patrick le 18/09.
            Il a tapé « banane » et rien n'est arrivé dans le champ : l'écran a
            continué d'afficher l'oignon. La cause n'était pas le filtre, elle
            était ici. Le champ était une <div> : seul le rectangle EXACT de
            l'<input> prenait le focus. La loupe, les 14 px de marge, la bordure
            — tout cela avait l'air d'une barre de recherche et ne répondait
            pas. Une marchande qui vise la loupe tape dans le vide, et ne trouve
            donc AUCUN produit : elle ne peut pas vendre ce qu'elle ne trouve
            pas.
            Une <label> qui ENTOURE l'input donne le focus depuis n'importe
            lequel de ses points. C'est du HTML d'origine, pas un gestionnaire
            de clic à maintenir.
            La hauteur passe à 44 px (13 px de marge haute et basse) : c'est la
            même règle de cible tactile que pour les billets — un doigt, pas un
            curseur. */}
        <label style={{ flex:1, minWidth:0, background:'var(--caisse-ivoire)', border:'1px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-3)', padding:'13px 14px', display:'flex', alignItems:'center', gap:'var(--caisse-esp-2)', cursor:'text' }}>
          {/* PAS DE MICROPHONE ICI, ET C'EST VOLONTAIRE.
              Il y en avait un, purement décoratif, à côté du mot « Dites ».
              L'intention était d'éviter un bouton d'apparence cliquable ; le
              résultat était pire. Pour une marchande qui ne lit pas, un micro
              EST une invitation à parler : elle parlait, et rien n'arrivait.
              Deux microphones cohabitaient sur cet écran — celui-ci, inerte,
              et le vrai, le bouton vert de Tata. Rien ne les distinguait pour
              qui ne lit pas.
              Ce champ est un FILTRE qu'on tape. Il le dit maintenant. Le seul
              microphone de l'écran est celui qui marche. */}
          <span aria-hidden="true" style={{ display:'flex', alignItems:'center', flexShrink:0, color:'var(--caisse-gris-texte)' }}>
            <Search size={18} />
          </span>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Chercher un produit…"
            style={{ flex:1, border:'none', outline:'none', background:'transparent', font:'var(--caisse-font-texte)', lineHeight:'18px', color:'var(--encre)', fontFamily:'inherit', minWidth:0 }} />
          {search && <motion.button type="button" aria-label="Effacer la recherche" whileTap={{ scale:0.9 }} onClick={() => setSearch('')} style={{ background:'none', border:'none', cursor:'pointer', padding:0, flexShrink:0, color:'var(--caisse-gris-texte)', display:'flex' }}>
            <X size={ICONE} />
          </motion.button>}
        </label>
        </div>

        {/* LA GRILLE — les cartes ivoire de la maquette : photo, nom,
            « 500 F / tas ». La CARTE ENTIÈRE est le bouton qui ajoute au
            panier (`ajouterAuPanier`, qui le DIT) : plus de « + Ajouter » à
            viser sous la photo. Quand le produit est au panier, la carte se
            borde de vert et porte « ×3 » ; les gestes − / + vivent sur la
            ligne du panier, juste dessous, comme la maquette les dessine.
            « VENTE RAPIDE », fondue ici (lot F) : les deux produits les plus
            vendus (`topProducts`, calculé sur ses ventes réelles) portent un
            éclair au lieu d'une section à part qui les affichait deux fois. */}
        <div style={{ marginBottom:'var(--caisse-esp-4)' }}>
          {/* CAI-06 — CET ÉTAL VIENT DU TÉLÉPHONE, ET ON LE DIT.
              L'état `memoire` était calculé depuis CAI-01 et jamais montré :
              dès qu'il y avait des produits, la grille s'affichait telle
              quelle, qu'ils viennent du serveur ou d'un souvenir vieux de
              trois jours. Une liste périmée présentée comme à jour.

              ON INFORME, ON N'ALARME PAS, ET ON NE BLOQUE RIEN. Au marché il
              n'y a pas de réseau : c'est la situation NORMALE. Le bandeau se
              pose AU-DESSUS de la grille, qui reste entière et touchable — un
              avertissement qui fermerait la caisse la fermerait tous les
              jours. Les mots sont ceux de l'objet qu'elle tient : « ce
              téléphone », jamais « cache », « serveur » ni « synchronisation ». */}
          {avertirEtalGarde(etatCatalogue) && (
            <div role="status" style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:'var(--caisse-esp-2)', marginBottom:'var(--caisse-esp-3)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', background:'var(--caisse-sable)', borderRadius:'var(--caisse-rayon-3)', font:'var(--caisse-font-legende)', color:'var(--caisse-gris-texte)' }}>
              <Smartphone size={16} aria-hidden="true" style={{ flexShrink:0 }} />
              <span>{t('CAISSE_ETAL_GARDE')}</span>
            </div>
          )}
          {filtered.length === 0 ? (
            <div style={{ textAlign:'center', padding:'var(--caisse-esp-7) 0', color:'var(--caisse-gris-texte)', font:'var(--caisse-font-texte)' }}>
              <Package size={48} style={{ margin:'0 auto var(--caisse-esp-3)', opacity:0.4 }} />
              {/* CAI-01 — « AUCUN PRODUIT » N'EST DIT QUE SI LE SERVEUR L'A RÉPONDU.
                  Le banc : « l'écran a demandé au serveur, n'a rien obtenu, et
                  affirme quand même "Aucun produit" ». C'est l'écran de VENTE :
                  une marchande qui lit ça range son téléphone. Trois situations,
                  trois phrases — jamais une seule pour toutes. */}
              {etatCatalogue.type === 'illisible' ? (
                <p style={{ marginBottom:'var(--caisse-esp-4)' }}>
                  Je n’ai pas pu lire tes produits. Ce n’est pas vide&nbsp;: réessaie.
                </p>
              ) : etatCatalogue.type === 'attente' ? (
                <p style={{ marginBottom:'var(--caisse-esp-4)' }}>Je vais chercher tes produits…</p>
              ) : (
                <p style={{ marginBottom:'var(--caisse-esp-4)' }}>Aucun produit</p>
              )}
              <motion.button type="button" whileTap={{ scale:0.97 }} onClick={() => setShowLibre(true)}
                style={{ minHeight:'var(--caisse-cible-tactile)', padding:'var(--caisse-esp-3) var(--caisse-esp-5)', borderRadius:'var(--caisse-rayon-4)', border:'none', background:'var(--caisse-vert)', color:'white', font:'var(--caisse-font-bouton)', cursor:'pointer', fontFamily:'inherit' }}>
                Chercher un autre produit
              </motion.button>
            </div>
          ) : (
            <div className={voirPlusProduits ? 'pos-grille' : 'pos-grille pos-grille-apercu'}>
              {filtered.map((p, i) => {
                const inCart = cart.find(c => c.productIdCatalogue === p.id);
                const enPromo = promoActive(p as any);
                const rapide = topProducts.some(t => t.id === p.id);
                return (
                  <motion.button key={p.id} type="button" initial={{ opacity:0, scale:0.95 }} animate={{ opacity:1, scale:1 }} transition={{ delay: i*0.04 }} whileTap={{ scale:0.96 }}
                    onClick={() => ajouterAuPanier(p)} aria-label={`Ajouter ${p.nom} au panier`}
                    style={{ background:'var(--caisse-ivoire)', border: inCart ? '2px solid var(--caisse-vert)' : '1px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-3)', overflow:'hidden', padding:0, cursor:'pointer', fontFamily:'inherit', textAlign:'center', minWidth:0 }}>
                    <div style={{ position:'relative', width:'100%', aspectRatio:'4 / 3', background:'var(--caisse-sable)', overflow:'hidden' }}>
                      {/* La photo REMPLIT la vignette (F2 : « la densité est trop
                          forte ») : les vignettes emoji hors ligne ont une marge
                          interne, on les grossit légèrement dans leur cadre. */}
                      <ImageWithFallback src={p.image || undefined} fallbackSrc={getPictogrammeByNom(p.nom)} alt="" style={{ width:'100%', height:'100%', objectFit:'cover', display:'block', transform:'scale(1.22)' }} />
                       <StockBadge stock={p.stock || 0} />
                      {enPromo && (
                        <div style={{ position:'absolute', top:'var(--caisse-esp-1)', right:'var(--caisse-esp-1)', background:'var(--caisse-alerte)', borderRadius:'var(--caisse-rayon-2)', padding:'2px 6px', font:'var(--caisse-font-legende)', fontWeight:600, color:'white' }}>
                          -{remisePct(p as any)}%
                        </div>
                      )}
                      {rapide && !inCart && (
                        <div title="Vente rapide : parmi tes produits les plus vendus" style={{ position:'absolute', bottom:'var(--caisse-esp-1)', right:'var(--caisse-esp-1)', width:24, height:24, borderRadius:'50%', background:'var(--caisse-vert-fonce)', color:'white', display:'flex', alignItems:'center', justifyContent:'center' }}>
                          <Zap size={14} aria-hidden="true" />
                        </div>
                      )}
                      {inCart && (
                        <div style={{ position:'absolute', bottom:'var(--caisse-esp-1)', right:'var(--caisse-esp-1)', background:'var(--caisse-vert)', borderRadius:'var(--caisse-rayon-2)', padding:'2px 6px', font:'var(--caisse-font-legende)', fontWeight:600, color:'white', fontVariantNumeric:'tabular-nums' }}>
                          ×{inCart.quantite}
                        </div>
                      )}
                    </div>
                    <div style={{ padding:'var(--caisse-esp-1) var(--caisse-esp-1) var(--caisse-esp-2)', width:'100%', boxSizing:'border-box' }}>
                      <div style={{ font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{p.nom}</div>
                      {enPromo ? (
                        <div style={{ marginTop:'var(--caisse-esp-1)', display:'flex', flexWrap:'wrap', columnGap:'var(--caisse-esp-1)', alignItems:'baseline', justifyContent:'center', font:'var(--caisse-font-bouton)', color:'var(--caisse-alerte)', fontVariantNumeric:'tabular-nums' }}>
                          <span>{prixEffectif(p as any).toLocaleString('fr-FR')} F</span>
                          <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>/ {p.unite}</span>
                          <span style={{ fontWeight:400, fontSize:12, color:'var(--caisse-gris-texte)', textDecoration:'line-through' }}>{(p.prix||0).toLocaleString('fr-FR')}</span>
                        </div>
                      ) : (
                        <Prix prix={p.prix||0} unite={p.unite} />
                      )}
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>

        {/* ── « PANIER ACTUEL » — LA CARTE DE LA MAQUETTE (12/12/2026) ────────
            Une seule carte, toutes tailles d'écran, SOUS la grille : titre et
            compteur, lignes avec − / + et suppression, barre Total, et le
            bouton « Encaisser · total » qui ouvre LA FEUILLE DE PAIEMENT
            (contenu inchangé de l'ancien panneau : reçu, billets, monnaie,
            validation — `renderCartFooter()`, la même machine). */}
        <section aria-label="Panier actuel" style={{ marginBottom:'var(--caisse-esp-5)' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-2)', marginBottom:'var(--caisse-esp-2)' }}>
            <h2 style={{ font:'var(--caisse-font-h2)', color:'var(--encre)', margin:0 }}>
              Panier actuel{nbItems > 0 && <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}> ({nbItems === 1 ? '1 article' : `${nbItems} articles`})</span>}
            </h2>
            {nbItems > 0 && (
              <button type="button" onClick={clearCart}
                style={{ display:'flex', alignItems:'center', gap:'var(--caisse-esp-1)', minHeight:'var(--caisse-cible-tactile)', padding:'0 var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', border:'none', background:'var(--caisse-sable)', color:'var(--encre)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit' }}>
                <Trash2 size={ICONE} aria-hidden="true" color="var(--caisse-gris-texte)" />
                Vider le panier
              </button>
            )}
          </div>
          {nbItems === 0 ? (
            <div style={{ background:'var(--caisse-ivoire)', border:'1.5px dashed var(--commerce-line)', borderRadius:'var(--caisse-rayon-4)', textAlign:'center', padding:'var(--caisse-esp-5) var(--caisse-esp-4)', color:'var(--caisse-gris-texte)', font:'var(--caisse-font-texte)' }}>
              Touche un produit pour l'ajouter au panier.
            </div>
          ) : (
            <div style={{ background:'var(--caisse-ivoire)', border:'1px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-4)', padding:'var(--caisse-esp-4)', display:'flex', flexDirection:'column', gap:'var(--caisse-esp-3)' }}>
              {renderCartLines()}
              {renderCartTotal()}
              {/* « ENCAISSER · TOTAL » — le geste unique de la maquette : la
                  feuille modale du paiement s'ouvre sur lui. */}
              <motion.button type="button" whileTap={{ scale:0.98 }} onClick={ouvrirEncaissement}
                aria-label={`Encaisser ${total.toLocaleString('fr-FR')} francs`}
                style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:'var(--caisse-esp-2)', minHeight:56, border:'none', borderRadius:'var(--caisse-rayon-4)', background:'var(--caisse-vert)', color:'white', font:'var(--caisse-font-bouton)', fontSize:20, cursor:'pointer', fontFamily:'inherit' }}>
                <Banknote size={ICONE} aria-hidden="true" />
                Encaisser · {formatF(total)} F
              </motion.button>
            </div>
          )}
        </section>
      </div>
      </div>
      )}

      {/* ── ONGLET HISTORIQUE (maquette) — les ventes du jour, sans quitter
          la caisse. Total du jour, file d'attente de synchro, et la liste :
          heure, articles, montant, statut. Rien de nouveau sous le soleil —
          `getVentesJour()`, la même source que « Mes ventes ». */}
      {onglet === 'historique' && (
        <section aria-label="Historique des ventes du jour" style={{ display:'flex', flexDirection:'column', gap:'var(--caisse-esp-4)' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-3)', padding:'var(--caisse-esp-4) var(--caisse-esp-5)', background:'var(--caisse-ivoire)', border:'1px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-4)' }}>
            <div style={{ display:'flex', flexDirection:'column', gap:'var(--caisse-esp-1)' }}>
              <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>Total du jour</span>
              <span style={{ font:'var(--caisse-font-h1)', color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums' }}>{ventesJourTotal.toLocaleString('fr-FR')} F</span>
            </div>
            <span style={{ font:'var(--caisse-font-legende)', fontWeight:700, padding:'var(--caisse-esp-1) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-succes)', color:'var(--caisse-vert-fonce)', whiteSpace:'nowrap' }}>
              {ventesJourEnAttente === 0 ? 'Tout est envoyé' : `${ventesJourEnAttente} en attente`}
            </span>
          </div>

          {ventesJour.length === 0 ? (
            <div style={{ textAlign:'center', padding:'var(--caisse-esp-7) var(--caisse-esp-4)', color:'var(--caisse-gris-texte)', font:'var(--caisse-font-texte)', background:'var(--caisse-ivoire)', border:'1.5px dashed var(--commerce-line)', borderRadius:'var(--caisse-rayon-4)' }}>
              Aucune vente pour l'instant. Ta première t'attend sur l'onglet Vendre.
            </div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:'var(--caisse-esp-3)' }}>
              {ventesJour.map((vente) => {
                const articles = Array.isArray(vente.produits)
                  ? (vente.produits as Array<{ nom?: string; quantite?: number }>).map((l) => `${l.quantite ?? 1} ${l.nom ?? 'article'}`).join(' · ')
                  : '';
                const heure = new Date(vente.date).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
                return (
                  <article key={vente.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-3)', padding:'var(--caisse-esp-3) var(--caisse-esp-4)', background:'var(--caisse-ivoire)', border:'1px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-4)' }}>
                    <div style={{ display:'flex', flexDirection:'column', gap:'var(--caisse-esp-1)', minWidth:0 }}>
                      <span style={{ font:'var(--caisse-font-texte)', fontWeight:700, color:'var(--encre)', fontVariantNumeric:'tabular-nums' }}>{heure} · {vente.id?.slice(0, 8) || '—'}</span>
                      <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{articles || vente.notes || 'Vente'}</span>
                    </div>
                    <span style={{ font:'var(--caisse-font-h2)', color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums', flexShrink:0 }}>
                      {(Number(vente.montant) || 0).toLocaleString('fr-FR')} F
                    </span>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ── ONGLET JOURNÉE (maquette) — le résumé de caisse et sa clôture.
          Fond de caisse, ventes du jour, montant compté, écart, et le geste
          final : « Clôturer la journée » (closeDay — la machine de l'accueil). */}
      {onglet === 'journee' && (
        <section aria-label="Résumé de caisse" style={{ display:'flex', flexDirection:'column', gap:'var(--caisse-esp-4)', padding:'var(--caisse-esp-4) var(--caisse-esp-5)', background:'var(--caisse-ivoire)', border:'1px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-5)', maxWidth:560 }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-3)' }}>
            <h2 style={{ font:'var(--caisse-font-h2)', color:'var(--encre)', margin:0 }}>Résumé de caisse</h2>
            <span style={{ font:'var(--caisse-font-legende)', fontWeight:700, padding:'var(--caisse-esp-1) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-succes)', color:'var(--caisse-vert-fonce)' }}>
              {currentSession?.opened ? `Ouverte · ${new Date(currentSession.openedAt || Date.now()).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' })}` : 'Fermée'}
            </span>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(150px, 1fr))', gap:'var(--caisse-esp-3)' }}>
            <div style={{ padding:'var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-sable)', display:'flex', flexDirection:'column', gap:'var(--caisse-esp-1)' }}>
              <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>Fond de caisse</span>
              <span style={{ font:'var(--caisse-font-h2)', color:'var(--encre)', fontVariantNumeric:'tabular-nums' }}>{fondDeCaisseJour.toLocaleString('fr-FR')} F</span>
            </div>
            <div style={{ padding:'var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-sable)', display:'flex', flexDirection:'column', gap:'var(--caisse-esp-1)' }}>
              <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>Ventes du jour</span>
              <span style={{ font:'var(--caisse-font-h2)', color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums' }}>{ventesJourTotal.toLocaleString('fr-FR')} F</span>
            </div>
          </div>
          <label style={{ display:'flex', flexDirection:'column', gap:'var(--caisse-esp-1)' }}>
            <span style={{ font:'var(--caisse-font-texte)', fontWeight:600, color:'var(--encre)' }}>Montant compté (F CFA)</span>
            <input
              value={comptageJour}
              onChange={(e) => setComptageJour(e.target.value.replace(/[^\d]/g, ''))}
              inputMode="numeric"
              placeholder="—"
              aria-label="Montant compté en fin de journée"
              style={{ width:'100%', boxSizing:'border-box', minHeight:'var(--caisse-cible-tactile)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', border:'1.5px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-3)', font:'var(--caisse-font-h1)', fontSize:26, color:'var(--encre)', fontVariantNumeric:'tabular-nums', outline:'none', fontFamily:'inherit' }}
            />
          </label>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-3)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-sable)' }}>
            <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>Caisse attendue</span>
            <span style={{ font:'var(--caisse-font-h2)', color:'var(--encre)', fontVariantNumeric:'tabular-nums' }}>{caisseTheoriqueJour.toLocaleString('fr-FR')} F</span>
          </div>
          {comptage > 0 && (
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-3)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-succes)' }} role="status">
              <span style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)' }}>Écart de clôture</span>
              <span style={{ font:'var(--caisse-font-h2)', color: ecartJour === 0 ? 'var(--caisse-vert-fonce)' : 'var(--caisse-alerte)', fontVariantNumeric:'tabular-nums' }}>
                {ecartJour === 0 ? 'Compte juste' : `${ecartJour > 0 ? '+' : ''}${ecartJour.toLocaleString('fr-FR')} F`}
              </span>
            </div>
          )}
          <motion.button type="button" whileTap={{ scale:0.98 }} onClick={() => { void clôturerJournee(); }} disabled={comptage <= 0}
            style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:'var(--caisse-esp-2)', minHeight:56, border:'none', borderRadius:'var(--caisse-rayon-4)', background: comptage > 0 ? 'var(--caisse-vert)' : 'var(--caisse-gris-texte)', color:'white', font:'var(--caisse-font-bouton)', cursor: comptage > 0 ? 'pointer' : 'not-allowed', fontFamily:'inherit', opacity: comptage > 0 ? 1 : 0.6 }}>
            <Lock size={ICONE} aria-hidden="true" />
            Clôturer la journée
          </motion.button>
        </section>
      )}

      {/* ── LA FEUILLE DE PAIEMENT (maquette) — l'encaissement en bas de
          l'écran. Son contenu est EXACTEMENT l'ancien panneau permanent :
          `renderCartFooter()` porte le moyen de paiement, le reçu en billets
          ou en chiffres, « Compte juste », la relecture financière et le
          bouton qui valide — la même machine, le même verrou
          `paiementEnCoursRef`, rien ne change pour la voix. */}
      <AnimatePresence>
        {showEncaissement && nbItems > 0 && (
          <motion.div
            initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            onClick={() => setShowEncaissement(false)}
            style={{ position:'fixed', inset:0, zIndex:115, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'flex-end', justifyContent:'center' }}
            role="dialog" aria-modal="true" aria-label="Paiement espèces"
          >
            <motion.div
              initial={{ y:60 }} animate={{ y:0 }} exit={{ y:60 }}
              transition={{ type:'spring', damping:30, stiffness:300 }}
              onClick={(e) => e.stopPropagation()}
              style={{ width:'100%', maxWidth:560, maxHeight:'92vh', overflowY:'auto', background:'var(--caisse-ivoire)', borderTopLeftRadius:'var(--caisse-rayon-5)', borderTopRightRadius:'var(--caisse-rayon-5)', padding:'var(--caisse-esp-3) var(--caisse-esp-4) calc(var(--caisse-esp-5) + env(safe-area-inset-bottom))' }}
            >
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-2)', marginBottom:'var(--caisse-esp-2)' }}>
                <div style={{ font:'var(--caisse-font-h2)', color:'var(--encre)' }}>Paiement espèces</div>
                <button type="button" onClick={() => setShowEncaissement(false)} aria-label="Fermer le paiement"
                  style={{ width:44, height:44, display:'inline-flex', alignItems:'center', justifyContent:'center', border:'1px solid var(--trait)', borderRadius:'50%', background:'transparent', color:'var(--encre)', cursor:'pointer', flexShrink:0 }}>
                  <X size={22} aria-hidden="true" />
                </button>
              </div>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'var(--caisse-esp-2)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-sable)', marginBottom:'var(--caisse-esp-3)' }}>
                <span style={{ font:'var(--caisse-font-texte)', color:'var(--encre)' }}>À payer</span>
                <span style={{ font:'var(--caisse-font-h1)', color:'var(--caisse-vert-fonce)', fontVariantNumeric:'tabular-nums' }}>{total.toLocaleString('fr-FR')} F</span>
              </div>
              {renderCartFooter()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Crédit désactivé en pilote espèces : le modal n'est jamais monté (les
          boutons déclencheurs sont masqués ; ce garde interdit tout accès résiduel). */}
      {CAISSE_CREDIT_ACTIF && (
      <CreditModal
        isOpen={showCredit}
        onClose={() => { setShowCredit(false); setPaymentMethod('cash'); }}
        cart={cart.map(i => ({ nom: i.nom, quantite: i.quantite, prix: i.prix }))}
        total={total}
        onSuccess={handleCreditSuccess}
      />
      )}

      {/* Feuille « Autre article » — montant libre (Phase 3, lot 1) */}
      <AnimatePresence>
        {showLibre && (
          <motion.div
            initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            onClick={fermerAutreArticle}
            style={{ position:'fixed', inset:0, zIndex:110, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'flex-end', justifyContent:'center' }}
            role="dialog" aria-modal="true" aria-label="Chercher un autre produit"
          >
            <motion.div
              initial={{ y:40 }} animate={{ y:0 }} exit={{ y:40 }}
              onClick={e => e.stopPropagation()}
              style={{ width:'100%', maxWidth:480, background:'var(--caisse-ivoire)', borderTopLeftRadius:'var(--caisse-rayon-5)', borderTopRightRadius:'var(--caisse-rayon-5)', padding:'var(--caisse-esp-5) var(--caisse-esp-4) calc(var(--caisse-esp-5) + env(safe-area-inset-bottom))' }}
            >
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, marginBottom:'var(--caisse-esp-4)' }}>
                <div style={{ font:'var(--caisse-font-h2)', color:'var(--encre)' }}>Chercher un autre produit</div>
                <button type="button" onClick={fermerAutreArticle} aria-label="Fermer la recherche produit"
                  style={{ width:44, height:44, display:'inline-flex', alignItems:'center', justifyContent:'center', border:'1px solid var(--trait)', borderRadius:'50%', background:'transparent', color:'var(--encre)', cursor:'pointer', flexShrink:0 }}>
                  <X size={22} aria-hidden="true" />
                </button>
              </div>

              {/* CE QU'ELLE VIENT DE DIRE, RENDU VISIBLE (21/09/2026). La
                  feuille s'ouvrait vide alors que « cinq tomates » venait
                  d'être compris : elle devait tout retaper. Ici, sa phrase est
                  rappelée telle qu'entendue, et le total se calcule sous ses
                  yeux dès qu'elle pose son prix — aucun chiffre n'est inventé,
                  c'est son prix multiplié par ce qu'elle a dit. */}
              {venteDictee && (
                <div data-test="rappel-dictee"
                  style={{ border:'1.5px solid var(--caisse-vert)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-3)', marginBottom:'var(--caisse-esp-4)', background:'var(--caisse-succes)' }}>
                  <div style={{ font:'var(--caisse-font-texte)', fontWeight:700, color:'var(--encre)' }}>
                    {quantiteAvecUnite(venteDictee.quantite, venteDictee.unite)} de {venteDictee.nom}
                  </div>
                  <div style={{ fontSize:12, color:'var(--encre-3)', marginTop:2 }}>
                    {Number(libreMontant) > 0
                      ? `Total : ${formatF(Number(libreMontant) * venteDictee.quantite)} F`
                      : 'Il ne manque que ton prix.'}
                  </div>
                </div>
              )}

              {/* ── 1. Chercher dans le catalogue maître (Odoo) ────────────
                  La recherche est LOCALE (voir useCatalogueMaitre) : elle
                  fonctionne hors ligne et ne déclenche pas un appel réseau à
                  chaque lettre tapée. */}
              {!refChoisie && !arbitrageSansClavier && (
                <>
                  <label style={{ fontSize:12, fontWeight:700, color:'var(--encre-3)' }}>Chercher un produit</label>
                  <input
                    value={refRecherche}
                    onChange={e => setRefRecherche(e.target.value)}
                    placeholder="ex. tomate, igname…"
                    style={{ width:'100%', boxSizing:'border-box', border:'1.5px solid var(--trait)', borderRadius:14, padding:'12px 14px', marginTop:6, marginBottom:8, fontSize:15, color:'var(--encre)', outline:'none', fontFamily:'inherit' }}
                  />
                  {refRecherche.trim().length > 0 && (() => {
                    const terme = refRecherche.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
                    const produitsExistants = products.filter((p: any) => {
                      const nom = String(p.nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
                      return terme && nom.includes(terme);
                    }).slice(0, 8);
                    const trouves = catalogueMaitre.rechercher(refRecherche);
                    // C-A3 (audit catalogue 19/10) — LA SORTIE EXISTE, AVANT
                    // MÊME LA LISTE. Le catalogue maître est une SUGGESTION,
                    // jamais une porte à sens unique : ce qu'elle a tapé peut
                    // devenir SON produit, ici, qu'il y ait des références ou
                    // non. (Avant : « Rien trouvé → vendez un montant libre ».)
                    return (
                       <div style={{ display:'flex', flexDirection:'column', gap:6, marginBottom:12, maxHeight:260, overflowY:'auto' }}>
                         {produitsExistants.map((p: any) => {
                           return (
                             <button type="button" key={`existant-${p.id}`} onClick={() => { ajouterAuPanier(p); fermerAutreArticle(); }}
                               style={{ textAlign:'left', border:'1.5px solid var(--caisse-vert)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-3)', minHeight:'var(--caisse-cible-tactile)', background:'var(--caisse-succes)', cursor:'pointer', fontFamily:'inherit' }}>
                               <div style={{ fontSize:15, fontWeight:700, color:'var(--encre)' }}>{p.nom}</div>
                               <div style={{ fontSize:11, color:'var(--encre-3)', marginTop:2 }}>{Number(p.stock) <= 0 ? 'Rupture : une confirmation sera demandée' : `Déjà dans ta caisse · ${p.stock ?? '—'} en stock`}</div>
                             </button>
                           );
                         })}
                        {trouves.map(r => {
                          const deja = catalogueMaitre.estAdoptee(r.default_code);
                          return (
                            <button
                              type="button" key={r.default_code}
                              onClick={() => { if (!deja) choisirReference(r); }}
                              disabled={deja}
                              style={{ textAlign:'left', border:'1px solid var(--commerce-line)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-3)', minHeight:'var(--caisse-cible-tactile)', background: deja ? 'var(--caisse-sable)' : 'white', cursor: deja ? 'default' : 'pointer', fontFamily:'inherit', opacity: deja ? 0.7 : 1 }}
                            >
                              <div style={{ fontSize:15, fontWeight:700, color:'var(--encre)' }}>{r.nom}</div>
                              <div style={{ fontSize:11, color:'var(--encre-3)', marginTop:2 }}>
                                {deja ? 'Déjà dans ta caisse' : (r.categorie || 'Catalogue JULABA')}
                              </div>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => { setRefChoisie(null); setLibreDesc(refRecherche.trim()); setAdoptionMessage(null); }}
                          style={{ textAlign:'left', border:'1.5px dashed var(--caisse-vert)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-3)', minHeight:'var(--caisse-cible-tactile)', background:'var(--caisse-succes)', cursor:'pointer', fontFamily:'inherit' }}
                        >
                          <div style={{ fontSize:15, fontWeight:800, color:'var(--caisse-vert-fonce)' }}>Créer « {refRecherche.trim()} » comme nouveau produit</div>
                          <div style={{ fontSize:11, color:'var(--encre-3)', marginTop:2 }}>Ton produit, ton prix — pas dans la liste</div>
                        </button>
                      </div>
                    );
                  })()}
                  {catalogueMaitre.source === 'cache' && (
                    // On le DIT plutôt que de laisser croire que la liste est
                    // à jour : elle est utilisable, simplement pas fraîche.
                    <div style={{ fontSize:11, color:'var(--encre-3)', marginBottom:10 }}>
                      Liste enregistrée sur ce téléphone (pas de réseau).
                    </div>
                  )}
                  <div style={{ display:'flex', alignItems:'center', gap:10, margin:'4px 0 14px' }}>
                    <div style={{ flex:1, height:1, background:'var(--trait)' }} />
                    {/* LA SECONDE PORTE EST NOMMÉE PAR CE QUI L'AMÈNE. « OU
                        MONTANT LIBRE » décrivait le MÉCANISME ; « Produit non
                        trouvé » décrit la SITUATION de la marchande — c'est la
                        même règle que partout ici : on nomme son geste, pas le
                        nôtre. */}
                    <span style={{ fontSize:11, fontWeight:700, color:'var(--encre-3)' }}>PRODUIT NON TROUVÉ</span>
                    <div style={{ flex:1, height:1, background:'var(--trait)' }} />
                  </div>
                </>
              )}

              {/* ── 2. Référence choisie : elle pose SON prix ─────────────── */}
              {refChoisie && (
                <div style={{ border:'1.5px solid var(--caisse-vert)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-3)', marginBottom:'var(--caisse-esp-4)', background:'var(--caisse-succes)' }}>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:10 }}>
                    <div>
                      <div style={{ fontSize:15, fontWeight:800, color:'var(--encre)' }}>{refChoisie.nom}</div>
                      <div style={{ fontSize:11, color:'var(--encre-3)', marginTop:2 }}>{refChoisie.categorie || 'Catalogue JULABA'}</div>
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', gap:2 }}>
                      <button type="button" onClick={() => { setRefChoisie(null); setLibreDesc(''); setAdoptionMessage(null); }}
                        style={{ background:'none', border:'none', color:'var(--caisse-vert)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit', padding:'var(--caisse-esp-2)', minHeight:'var(--caisse-cible-tactile)' }}>
                        Changer
                      </button>
                      {/* C-A1 (audit catalogue 19/10) — LA RÉFÉRENCE EST UNE
                          SUGGESTION, PAS UNE DÉCISION. Le code la choisissait
                          « pour elle » et la carte n'offrait que « Changer » —
                          qui rouvre le MÊME catalogue. Un produit homonyme du
                          sien, ou simplement l'envie de garder SON nom, est un
                          droit : ce geste rend la main en gardant le nom
                          pré-rempli, la feuille passe en création réelle. */}
                      <button type="button" onClick={() => { const nom = libreDesc; setRefChoisie(null); setLibreDesc(nom); setAdoptionMessage(null); }}
                        style={{ background:'none', border:'none', color:'var(--encre-3)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit', padding:'var(--caisse-esp-2)', minHeight:'var(--caisse-cible-tactile)' }}>
                        Non — je crée mon produit
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <label style={{ fontSize:12, fontWeight:700, color:'var(--encre-3)' }}>
                {refChoisie ? 'Ton prix de vente' : 'Montant'}
              </label>

              {/* VOX-03 — ELLE PEUT DIRE SON PRIX, ICI AUSSI.
                  Mesuré sur l'APK `ca2e817`, journal du 02/10 21:38 : Tantie
                  demande « Piment. Quel est ton prix ? », puis TRENTE-HUIT
                  SECONDES passent SANS un seul `ECOUTE_DEBUT`. Les 10 000 F sont
                  entrés au clavier. La question était posée à la voix, la
                  réponse exigée au doigt — sur l'écran de l'ARGENT, devant
                  précisément la personne pour qui cette application existe.

                  `BoutonDirePrix` (VOX-03) existait déjà, testé, et vivait dans
                  `SaisieGuidee` et `AjoutProduitGuide`. Il manquait ICI, sur le
                  chemin qui s'ouvre quand une vente DICTÉE n'a pas de prix —
                  c'est-à-dire le chemin de la marchande qui parle.

                  PAS DE `ouvrirToutSeul` sur cet écran-ci, et c'est délibéré :
                  la question est déjà dite par `ouvrirPrixManquant`
                  (`TATA_QUEL_PRIX`). Ouvrir le micro tout seul 250 ms plus tard
                  le ferait écouter Tantie en train de parler, et transcrire sa
                  propre question. Elle appuie, elle dit son prix.

                  Le clavier reste dessous, inchangé, pour qui préfère taper. */}
              {guidageVocal() && (
                <div style={{ marginTop: 6 }}>
                  <BoutonDirePrix
                    ouvrirToutSeul
                    question={texteMessage('TATA_QUEL_PRIX', { produit: libreDesc || venteDictee?.nom || '' })}
                    dire={dire}
                    onMontant={(m) => {
                      // AMB-01 — ON NE DEVINE PAS ENTRE « CHACUN » ET « EN TOUT ».
                      //
                      // Mesuré le 03/10/2026 : « cinq piments » puis « cinq cents
                      // francs » écrivait 2 500 F — 500 pris pour un prix UNITAIRE,
                      // sans rien demander. C'était juste ce jour-là ; « donne-moi
                      // cinq piments, c'est mille francs » aurait écrit 5 000 F.
                      //
                      // L'application sait déjà ne pas deviner : `TATA_AMBIGUITE`
                      // est marqué `critiqueArgent: true` et `prixVocal` le lève
                      // dès que la quantité dépasse un. Ce chemin-ci ne le
                      // consultait pas — parce que la voix a été branchée sur un
                      // formulaire tactile, où le champ est un prix unitaire par
                      // construction. On rebranche la question.
                      const qteDite = venteDictee?.quantite ?? libreQte;
                      if (m > 0 && qteDite > 1) {
                        // UNE SEULE FOIS, ET C'EST LE CŒUR DU CORRECTIF.
                        //
                        // Terrain, 03/10/2026 : la question partait EN BOUCLE et
                        // la réponse n'était jamais retenue. `BoutonDirePrix`
                        // appelle `onMontant` à CHAQUE transcription partielle
                        // — « en direct, elle voit monter ». Chaque relevé de
                        // Sherpa reposait donc la question et écrasait le choix
                        // qu'elle venait de faire.
                        //
                        // Le ref tranche AVANT tout `setState` : deux relevés
                        // séparés de 30 ms verraient tous deux l'état encore à
                        // `null` et poseraient la question deux fois.
                        if (arbitrageDemandeRef.current) return;
                        arbitrageDemandeRef.current = true;
                        setPrixDitAArbitrer({ montant: m, quantite: qteDite });
                        direMessage('TATA_AMBIGUITE', { montant: m, quantite: String(qteDite) });
                        return;
                      }
                      // Et tant que l'arbitrage est ouvert, aucun relevé suivant
                      // ne vient remplir le champ dans son dos.
                      if (arbitrageDemandeRef.current) return;
                      setLibreMontant(String(m));
                    }}
                  />
                </div>
              )}

              {/* AMB-02 — pendant l'arbitrage parlé, aucun champ, donc aucun
                  pavé numérique : il ne reste que les deux réponses à toucher.
                  Sans guidage vocal, cette ligne est toujours vraie et la
                  feuille est celle d'avant, au caractère près. */}
              {!arbitrageSansClavier && (
              <div style={{ display:'flex', alignItems:'center', gap:8, border:'1.5px solid var(--trait)', borderRadius:14, padding:'12px 14px', marginTop:6, marginBottom:14 }}>
                <input
                  value={libreMontant}
                  onChange={e => setLibreMontant(e.target.value.replace(/[^\d]/g, ''))}
                  inputMode="numeric" placeholder="0"
                  // QTE-03 — PAS DE CLAVIER QUAND ON LUI PARLE.
                  //
                  // Capture de Patrick, APK `ea7b8e2`, 03/10/2026 : l'écran
                  // demande le prix à la voix, et Android ouvre AUSSITÔT son
                  // pavé numérique, qui couvre la moitié de l'écran — le
                  // bouton « Dire le prix » compris. `autoFocus` le réclamait.
                  //
                  // Pour une marchande qui ne lit pas, c'est l'inverse exact de
                  // ce que la page lui dit de faire. Le clavier reste là pour
                  // qui veut taper : il ne s'impose simplement plus.
                  autoFocus={!guidageVocal()}
                  style={{ flex:1, border:'none', outline:'none', fontSize:26, fontWeight:800, color:'var(--encre)', background:'transparent', fontVariantNumeric:'tabular-nums' }}
                />
                <span style={{ fontSize:16, fontWeight:700, color:'var(--encre-3)' }}>F</span>
              </div>
              )}

              {/* AMB-01 — DEUX RÉPONSES, ET CHACUNE DIT CE QU'ELLE VA ÉCRIRE.
                  Pas « unitaire / total » : ces mots-là ne sont pas ceux du
                  marché. Et chaque bouton porte le TOTAL qui entrera au panier,
                  pour qu'aucun des deux ne réserve de surprise. */}
              {prixDitAArbitrer && (
                <div style={{ display:'grid', gap:8, marginBottom:14 }}>
                  {(() => {
                    const { montant, quantite } = prixDitAArbitrer;
                    const chacun = resoudrePrix(quantite, montant, 'unitaire', null);
                    const enTout = resoudrePrix(quantite, montant, 'total', null);
                    const poser = (r: { prixUnitaire: number | null }) => {
                      setLibreMontant(String(r.prixUnitaire ?? montant));
                      setPrixDitAArbitrer(null);
                      arbitrageDemandeRef.current = false;
                    };
                    return (
                      <>
                        <button type="button" onClick={() => poser(chacun)}
                          style={{ padding:'var(--caisse-esp-3)', minHeight:56, borderRadius:'var(--caisse-rayon-4)', border:'2px solid var(--caisse-vert)', background:'white', color:'var(--encre)', font:'var(--caisse-font-bouton)', cursor:'pointer', fontFamily:'inherit' }}>
                          {formatF(montant)} F chacun — total {formatF((chacun.prixUnitaire ?? 0) * quantite)} F
                        </button>
                        <button type="button" onClick={() => poser(enTout)}
                          style={{ padding:'var(--caisse-esp-3)', minHeight:56, borderRadius:'var(--caisse-rayon-4)', border:'2px solid var(--caisse-vert)', background:'white', color:'var(--encre)', font:'var(--caisse-font-bouton)', cursor:'pointer', fontFamily:'inherit' }}>
                          {formatF(montant)} F en tout — {formatF(enTout.prixUnitaire ?? 0)} F chacun
                        </button>
                      </>
                    );
                  })()}
                </div>
              )}

              {/* Unité LOCALE : c'est elle qui sait si elle vend au tas ou au kilo.
                  AMB-02 : muette pendant l'arbitrage parlé — un sélecteur est
                  encore une chose à remplir. */}
              {refChoisie && !arbitrageSansClavier && (
                <>
                  <label style={{ fontSize:12, fontWeight:700, color:'var(--encre-3)' }}>Tu vends par…</label>
                  <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:6, marginBottom:14 }}>
                    {['unité', 'tas', 'kg', 'sac', 'bassine', 'régime'].map(u => (
                      <button type="button" key={u} onClick={() => setRefUnite(u)}
                        style={{ border:`1.5px solid ${refUnite === u ? 'var(--caisse-vert)' : 'var(--commerce-line)'}`, background: refUnite === u ? 'var(--caisse-succes)' : 'white', color: refUnite === u ? 'var(--caisse-vert-fonce)' : 'var(--caisse-gris-texte)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', minHeight:'var(--caisse-cible-tactile)', minWidth:'var(--caisse-cible-tactile)', font:'var(--caisse-font-texte)', fontWeight:600, cursor:'pointer', fontFamily:'inherit' }}>
                        {u}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {!refChoisie && !arbitrageSansClavier && (
                <>
                  <label style={{ fontSize:12, fontWeight:700, color:'var(--encre-3)' }}>Quoi ? (facultatif)</label>
                  <input
                    value={libreDesc}
                    onChange={e => setLibreDesc(e.target.value)}
                    placeholder="ex. bananes"
                    style={{ width:'100%', boxSizing:'border-box', border:'1.5px solid var(--trait)', borderRadius:14, padding:'12px 14px', marginTop:6, marginBottom:12, fontSize:15, color:'var(--encre)', outline:'none', fontFamily:'inherit' }}
                  />
                  {/* L'UNITÉ SE CHOISIT, ELLE N'EST PLUS INVENTÉE (lot E) : les
                      six unités du dépôt, cibles de 44 px, et l'unité choisie se
                      dit (« au tas », « au kilo ») — la voix fait partie du
                      parcours, pas de l'écran. */}
                  <div style={{ marginBottom:18 }}>
                    <ChoixUnite valeur={libreUnite} onChoisir={setLibreUnite} dire={dire} />
                  </div>
                  {/* COMBIEN — les mêmes gestes que dans le panier (moins, plus),
                      cibles de 44 px. Sans ce champ, la marchande qui vend deux
                      tas posait 2 000 F : la vente était juste sur l'argent et
                      fausse sur la quantité. */}
                  <label style={{ fontSize:12, fontWeight:700, color:'var(--encre-3)' }}>Combien ?</label>
                  <div style={{ display:'flex', alignItems:'center', gap:12, marginTop:6, marginBottom:18 }}>
                    <motion.button type="button" whileTap={{ scale:0.86 }} onClick={() => setLibreQte(q => Math.max(1, q - 1))}
                      aria-label="Un de moins"
                      style={{ width:48, height:48, borderRadius:14, border:'1.5px solid var(--trait)', background:'white', fontSize:22, fontWeight:900, color:'var(--encre)', cursor:'pointer', fontFamily:'inherit' }}>−</motion.button>
                    <div aria-live="polite" style={{ minWidth:56, textAlign:'center', fontSize:22, fontWeight:900, color:'var(--encre)' }}>{libreQte}</div>
                    <motion.button type="button" whileTap={{ scale:0.86 }} onClick={() => setLibreQte(q => q + 1)}
                      aria-label="Un de plus"
                      style={{ width:48, height:48, borderRadius:14, border:'1.5px solid var(--trait)', background:'white', fontSize:22, fontWeight:900, color:'var(--encre)', cursor:'pointer', fontFamily:'inherit' }}>+</motion.button>
                    {Number(libreMontant) > 0 && (
                      <div style={{ marginLeft:'auto', fontSize:13, fontWeight:800, color:'var(--encre-3)' }}>
                        Total : {formatF(Number(libreMontant) * Math.max(1, libreQte))} F
                      </div>
                    )}
                  </div>
                </>
              )}

              {adoptionMessage && (
                <div role="alert" style={{ background:'white', border:'1.5px solid var(--caisse-alerte)', borderRadius:'var(--caisse-rayon-3)', padding:'var(--caisse-esp-2) var(--caisse-esp-3)', marginBottom:'var(--caisse-esp-3)', font:'var(--caisse-font-texte)', color:'var(--caisse-alerte)' }}>
                  {adoptionMessage}
                </div>
              )}

              {!arbitrageSansClavier && (
              <button
                type="button"
                onClick={validerFeuilleAutreArticle}
                disabled={!libreMontant || Number(libreMontant) <= 0 || adoptionEnCours || creationLibreEnCours}
                style={{ width:'100%', padding:'var(--caisse-esp-4)', minHeight:56, borderRadius:'var(--caisse-rayon-4)', border:'none', color:'white', font:'var(--caisse-font-bouton)', cursor:'pointer', fontFamily:'inherit', background: (!libreMontant || Number(libreMontant) <= 0 || adoptionEnCours || creationLibreEnCours) ? 'var(--caisse-gris-texte)' : 'var(--caisse-vert)' }}
              >
                {/* C-01/C-A2 (audit catalogue 19/10) — LE LIBELLÉ DIT CE QUI
                    VA ARRIVER. Avec un nom saisi, ce n'est plus un montant
                    jeté dans un panier : c'est SON produit qui naît, ici et
                    maintenant — le même contrat que la dictée lui offre. */}
                {adoptionEnCours || creationLibreEnCours
                  ? 'Ajout…'
                  : refChoisie
                    ? 'Ajouter à mon catalogue'
                    : libreDesc.trim().length > 0
                      ? 'Ajouter à ma boutique'
                      : 'Ajouter'}
              </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Écran de fin de vente (Phase 3, lot 4) — confirmée OU gardée (OFF-01) */}
      <AnimatePresence>
        {showSuccess && lastSale && (
          <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            style={{ position:'fixed', inset:0, zIndex:120, background:'var(--caisse-sable)', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'var(--caisse-esp-5)', textAlign:'center' }}>
            <div style={{ width:88, height:88, borderRadius:'50%', background: lastSale.statut === 'confirmee' ? 'var(--caisse-succes)' : 'var(--caisse-ivoire)', display:'grid', placeItems:'center', marginBottom:'var(--caisse-esp-4)' }}>
              {lastSale.statut === 'confirmee'
                ? <Check size={48} color="var(--caisse-vert)" aria-hidden="true" />
                : <CloudOff size={48} color="var(--caisse-gris-texte)" aria-hidden="true" />}
            </div>
            {/* TOUJOURS PAS de `role="status"` ni d'`aria-live` ici — mais plus
                pour la même raison. OFF-01 est FERMÉE : cet écran ne dit plus
                « réussie » sur une vente qui n'est que gardée, et les deux
                issues sont PARLÉES par Tata (`TATA_VENTE_ENREGISTREE*` /
                `TATA_VENTE_GARDEE_TELEPHONE*`). Annoncer en plus la région à
                un lecteur d'écran ferait DIRE DEUX FOIS la même chose, à deux
                voix qui se recouvrent. En faire une région annoncée reste
                possible et se décide avec Patrick : c'est de la doctrine voix,
                pas de la correction de dette. Ni Manus ni la base ne l'ont. */}
            {/* MAQUETTE — LE REÇU : « Vente enregistrée ! » et le badge qui dit
                OÙ elle vit (serveur ou téléphone, jamais les deux mots pour le
                même état). */}
            {lastSale.statut === 'confirmee' ? (
              <div style={{ font:'var(--caisse-font-h2)', color:'var(--caisse-vert)', marginBottom:'var(--caisse-esp-2)' }}>Vente enregistrée !</div>
            ) : (
              <div style={{ font:'var(--caisse-font-h2)', color:'var(--encre)', marginBottom:'var(--caisse-esp-2)' }}>Vente gardée sur le téléphone</div>
            )}
            <span style={{ display:'inline-block', font:'var(--caisse-font-legende)', fontWeight:700, padding:'var(--caisse-esp-1) var(--caisse-esp-3)', borderRadius:'var(--caisse-rayon-3)', background:'var(--caisse-succes)', color:'var(--caisse-vert-fonce)', marginBottom:'var(--caisse-esp-3)' }}>
              {lastSale.statut === 'confirmee' ? 'Synchronisée avec le serveur' : 'En attente d\'envoi — le réseau reviendra'}
            </span>
            <div style={{ font:'var(--caisse-font-h1)', fontSize:36, color:'var(--encre)', fontVariantNumeric:'tabular-nums' }}>{lastSale.montant.toLocaleString('fr-FR')} F</div>
            <div style={{ font:'var(--caisse-font-texte)', color:'var(--caisse-gris-texte)', marginTop:'var(--caisse-esp-2)' }}>
              {lastSale.moyen}{lastSale.monnaie > 0 ? ` · rendu ${lastSale.monnaie.toLocaleString('fr-FR')} F` : ''}
            </div>
            {lastSale.statut !== 'confirmee' && (
              <div style={{ font:'var(--caisse-font-texte)', color:'var(--encre)', marginTop:'var(--caisse-esp-3)', maxWidth:360 }}>
                En attente d'envoi. Je l'envoie dès que le réseau revient.
              </div>
            )}
            <div style={{ width:'100%', maxWidth:360, marginTop:'var(--caisse-esp-6)', display:'flex', flexDirection:'column', gap:'var(--caisse-esp-3)' }}>
              {/* LE REÇU PART MÊME HORS LIGNE — décision de Patrick, OFF-01.
                  La vente a eu lieu devant la cliente ; elle a droit à sa
                  trace. Mais le reçu porte alors son acheminement réel, pris
                  sur `lastSale.statut` et jamais redéduit de `navigator.onLine`. */}
              <button type="button"
                onClick={() => { void partagerRecu({ montant: lastSale.montant, produits: lastSale.produits, mode_paiement: lastSale.moyen, created_at: new Date().toISOString(), statutSynchronisation: lastSale.statut } as any, marchandNom); }}
                style={{ width:'100%', padding:'var(--caisse-esp-4)', minHeight:56, borderRadius:'var(--caisse-rayon-4)', border:'1.5px solid var(--caisse-vert)', background:'var(--caisse-ivoire)', color:'var(--caisse-vert-fonce)', font:'var(--caisse-font-bouton)', cursor:'pointer', fontFamily:'inherit' }}>
                Envoyer le reçu (WhatsApp)
              </button>
              <button type="button"
                onClick={() => { setShowSuccess(false); setLastSale(null); }}
                style={{ width:'100%', padding:'var(--caisse-esp-4)', minHeight:56, borderRadius:'var(--caisse-rayon-4)', border:'none', background:'var(--caisse-vert)', color:'white', font:'var(--caisse-font-bouton)', cursor:'pointer', fontFamily:'inherit' }}>
                Nouvelle vente
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </SubPageLayout>
  );
}

/**
 * LA CAISSE MONTE LES PROVIDERS DU MOTEUR VOCAL (lot B).
 *
 * `useVoiceCore` lit `useObjectif()` et `useRaccourcis()`. Sans ces deux
 * providers, ils ne LÈVENT PAS d'erreur : ils retombent sur des valeurs
 * nulles. On obtiendrait donc un micro qui a l'air de marcher — exactement le
 * défaut que VOIX-01 décrit. Ils sont montés ici, au plus près du seul écran
 * qui en a besoin, comme le faisaient l'accueil et Mon stock avant que la
 * vente ne converge sur la caisse.
 */
export function POSCaisse() {
  const { getTodayStats } = useApp();
  const stats = getTodayStats();
  return (
    <RaccourcisProvider>
      <ObjectifProvider ventes={stats?.ventes || 0}>
        <POSCaisseInner />
      </ObjectifProvider>
    </RaccourcisProvider>
  );
}
