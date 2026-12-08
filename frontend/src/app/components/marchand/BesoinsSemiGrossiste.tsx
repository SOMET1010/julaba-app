import { useEffect, useState } from 'react';
import { Check, ClipboardList, Plus, RefreshCw } from 'lucide-react';
import { SubPageLayout } from '../layout/SubPageLayout';
import { API_URL } from '../../utils/api';
import { apiRequest } from '../../services/api/api-client';
import { toast } from 'sonner';

type Besoin = {
  id: string;
  produit: string;
  categorie?: string;
  quantite: number;
  unite: string;
  priorite?: string;
  statut?: string;
  created_at?: string;
};

export function BesoinsSemiGrossiste() {
  const [besoins, setBesoins] = useState<Besoin[]>([]);
  const [produit, setProduit] = useState('');
  const [quantite, setQuantite] = useState('');
  const [unite, setUnite] = useState('kg');
  const [priorite, setPriorite] = useState<'normale' | 'urgente'>('normale');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const charger = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ besoins?: Besoin[] }>(API_URL, '/cooperatives/besoins/semi-grossiste', { method: 'GET' });
      setBesoins(data.besoins || []);
    } catch (error: any) {
      toast.error(error?.message || 'Impossible de charger tes demandes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void charger(); }, []);

  const ajouter = async () => {
    const q = Number(quantite);
    if (!produit.trim() || !(q > 0)) {
      toast.error('Produit et quantité sont obligatoires');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(API_URL, '/cooperatives/besoins/semi-grossiste', {
        method: 'POST',
        body: JSON.stringify({ produit: produit.trim(), quantite: q, unite, priorite }),
      });
      setProduit('');
      setQuantite('');
      toast.success('Demande envoyée aux grossistes');
      await charger();
    } catch (error: any) {
      toast.error(error?.message || 'Envoi impossible');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SubPageLayout role="marchand" title="Besoin d’approvisionnement" subtitle="Exprime tes besoins aux grossistes">
      <div className="mx-auto max-w-3xl space-y-4 pb-32">
        <div className="rounded-3xl p-5 text-white" style={{ background: 'var(--commerce-ink)' }}>
          <div className="mb-2 flex items-center gap-3"><ClipboardList className="h-6 w-6" /><h2 className="text-lg font-black">Approvisionnement B2B</h2></div>
          <p className="text-sm opacity-90">Ta demande est visible par les grossistes qui la consolident avant leurs achats auprès des coopératives et producteurs.</p>
        </div>

        <div className="rounded-3xl border-2 border-gray-100 bg-white p-5">
          <h2 className="mb-3 font-black text-gray-900">Exprimer un besoin</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px_110px_auto]">
            <input value={produit} onChange={event => setProduit(event.target.value)} placeholder="Produit" className="h-11 rounded-xl border-2 border-gray-200 px-3" />
            <input value={quantite} onChange={event => setQuantite(event.target.value)} type="number" min="1" placeholder="Quantité" className="h-11 rounded-xl border-2 border-gray-200 px-3" />
            <select value={unite} onChange={event => setUnite(event.target.value)} className="h-11 rounded-xl border-2 border-gray-200 px-3"><option>kg</option><option>sac</option><option>caisse</option><option>unité</option></select>
            <button type="button" onClick={() => void ajouter()} disabled={saving} className="flex h-11 items-center justify-center gap-2 rounded-xl px-4 font-bold text-white disabled:opacity-60" style={{ background: 'var(--commerce-action)' }}><Plus className="h-4 w-4" />Envoyer</button>
          </div>
          <div className="mt-3 flex gap-2">
            {(['normale', 'urgente'] as const).map(item => <button key={item} type="button" onClick={() => setPriorite(item)} className="rounded-full border px-3 py-1 text-xs font-bold" style={priorite === item ? { backgroundColor: 'var(--commerce-action)', borderColor: 'var(--commerce-action)', color: 'white' } : undefined}>{item === 'urgente' ? 'Urgente' : 'Normale'}</button>)}
          </div>
        </div>

        <div className="flex items-center justify-between"><h2 className="font-black text-gray-900">Mes demandes</h2><button type="button" onClick={() => void charger()} className="rounded-xl border border-gray-200 p-2 text-gray-600" aria-label="Actualiser"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button></div>
        {loading ? <div className="flex justify-center py-10"><RefreshCw className="animate-spin" /></div> : besoins.length === 0 ? <div className="rounded-3xl border-2 border-dashed border-gray-200 p-8 text-center text-gray-500">Aucune demande exprimée.</div> : <div className="space-y-3">{besoins.map(besoin => <div key={besoin.id} className="flex items-center gap-3 rounded-3xl border-2 border-gray-100 bg-white p-4"><div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50"><ClipboardList className="h-5 w-5" style={{ color: 'var(--commerce-action)' }} /></div><div className="flex-1"><p className="font-black text-gray-900">{besoin.produit}</p><p className="text-xs text-gray-500">{besoin.statut || 'en_attente'} · priorité {besoin.priorite || 'normale'}</p></div><strong className="text-lg" style={{ color: 'var(--commerce-action)' }}>{Number(besoin.quantite).toLocaleString('fr-FR')} {besoin.unite}</strong>{besoin.statut === 'consolide' && <Check className="h-5 w-5 text-emerald-600" />}</div>)}</div>}
      </div>
    </SubPageLayout>
  );
}
