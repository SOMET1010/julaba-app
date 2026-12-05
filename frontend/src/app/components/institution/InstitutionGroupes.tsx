import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Loader2, Map, Plus, RefreshCw, Store, Users, Wheat } from 'lucide-react';
import { toast } from 'sonner';
import { SubPageLayout } from '../layout/SubPageLayout';
import {
  createInstitutionIdentificateur,
  fetchInstitutionCooperatives,
  fetchInstitutionGroupList,
  type InstitutionCooperative,
} from '../../services/api/institution-api';

type Tab = 'marches' | 'marchands' | 'producteurs' | 'identificateurs';
const COLOR = '#2072AF';

function value(row: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') return String(row[key]);
  }
  return '-';
}

export function InstitutionGroupes() {
  const [cooperatives, setCooperatives] = useState<InstitutionCooperative[]>([]);
  const [markets, setMarkets] = useState<Record<string, unknown>[]>([]);
  const [cooperativeId, setCooperativeId] = useState('');
  const [tab, setTab] = useState<Tab>('marches');
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '+225', email: '', marcheId: '' });

  const cooperative = useMemo(() => cooperatives.find(item => item.id === cooperativeId), [cooperatives, cooperativeId]);

  const loadCooperatives = async () => {
    try {
      const result = await fetchInstitutionCooperatives();
      setCooperatives(result.data || []);
      if (!cooperativeId && result.data?.[0]) setCooperativeId(result.data[0].id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Coopératives indisponibles');
    }
  };

  const loadRows = async () => {
    if (!cooperativeId && tab !== 'identificateurs') return;
    setLoading(true);
    try {
      const result = tab === 'identificateurs'
        ? await fetchInstitutionGroupList('identificateurs', { zone_id: cooperative?.zone_id })
        : await fetchInstitutionGroupList(tab === 'marchands' ? 'membres' : tab, {
            cooperative_id: cooperativeId,
            ...(tab === 'marchands' ? { role: 'marchand' } : {}),
          });
      setRows(result.data || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Liste indisponible');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const loadMarkets = async () => {
    if (!cooperativeId) return;
    try {
      const result = await fetchInstitutionGroupList('marches', { cooperative_id: cooperativeId });
      setMarkets(result.data || []);
    } catch {
      setMarkets([]);
    }
  };

  useEffect(() => { void loadCooperatives(); }, []);
  useEffect(() => { void loadRows(); }, [cooperativeId, tab, cooperative?.zone_id]);
  useEffect(() => { void loadMarkets(); }, [cooperativeId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!cooperative?.zone_id || !form.marcheId) {
      toast.error('Sélectionnez un marché de la zone institutionnelle');
      return;
    }
    setSaving(true);
    try {
      await createInstitutionIdentificateur({ ...form, zoneId: cooperative.zone_id });
      toast.success('Identificateur créé et affecté au marché');
      setForm({ firstName: '', lastName: '', phone: '+225', email: '', marcheId: '' });
      setCreateOpen(false);
      setTab('identificateurs');
      await loadRows();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Création impossible');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ key: Tab; label: string; icon: typeof Store }> = [
    { key: 'marches', label: 'Marchés par coopérative', icon: Store },
    { key: 'marchands', label: 'Marchands', icon: Users },
    { key: 'producteurs', label: 'Producteurs', icon: Wheat },
    { key: 'identificateurs', label: 'Identificateurs par zone/marché', icon: Map },
  ];

  return (
    <SubPageLayout role="institution" title="Groupes et territoires" subtitle="Marchés, acteurs et identificateurs de votre périmètre DGE">
      <div className="space-y-5 pb-24">
        <div className="flex flex-col gap-3 rounded-3xl border border-gray-100 bg-white p-4 shadow-sm md:flex-row md:items-center">
          <label className="text-sm font-bold text-gray-700" htmlFor="institution-cooperative">Coopérative</label>
          <select id="institution-cooperative" value={cooperativeId} onChange={event => setCooperativeId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold">
            {cooperatives.map(item => <option key={item.id} value={item.id}>{item.nom} · {item.zone_nom || item.commune || 'Zone'}</option>)}
          </select>
          <button type="button" onClick={() => { void loadCooperatives(); void loadRows(); }} className="rounded-xl border border-gray-200 p-2 text-gray-600" aria-label="Actualiser les groupes"><RefreshCw className="h-4 w-4" /></button>
          <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white" style={{ backgroundColor: COLOR }}><Plus className="h-4 w-4" /> Créer un identificateur</button>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map(item => {
            const Icon = item.icon;
            return <button key={item.key} type="button" onClick={() => setTab(item.key)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${tab === item.key ? 'text-white' : 'border border-gray-200 bg-white text-gray-600'}`} style={tab === item.key ? { backgroundColor: COLOR } : undefined}><Icon className="h-4 w-4" /> {item.label}</button>;
          })}
        </div>

        <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
          {loading ? <div className="flex justify-center p-12"><Loader2 className="h-7 w-7 animate-spin" style={{ color: COLOR }} /></div> : rows.length === 0 ? <p className="p-12 text-center text-sm text-gray-500">Aucune donnée pour ce périmètre.</p> : (
            <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500"><tr><th className="px-4 py-3">Nom</th><th className="px-4 py-3">Type / rôle</th><th className="px-4 py-3">Zone / marché</th><th className="px-4 py-3">Informations</th></tr></thead><tbody className="divide-y divide-gray-100">{rows.map(row => <tr key={value(row, ['id', 'membre_id', 'membreId'])}><td className="px-4 py-3 font-bold text-gray-900">{value(row, ['nom', 'first_name'])} {row.last_name ? String(row.last_name) : ''}</td><td className="px-4 py-3 text-gray-600">{value(row, ['role', 'type', 'role_membre'])}</td><td className="px-4 py-3 text-gray-600">{value(row, ['marche_nom', 'commune', 'zone_nom', 'region'])}</td><td className="px-4 py-3 text-gray-600">{value(row, ['membres_count', 'dossiers_soumis', 'recoltes', 'phone', 'statut'])}</td></tr>)}</tbody></table></div>
          )}
        </div>

        {createOpen && cooperative && (
          <div className="rounded-3xl border-2 border-blue-100 bg-blue-50 p-5">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-black text-gray-900">Nouvel identificateur</h2><p className="text-sm text-gray-600">Affectation obligatoire à la zone {cooperative.zone_nom || cooperative.zone_id} et à un marché.</p></div><button type="button" onClick={() => setCreateOpen(false)} className="text-sm font-bold text-gray-500">Fermer</button></div>
            <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
              <input required value={form.firstName} onChange={event => setForm(prev => ({ ...prev, firstName: event.target.value }))} placeholder="Prénom" className="rounded-xl border border-gray-200 px-3 py-2" />
              <input required value={form.lastName} onChange={event => setForm(prev => ({ ...prev, lastName: event.target.value }))} placeholder="Nom" className="rounded-xl border border-gray-200 px-3 py-2" />
              <input required value={form.phone} onChange={event => setForm(prev => ({ ...prev, phone: event.target.value }))} placeholder="Téléphone +225..." className="rounded-xl border border-gray-200 px-3 py-2" />
              <input type="email" required value={form.email} onChange={event => setForm(prev => ({ ...prev, email: event.target.value }))} placeholder="E-mail" className="rounded-xl border border-gray-200 px-3 py-2" />
              <select required value={form.marcheId} onChange={event => setForm(prev => ({ ...prev, marcheId: event.target.value }))} className="rounded-xl border border-gray-200 bg-white px-3 py-2 md:col-span-2"><option value="">Choisir le marché</option>{markets.map(market => <option key={value(market, ['id'])} value={value(market, ['id'])}>{value(market, ['nom'])}</option>)}</select>
              <button disabled={saving} type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 font-bold text-white disabled:opacity-50 md:col-span-2" style={{ backgroundColor: COLOR }}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Créer et affecter</button>
            </form>
          </div>
        )}
      </div>
    </SubPageLayout>
  );
}
