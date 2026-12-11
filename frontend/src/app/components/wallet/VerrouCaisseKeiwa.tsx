/**
 * KEIWA — LE VERROU DE CAISSE, DE RETOUR (retour terrain, 12/12/2026).
 *
 * CE QUE LA MARCHANDE DEMANDE. Avant, Keiwa forçait l'ouverture de la caisse
 * avant de vendre ou de dépenser : ce verrou a disparu avec l'écran V2, et
 * une journée non déclarée laissait partir l'argent sans point de départ.
 * « On a plus le verrou, remets-le. »
 *
 * LA RÈGLE, TELLE QU'ELLE EST RENDUE. Dépenser depuis Keiwa (envoyer,
 * retirer, payer au scanner) exige une journée OUVERTE — `currentSession.opened`.
 * Vendre a la même porte, portée par la caisse elle-même. Le verrou n'est pas
 * une punition : c'est la même protection que le matin, la déclaration du fond
 * de caisse, posée devant le premier franc qui sort.
 *
 * POURQUOI UN COMPOSANT À PART, ET PAS DANS KeiwaV2. Le portefeuille vit aussi
 * dans le harnais d'aperçu (`/apercu-keiwa`), qui ne monte AUCUN contexte
 * applicatif : `useApp` y lèverait. Ce composant n'est monté qu'en mode réel,
 * où AppContext existe — le harnais n'atteint jamais ce fichier à l'exécution.
 */
import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useSpeakMessage } from '../../i18n/voice/speakMessage';
import { OuvertureCaisseVoix } from '../marchand/OuvertureCaisseVoix';
import { OpenDayModal } from '../marchand/MarchandModals';

interface Props {
  /** Ce que la marchande voulait faire avant le verrou — rejoué dès que la journée est ouverte. */
  actionApresOuverture: () => void;
  /** « Plus tard » : elle renonce, le verrou se referme sans rien écrire. */
  onAbandon: () => void;
}

export function VerrouCaisseKeiwa({ actionApresOuverture, onAbandon }: Props) {
  const { user, currentSession, openDay, speak } = useApp();
  const speakMessage = useSpeakMessage();
  const [ouverture, setOuverture] = useState(false);
  const [manuel, setManuel] = useState(false);

  const estMarchand = user?.role === 'marchand';
  const journeeOuverte = Boolean(currentSession?.opened);

  // PASSER-SANS-ARRÊT, TOUJOURS PAR EFFET — jamais un setState parent pendant
  // le rendu. Trois cas rendent la main au geste demandé : le rôle n'est pas
  // marchand (pas de caisse à ouvrir depuis Keiwa), la journée est déjà
  // ouverte, ou elle vient de s'ouvrir dans ce verrou (voix ou comptage).
  useEffect(() => {
    if (!estMarchand || journeeOuverte) actionApresOuverture();
  }, [estMarchand, journeeOuverte, actionApresOuverture]);

  // Le verrou ne concerne que le parcours marchand : un producteur n'a pas de
  // « caisse » à ouvrir depuis Keiwa. Pour les autres rôles, on passe.
  if (!estMarchand || journeeOuverte) return null;

  return (
    <div className="kw2 kw2-ecran-verrou" role="alertdialog" aria-modal="true" aria-label="Ouvre d'abord ta caisse">
      <div className="kw2-screen kw2-screen--centre">
        <div className="kw2-grand-icn"><Lock /></div>
        <div className="kw2-titre kw2-titre--centre">Ouvre d'abord ta caisse</div>
        <p className="kw2-sub kw2-sub--centre">
          Avant d'envoyer ou de retirer de l'argent, dis-moi combien il y a dans
          ta caisse aujourd'hui. C'est ce qui protège ton argent du jour.
        </p>
        <div className="kw2-note kw2-note--gauche">
          <b>Pourquoi maintenant ?</b><br />
          Chaque dépense part de ta journée déclarée. Sans point de départ, les
          écarts du soir ne s'expliquent plus.
        </div>
        <div className="kw2-pile kw2-pile--espace">
          <button type="button" className="kw2-bouton" onClick={() => setOuverture(true)}>
            Ouvrir ma caisse
          </button>
          <button type="button" className="kw2-bouton kw2-bouton--secondaire" onClick={onAbandon}>
            Plus tard
          </button>
        </div>
      </div>

      {ouverture && (
        <OuvertureCaisseVoix
          // LE TEXTE BRUT passe par `speak` (AppContext) : le muet et le
          // profil « je lis » y sont déjà bornés — la même voix que partout.
          dire={(t) => speak(t)}
          onFondDeclare={async (montant) => {
            await openDay(montant);
            speakMessage('MARCHAND_007', { montant });
            setOuverture(false);
            actionApresOuverture();
          }}
          onManuel={() => { setOuverture(false); setManuel(true); }}
          onFermer={() => setOuverture(false)}
        />
      )}

      <OpenDayModal isOpen={manuel} onClose={() => setManuel(false)} />
    </div>
  );
}
