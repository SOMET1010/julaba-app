import { useEffect, useState } from 'react';
import { Check, Loader2, MessageSquareWarning, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '../../contexts/AppContext';
import { SubPageLayout } from '../layout/SubPageLayout';
import {
  fetchInstitutionEnrollments,
  updateInstitutionEnrollment,
  type DgeEnrollmentStatus,
  type InstitutionEnrollment,
} from '../../services/api/institution-api';

const COLOR = '#2072AF';
const STATUTS: Array<{ key: DgeEnrollmentStatus | 'tous'; label: string }> = [
  { key: 'tous', label: 'Tous' },
  { key: 'en_attente', label: 'En attente' },
  { key: 'complement', label: 'Complément' },
  { key: 'approuve', label: 'Approuvés' },
  { key: 'rejete', label: 'Refusés' },
];

const statutLabel: Record<string, string> = {
  brouillon: 'Brouillon', en_attente: 'En attente', complement: 'Complément', approuve: 'Approuvé', rejete: 'Refusé',
};

export function InstitutionEnrolements() {
  const { user } = useApp();
  const [rows, setRows] = useState<InstitutionEnrollment[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<DgeEnrollmentStatus | 'tous'>('en_attente');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const result = await fetchInstitutionEnrollments();
      setRows(result.data || []);
      setStats(result.stats || {});
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Chargement des enrôlements impossible');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const visible = filter === 'tous' ? rows : rows.filter(row => row.statut === filter);

  const decide = async (row: InstitutionEnrollment, statut: DgeEnrollmentStatus) => {
    setBusyId(row.id);
    try {
      await updateInstitutionEnrollment(row.id, {
        statut,
        ...(statut === 'rejete' ? { motif: 'Dossier refusé par la DGE après contrôle' } : {}),
        ...(statut === 'complement' ? { motif: 'Informations complémentaires requises par la DGE' } : {}),
      });
      toast.success(statut === 'approuve' ? 'Enrôlement approuvé' : statut === 'rejete' ? 'Enrôlement refusé' : 'Complément demandé');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Décision impossible');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SubPageLayout role="institution" title="Enrôlements DGE" subtitle="Contrôle des dossiers de votre périmètre institutionnel">
      <div className="space-y-5 pb-24">
        <div className="rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Connecté en tant que <strong>{user?.firstName || 'agent DGE'}</strong>. Les décisions ci-dessous sont limitées à votre zone institutionnelle et sont journalisées.
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {STATUTS.slice(1).map(item => (
            <button key={item.key} type="button" onClick={() => setFilter(item.key)} className="rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-sm">
              <span className="block text-xs font-bold text-gray-500">{item.label}</span>
              <span className="mt-1 block text-2xl font-black text-gray-900">{stats[item.key] || 0}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {STATUTS.map(item => (
            <button key={item.key} type="button" onClick={() => setFilter(item.key)} className={`rounded-full px-4 py-2 text-sm font-bold ${filter === item.key ? 'text-white' : 'border border-gray-200 bg-white text-gray-600'}`} style={filter === item.key ? { backgroundColor: COLOR } : undefined}>
              {item.label}
            </button>
          ))}
          <button type="button" onClick={() => void load()} className="ml-auto rounded-full border border-gray-200 bg-white p-2 text-gray-600" aria-label="Actualiser">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
          {loading ? <div className="flex justify-center p-12"><Loader2 className="h-7 w-7 animate-spin" style={{ color: COLOR }} /></div> : visible.length === 0 ? <p className="p-12 text-center text-sm text-gray-500">Aucun dossier dans ce filtre.</p> : (
            <div className="divide-y divide-gray-100">
              {visible.map(row => (
                <div key={row.id} className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-gray-900">{row.acteur_nom || 'Acteur non renseigné'}</p>
                      <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600">{statutLabel[row.statut] || row.statut}</span>
                    </div>
                    <p className="mt-1 text-sm text-gray-500">{row.type_acteur} · {row.acteur_telephone || 'Téléphone non renseigné'} · {row.commune || row.region || 'Périmètre non renseigné'}</p>
                    <p className="mt-1 text-xs text-gray-400">Soumis le {row.created_at ? new Date(row.created_at).toLocaleDateString('fr-FR') : 'date inconnue'} · Identificateur : {row.identificateur_nom || 'non renseigné'}</p>
                  </div>
                  {(row.statut === 'en_attente' || row.statut === 'complement') && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busyId === row.id} onClick={() => void decide(row, 'approuve')} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"><Check className="h-4 w-4" /> Approuver</button>
                      <button type="button" disabled={busyId === row.id} onClick={() => void decide(row, 'complement')} className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"><MessageSquareWarning className="h-4 w-4" /> Complément</button>
                      <button type="button" disabled={busyId === row.id} onClick={() => void decide(row, 'rejete')} className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"><X className="h-4 w-4" /> Refuser</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </SubPageLayout>
  );
}
