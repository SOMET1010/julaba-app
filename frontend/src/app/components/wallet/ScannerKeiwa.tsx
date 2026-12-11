/**
 * KEIWA — LE SCANNER QUI SCANNE VRAIMENT (retour terrain, 12/12/2026).
 *
 * CE QUE LA MARCHANDE A VU. « Le scanner est une simulation, il marche pas » :
 * l'écran montrait un cadre animé et une ligne qui balaie — un décor. Aucune
 * caméra, aucun décodage : toucher « Ma galerie » ou « Aide » ne rendait qu'un
 * toast. Un bouton qui promet un geste et ne le fait pas est pire qu'un bouton
 * absent.
 *
 * CE QUI EST BRANCHÉ ICI.
 *   · la CAMÉRA arrière (`getUserMedia`, `facingMode: 'environment'`) dans le
 *     cadre existant de la maquette ;
 *   · le DÉCODAGE par `jsqr` — la bibliothèque de décodage QR purement locale
 *     (aucun réseau, aucun envoi de l'image) — sur un canvas hors écran, en
 *     boucle `requestAnimationFrame` ;
 *   · la LAMPE réelle par la contrainte `torch` de la piste vidéo ;
 *   · la GALERIE réelle : une image choisie est décodée par le même jsqr ;
 *   · les refus EXPLICITES : permission refusée, caméra absente — jamais un
 *     écran figé qui a l'air de chercher.
 *
 * Le mode `demo` (aperçu visuel, captures) garde le décor : le banc n'a pas de
 * périphérique, et l'overlay simulé n'ouvre aucune caméra.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Flashlight, HelpCircle, Image as ImageGalerie } from 'lucide-react';
import jsQR from 'jsqr';

interface Props {
  /** Simulation pour l'aperçu : cadre animé, aucune caméra. */
  demo?: boolean;
  /** Un QR a été décodé : sa valeur brute, une seule fois. */
  onQRReconnu: (valeur: string) => void;
  /** Dire une information à la marchande (toast de l'écran parent). */
  direToast: (texte: string, type?: 'ok' | 'info') => void;
}

