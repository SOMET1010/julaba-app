import { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { SubPageLayout } from '../layout/SubPageLayout';
import { fetchInstitutionSalesByActor } from '../../services/api/institution-api';

type Bucket = 'jour' | 'mois' | 'annee';
const COLOR = '#2072AF';

export function InstitutionVentesActeurs() {
  const [bucket, setBucket] = useState<Bucket>('jour');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const result = await fetchInstitutionSalesByActor(bucket);
      setRows(result.data || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Historique des ventes indisponible');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [bucket]);

  return (
    <SubPageLayout role="institution" title="Ventes par acteur" subtitle="Historique journalier, mensuel et annuel du périmètre DGE">
      <div className="space-y-5 pb-24">
        <div className="flex flex-wrap items-center gap-2">
          {([['jour', 'Journalier'], ['mois', 'Mensuel'], ['annee', 'Annuel']] as Array<[Bucket, string]>).map(([key, label]) => <button key={key} type="button" onClick={() => setBucket(key)} className={`rounded-full px-4 py-2 text-sm font-bold ${bucket === key ? 'text-white' : 'border border-gray-200 bg-white text-gray-600'}`} style={bucket === key ? { backgroundColor: COLOR } : undefined}>{label}</button>)}
          <button type="button" onClick={() => void load()} className="ml-auto rounded-full border border-gray-200 bg-white p-2 text-gray-600" aria-label="Actualiser"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
        <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
          {loading ? <div className="flex justify-center p-12"><Loader2 className="h-7 w-7 animate-spin" style={{ color: COLOR }} /></div> : rows.length === 0 ? <p className="p-12 text-center text-sm text-gray-500">Aucune vente enregistrée pour ce périmètre.</p> : <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500"><tr><th className="px-4 py-3">Période</th><th className="px-4 py-3">Acteur</th><th className="px-4 py-3">Type</th><th className="px-4 py-3 text-right">Ventes</th><th className="px-4 py-3 text-right">Volume FCFA</th></tr></thead><tbody className="divide-y divide-gray-100">{rows.map(row => <tr key={`${row.acteur_id}-${row.periode}`}><td className="px-4 py-3 font-semibold text-gray-700">{row.periode ? new Date(row.periode).toLocaleDateString('fr-FR') : '-'}</td><td className="px-4 py-3 font-bold text-gray-900">{row.acteur_nom || '-'}</td><td className="px-4 py-3 text-gray-600">{row.acteur_type || '-'}</td><td className="px-4 py-3 text-right font-semibold">{Number(row.ventes || 0).toLocaleString('fr-FR')}</td><td className="px-4 py-3 text-right font-semibold">{Number(row.volume_total || 0).toLocaleString('fr-FR')}</td></tr>)}</tbody></table></div>}
        </div>
      </div>
    </SubPageLayout>
  );
}
