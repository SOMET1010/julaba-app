/**
 * KEIWA — comprendre la voix du navigateur dans le portefeuille.
 *
 * Le portefeuille s'écoute comme le marché : « Combien j'ai ? »,
 * « Vingt-cinq mille francs », « Un deux trois quatre, puis valide »…
 * Ce module connaît les écrans du portefeuille, les montants dits en
 * mots (français) et les PIN dictés chiffre à chiffre. La synthèse de
 * Tantie (relecture des confirmations) vit dans useKeiwaVoix : ici,
 * uniquement la compréhension d'une phrase.
 */
import type { FournisseurMobile } from './keiwa-demo';

export type EcranKeiwa =
  | 'accueil'
  | 'recharger'
  | 'retirer'
  | 'envoyer'
  | 'relecture'
  | 'reussi'
  | 'mouvements'
  | 'banque'
  | 'carte'
  | 'qr'
  | 'scanner'
  | 'reception-qr'
  | 'activation';

export const ECRANS_KEIWA: readonly EcranKeiwa[] = [
  'accueil', 'recharger', 'retirer', 'envoyer', 'relecture', 'reussi',
  'mouvements', 'banque', 'carte', 'qr', 'scanner', 'reception-qr', 'activation',
];

/** Un exemple de phrase par écran — affiché dans l'écoute et les captures. */
export const EXEMPLES_VOIX: Record<EcranKeiwa, string> = {
  accueil: "Combien j'ai sur mon Keiwa ?",
  recharger: 'Vingt-cinq mille francs',
  retirer: 'Retirer cinq mille francs',
  envoyer: 'Dix mille francs à Michelle',
  relecture: 'Un deux trois quatre, puis valide',
  reussi: 'Retourner à mon Keiwa',
  mouvements: 'Montre-moi les entrées',
  banque: "Combien j'ai mis de côté ?",
  carte: 'Verrouille ma carte',
  qr: 'Partage mon QR',
  scanner: 'Place le QR dans le cadre',
  'reception-qr': 'Dix mille francs',
  activation: "Commencer l'activation",
};

export type ActionKeiwa =
  | { genre: 'ecran'; ecran: EcranKeiwa }
  | { genre: 'solde' }
  | { genre: 'montant'; montant: number }
  | { genre: 'pin'; pin: string }
  | { genre: 'fournisseur'; fournisseur: FournisseurMobile }
  | { genre: 'filtre'; valeur: 'entrees' | 'sorties' | 'tous' }
  | { genre: 'releve' }
  | { genre: 'verrou'; valeur: boolean }
  | { genre: 'partage' }
  | { genre: 'enregistrer' }
  | { genre: 'galerie' }
  | { genre: 'lampe' }
  | { genre: 'aide' }
  | { genre: 'choix'; valeur: 'montant' | 'libre' }
  | { genre: 'confirmer' }
  | { genre: 'annuler' }
  | { genre: 'aucune' };

/** Minuscules sans accents : « Vingt-cinq » → « vingt-cinq ». */
function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const NOMBRES: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5,
  six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  treize: 13, quatorze: 14, quinze: 15, seize: 16, 'dix-sept': 17,
  'dix-huit': 18, 'dix-neuf': 19, vingt: 20, trente: 30, quarante: 40,
  cinquante: 50, soixante: 60, 'soixante-dix': 70, 'quatre-vingt': 80,
  'quatre-vingts': 80, 'quatre-vingt-dix': 90, cent: 100, cents: 100,
};

/**
 * « vingt-cinq mille francs » → 25000 · « dix mille » → 10000 ·
 * « cinq cents » → 500 · « 25000 » → 25000. `null` si rien de compris.
 */
export function texteEnMontant(texte: string): number | null {
  const mots = normaliser(texte)
    .replace(/francs?|fcfa|f\b/g, ' ')
    .split(/[\s,]+/)
    .filter(Boolean);
  let total = 0;
  let courant = 0;
  let vu = false;
  for (const mot of mots) {
    if (mot === 'et') continue;
    if (mot in NOMBRES) {
      const valeur = NOMBRES[mot];
      if (valeur === 100) courant = Math.max(courant, 1) * 100;
      else courant += valeur;
      vu = true;
      continue;
    }
    if (/^\d+$/.test(mot)) {
      courant += parseInt(mot, 10);
      vu = true;
      continue;
    }
    if (mot === 'mille' || mot === 'milles') {
      total += Math.max(courant, 1) * 1000;
      courant = 0;
      vu = true;
      continue;
    }
    if (mot === 'million' || mot === 'millions') {
      total += Math.max(courant, 1) * 1_000_000;
      courant = 0;
      vu = true;
      continue;
    }
  }
  const resultat = total + courant;
  return vu && resultat > 0 ? resultat : null;
}

/** « un deux trois quatre » → « 1234 » (chiffres isolés uniquement). */
export function texteEnChiffres(texte: string): string {
  const unChiffre: Record<string, string> = {
    zero: '0', un: '1', une: '1', deux: '2', trois: '3', quatre: '4',
    cinq: '5', six: '6', sept: '7', huit: '8', neuf: '9',
  };
  return normaliser(texte)
    .split(/[\s,]+/)
    .filter((m) => m in unChiffre)
    .map((m) => unChiffre[m])
    .join('')
    .slice(0, 4);
}