export function ScannerKeiwa({ demo = false, onQRReconnu, direToast }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fichierRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const boucleRef = useRef<number | null>(null);
  const lampeRef = useRef(false);
  const [lampe, setLampe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const couper = useCallback(() => {
    if (boucleRef.current !== null) { cancelAnimationFrame(boucleRef.current); boucleRef.current = null; }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setEnCours(false);
  }, []);

  // LA CAMÉRA ET LA BOUCLE DE DÉCODAGE — démarrées au montage, coupées au
  // démontage (jamais de caméra qui survit à l'écran).
  useEffect(() => {
    if (demo) return;
    let annule = false;
    const demarrer = async () => {
      try {
        const flux = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (annule) { flux.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = flux;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = flux;
        await video.play();
        setEnCours(true);
        setErreur('');

        // La boucle : une image → un canvas hors écran → jsQR. Un QR trouvé
        // UNE fois coupe tout et rend la main à l'écran parent.
        const canvas = canvasRef.current ?? document.createElement('canvas');
        canvasRef.current = canvas;
        const contexte = canvas.getContext('2d', { willReadFrequently: true });
        const balayer = () => {
          boucleRef.current = requestAnimationFrame(balayer);
          if (!contexte || video.readyState !== video.HAVE_ENOUGH_DATA) return;
          const largeur = video.videoWidth;
          const hauteur = video.videoHeight;
          if (!largeur || !hauteur) return;
          // Le canvas est borné : la boucle reste légère même sur un flux 1280×720.
          const echelle = Math.min(1, 480 / Math.max(largeur, hauteur));
          const w = Math.round(largeur * echelle);
          const h = Math.round(hauteur * echelle);
          if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
          contexte.drawImage(video, 0, 0, w, h);
          const image = contexte.getImageData(0, 0, w, h);
          const code = jsQR(image.data, w, h, { inversionAttempts: 'dontInvert' });
          if (code?.data) {
            couper();
            onQRReconnu(code.data);
          }
        };
        boucleRef.current = requestAnimationFrame(balayer);
      } catch (e: unknown) {
        const nom = String((e as { name?: string })?.name ?? '');
        if (nom === 'NotAllowedError' || nom === 'SecurityError') {
          setErreur("La caméra est refusée. Autorise-la dans les réglages, ou choisis une image dans ta galerie.");
        } else if (nom === 'NotFoundError' || nom === 'OverconstrainedError') {
          setErreur("Pas de caméra sur ce téléphone. Choisis une image dans ta galerie.");
        } else {
          setErreur("La caméra n'a pas pu démarrer. Choisis une image dans ta galerie.");
        }
        setEnCours(false);
      }
    };
    void demarrer();
    return couper;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule tentative par montage
  }, []);

  // LA LAMPE RÉELLE — contrainte `torch` de la piste vidéo, quand le matériel
  // l'offre ; sinon on le DIT au lieu de laisser un bouton mort.
  const basculerLampe = async () => {
    const piste = streamRef.current?.getVideoTracks()[0];
    if (!piste) {
      direToast('La lampe demande la caméra.', 'info');
      return;
    }
    try {
      const prochain = !lampeRef.current;
      await piste.applyConstraints({ advanced: [{ torch: prochain } as MediaTrackConstraintSet] });
      lampeRef.current = prochain;
      setLampe(prochain);
      direToast(prochain ? 'Lampe allumée.' : 'Lampe éteinte.', 'info');
    } catch {
      direToast("Ce téléphone n'a pas de lampe pilotable.", 'info');
    }
  };

  // LA GALERIE RÉELLE — la même bibliothèque jsqr, sur une image choisie.
  const depuisGalerie = (fichier: File) => {
    const lecteur = new FileReader();
    lecteur.onload = () => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const echelle = Math.min(1, 900 / Math.max(image.width, image.height));
        canvas.width = Math.round(image.width * echelle);
        canvas.height = Math.round(image.height * echelle);
        const contexte = canvas.getContext('2d', { willReadFrequently: true });
        if (!contexte) return;
        contexte.drawImage(image, 0, 0, canvas.width, canvas.height);
        const donnees = contexte.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(donnees.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
        if (code?.data) onQRReconnu(code.data);
        else direToast("Je ne trouve pas de QR sur cette image. Essaie une photo plus nette.", 'info');
      };
      image.onerror = () => direToast("Cette image n'a pas pu être lue.", 'info');
      image.src = String(lecteur.result);
    };
    lecteur.readAsDataURL(fichier);
  };

  return (
    <div>
      <div className={`kw2-scanner${lampe ? ' kw2-scanner--lampe' : ''}${demo ? '' : ' kw2-scanner--vivant'}`}>
        {!demo && (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="kw2-scanner-video"
            aria-hidden="true"
          />
        )}
        <div className="kw2-scanner-cadre" />
        <i className="kw2-scanner-ligne" aria-hidden="true" />
        {demo ? (
          <span>Place le QR dans le cadre</span>
        ) : erreur ? (
          <span className="kw2-scanner-erreur">{erreur}</span>
        ) : enCours ? (
          <span>Place le QR dans le cadre</span>
        ) : (
          <span>Je démarre la caméra…</span>
        )}
        {/* Le canvas de décodage ne s'affiche jamais — il travaille hors écran. */}
        <canvas ref={canvasRef} className="kw2-scanner-canvas-cache" aria-hidden="true" />
      </div>
      <div className="kw2-actions kw2-actions--trois">
        <button type="button" className="kw2-action" onClick={() => fichierRef.current?.click()}>
          <ImageGalerie /><span>Ma galerie</span>
        </button>
        <button
          type="button"
          className={`kw2-action${lampe ? ' kw2-action--actif' : ''}`}
          onClick={() => { void basculerLampe(); }}
        >
          <Flashlight /><span>Lampe</span>
        </button>
        <button type="button" className="kw2-action" onClick={() => direToast('Scanne le QR : tu vérifieras le nom et le montant avant de payer.', 'info')}>
          <HelpCircle /><span>Aide</span>
        </button>
      </div>
      <div className="kw2-note">Tu vérifieras le nom et le montant avant tout paiement.</div>
      <input
        ref={fichierRef}
        type="file"
        accept="image/*"
        className="kw2-scanner-fichier-cache"
        aria-label="Choisir une image contenant un QR"
        onChange={(e) => {
          const fichier = e.target.files?.[0];
          if (fichier) depuisGalerie(fichier);
          e.target.value = '';
        }}
      />
    </div>
  );
}
