import React, { useEffect, useState } from 'react';
import { Check, Layers, Plus, RefreshCw } from 'lucide-react';
import { SubPageLayout } from '../layout/SubPageLayout';
import { API_URL } from '../../utils/api';
import { apiRequest } from '../../services/api/api-client';
import { useApp } from '../../contexts/AppContext';
import { toast } from 'sonner';

type Besoin = { id: string; produit: string; quantite: number; unite: string; source: string; statut: string; priorite?: string };
type Groupe = { produit: string; unite: string; quantite_totale: number; nombre_demandes: number; priorite_max: string };

export function BesoinsGrossiste() {
  const { user } = useApp();
  const [groupes, setGroupes] = useState<Groupe[]>([]);
  const [besoins, setBesoins] = useState<Besoin[]>([]);
  const [produit, setProduit] = useState('');
  const [quantite, setQuantite] = useState('');
  const [unite, setUnite] = useState('kg');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [consolidating, setConsolidating] = useState(false);

  const charger = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ agregation?: Groupe[]; besoins?: Besoin[] }>(API_URL, '/cooperatives/besoins/grossiste', { method: 'GET' });
      setGroupes(data.agregation || []);
      setBesoins(data.besoins || []);
    } catch (error: any) { toast.error(error?.message || 'Impossible de charger les besoins'); }
    finally { setLoading(false); }
  };

  useEffect(() => { charger(); }, [user?.id]);

  const ajouter = async () => {
    const q = Number(quantite);
    if (!produit.trim() || !(q > 0)) { toast.error('Produit et quantité sont obligatoires'); return; }
    setSaving(true);
    try {
      await apiRequest(API_URL, '/cooperatives/besoins/grossiste', { method: 'POST', body: JSON.stringify({ produit: produit.trim(), quantite: q, unite }) });
      setProduit(''); setQuantite(''); toast.success('Besoin personnel ajouté'); await charger();
    } catch (error: any) { toast.error(error?.message || 'Ajout impossible'); }
    finally { setSaving(false); }
  };

  const consolider = async () => {
    setConsolidating(true);
    try { await apiRequest(API_URL, '/cooperatives/besoins/grossiste/consolider', { method: 'POST' }); toast.success('Besoins consolidés et prêts à approvisionner'); await charger(); }
    catch (error: any) { toast.error(error?.message || 'Consolidation impossible'); }
    finally { setConsolidating(false); }
  };

  return (
    <SubPageLayout role="marchand" title="Besoins d'approvisionnement" subtitle="Semi-grossistes et besoins de ta boutique">
      <div className="max-w-3xl mx-auto pb-32 space-y-4">
        <div className="rounded-3xl p-5 text-white" style={{ background: 'var(--commerce-ink)' }}>
          <div className="flex items-center gap-3 mb-2"><Layers className="w-6 h-6" /><h2 className="text-lg font-black">Consolidation grossiste</h2></div>
          <p className="text-sm opacity-85">Regroupe les demandes des semi-grossistes avec tes propres besoins avant de consulter le marché fournisseur.</p>
          <button type="button" onClick={consolider} disabled={consolidating || loading} className="mt-4 min-h-11 px-4 rounded-2xl bg-white text-[var(--commerce-ink)] font-bold disabled:opacity-60">{consolidating ? 'Consolidation…' : 'Consolider les besoins'}</button>
        </div>

        <div className="bg-white rounded-3xl border-2 border-gray-100 p-5">
          <h2 className="font-black text-gray-900 mb-3">Mon besoin personnel</h2>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px_110px_auto] gap-2">
            <input value={produit} onChange={e => setProduit(e.target.value)} placeholder="Produit" className="h-11 rounded-xl border-2 border-gray-200 px-3" />
            <input value={quantite} onChange={e => setQuantite(e.target.value)} type="number" min="1" placeholder="Quantité" className="h-11 rounded-xl border-2 border-gray-200 px-3" />
            <select value={unite} onChange={e => setUnite(e.target.value)} className="h-11 rounded-xl border-2 border-gray-200 px-3"><option>kg</option><option>sac</option><option>caisse</option><option>unité</option></select>
            <button type="button" onClick={ajouter} disabled={saving} className="h-11 px-4 rounded-xl text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60" style={{ background: 'var(--commerce-action)' }}><Plus className="w-4 h-4" />Ajouter</button>
          </div>
        </div>

        {loading ? <div className="py-12 flex justify-center"><RefreshCw className="animate-spin" /></div> : groupes.length === 0 ? <div className="bg-white rounded-3xl border-2 border-dashed border-gray-200 p-8 text-center text-gray-500">Aucun besoin à consolider pour le moment.</div> : <div className="space-y-3">{groupes.map(g => <div key={`${g.produit}-${g.unite}`} className="bg-white rounded-3xl border-2 border-gray-100 p-4 flex items-center gap-3"><div className="w-11 h-11 rounded-2xl bg-orange-50 flex items-center justify-center"><Layers className="w-5 h-5" style={{ color: 'var(--commerce-action)' }} /></div><div className="flex-1"><p className="font-black text-gray-900">{g.produit}</p><p className="text-xs text-gray-500">{g.nombre_demandes} demande(s) · priorité {g.priorite_max}</p></div><strong className="text-lg" style={{ color: 'var(--commerce-action)' }}>{Number(g.quantite_totale).toLocaleString('fr-FR')} {g.unite}</strong></div>)}</div>}

        {besoins.length > 0 && <div className="bg-green-50 rounded-3xl border-2 border-green-100 p-4 text-sm text-green-800 flex items-center gap-2"><Check className="w-5 h-5" /> {besoins.length} demande(s) sont prises en compte. Ouvre maintenant le marché pour lancer l'approvisionnement.</div>}
      </div>
    </SubPageLayout>
  );
}