const VERS_ECRAN: Array<{ motif: RegExp; ecran: EcranKeiwa }> = [
  { motif: /recharg/, ecran: 'recharger' },
  { motif: /retir|retrait/, ecran: 'retirer' },
  { motif: /envoi|envoye|transfert|transferer/, ecran: 'envoyer' },
  { motif: /mouvement|historique|entree|sortie|tout voir/, ecran: 'mouvements' },
  { motif: /epargne|banque|de cote|cote/, ecran: 'banque' },
  { motif: /carte/, ecran: 'carte' },
  { motif: /\bqr\b|code/, ecran: 'qr' },
  { motif: /scann/, ecran: 'scanner' },
  { motif: /activation|activer/, ecran: 'activation' },
  { motif: /accueil|retour|keiwa|moi/, ecran: 'accueil' },
];

/** Une phrase d'utilisatrice → l'action à jouer sur l'écran courant. */
export function interpreterCommande(texte: string, ecran: EcranKeiwa): ActionKeiwa {
  const phrase = normaliser(texte);
  if (!phrase.trim()) return { genre: 'aucune' };
  const montant = texteEnMontant(phrase);
  const chiffres = texteEnChiffres(phrase);

  switch (ecran) {
    case 'accueil': {
      if (/combien|solde|disponible/.test(phrase)) return { genre: 'solde' };
      const ecranVise = VERS_ECRAN.find((v) => v.motif.test(phrase));
      if (ecranVise) return { genre: 'ecran', ecran: ecranVise.ecran };
      return { genre: 'aucune' };
    }

    case 'recharger':
    case 'retirer': {
      if (/annul/.test(phrase)) return { genre: 'annuler' };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      if (/continue|valide|confirme|ok\b|recharge le|retire le/.test(phrase) && !montant) return { genre: 'confirmer' };
      for (const f of ['orange', 'mtn', 'moov', 'wave'] as const) {
        if (phrase.includes(f)) return { genre: 'fournisseur', fournisseur: f };
      }
      if (/mobile money/.test(phrase) && !montant) return { genre: 'confirmer' };
      if (montant) return { genre: 'montant', montant };
      if (/continue|valide|confirme|ok\b/.test(phrase)) return { genre: 'confirmer' };
      return { genre: 'aucune' };
    }

    case 'envoyer': {
      if (/annul/.test(phrase)) return { genre: 'annuler' };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      if (/michelle/.test(phrase)) {
        return montant
          ? { genre: 'montant', montant }
          : { genre: 'confirmer' };
      }
      if (/verifie|continue|envoie|envoyer|valide/.test(phrase) && !montant) return { genre: 'confirmer' };
      if (montant) return { genre: 'montant', montant };
      return { genre: 'aucune' };
    }

    case 'relecture': {
      if (/annul|retour/.test(phrase)) return { genre: 'annuler' };
      if (chiffres.length >= 2 && /valide|ok\b|confirme/.test(phrase)) {
        return { genre: 'pin', pin: chiffres };
      }
      if (chiffres) return { genre: 'pin', pin: chiffres };
      if (/valide|ok\b|confirme|envoie/.test(phrase)) return { genre: 'confirmer' };
      return { genre: 'aucune' };
    }

    case 'reussi': {
      if (/retour|accueil|keiwa|termine/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      return { genre: 'aucune' };
    }

    case 'mouvements': {
      if (/entree/.test(phrase)) return { genre: 'filtre', valeur: 'entrees' };
      if (/sortie/.test(phrase)) return { genre: 'filtre', valeur: 'sorties' };
      if (/tout|tous/.test(phrase)) return { genre: 'filtre', valeur: 'tous' };
      if (/releve|telecharge|recu/.test(phrase)) return { genre: 'releve' };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      return { genre: 'aucune' };
    }

    case 'banque': {
      if (/combien|epargne|cote/.test(phrase)) return { genre: 'solde' };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      if (/met|mets|ajout/.test(phrase) && montant) return { genre: 'montant', montant };
      return { genre: 'aucune' };
    }

    case 'carte': {
      if (/verrouille|bloque/.test(phrase)) return { genre: 'verrou', valeur: true };
      if (/deverrouille|debloque/.test(phrase)) return { genre: 'verrou', valeur: false };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      return { genre: 'aucune' };
    }

    case 'qr': {
      if (/partage/.test(phrase)) return { genre: 'partage' };
      if (/enregistre|telecharge|image/.test(phrase)) return { genre: 'enregistrer' };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      return { genre: 'aucune' };
    }

    case 'scanner': {
      if (/galerie|image|photo/.test(phrase)) return { genre: 'galerie' };
      if (/lampe|lumiere/.test(phrase)) return { genre: 'lampe' };
      if (/aide/.test(phrase)) return { genre: 'aide' };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      return { genre: 'aucune' };
    }

    case 'reception-qr': {
      if (/annul/.test(phrase)) return { genre: 'annuler' };
      if (/libre/.test(phrase)) return { genre: 'choix', valeur: 'libre' };
      if (/sans montant/.test(phrase)) return { genre: 'ecran', ecran: 'qr' };
      if (/partage|demande/.test(phrase) && !montant) return { genre: 'confirmer' };
      if (montant) return { genre: 'montant', montant };
      if (/partage|demande/.test(phrase)) return { genre: 'confirmer' };
      return { genre: 'aucune' };
    }

    case 'activation': {
      if (/plus tard/.test(phrase)) return { genre: 'annuler' };
      if (/commence|active|activation/.test(phrase)) return { genre: 'confirmer' };
      if (/retour|accueil|keiwa/.test(phrase)) return { genre: 'ecran', ecran: 'accueil' };
      return { genre: 'aucune' };
    }
  }
}
