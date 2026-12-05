import { apiRequest } from './api-client';
import { API_URL } from '../../utils/api';

function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  return apiRequest<T>(API_URL, endpoint, options);
}

export type DgeEnrollmentStatus = 'brouillon' | 'en_attente' | 'complement' | 'approuve' | 'rejete';

export interface InstitutionEnrollment {
  id: string;
  statut: DgeEnrollmentStatus;
  type_acteur: string;
  acteur_id?: string;
  acteur_nom?: string;
  acteur_telephone?: string;
  zone_id?: string;
  region?: string;
  commune?: string;
  identificateur_nom?: string;
  created_at?: string;
  updated_at?: string;
}

export async function fetchInstitutionEnrollments(statut?: DgeEnrollmentStatus) {
  const query = statut ? `?statut=${encodeURIComponent(statut)}` : '';
  return request<{ data: InstitutionEnrollment[]; total: number; stats: Record<string, number> }>(
    `/institution/enrolements${query}`,
  );
}

export async function updateInstitutionEnrollment(
  id: string,
  body: { statut: DgeEnrollmentStatus; motif?: string },
) {
  return request<{ identification: InstitutionEnrollment }>(`/identifications/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export interface InstitutionCooperative {
  id: string;
  nom: string;
  region?: string;
  commune?: string;
  zone_id?: string;
  zone_nom?: string;
  membres_count?: number;
}

export async function fetchInstitutionCooperatives() {
  return request<{ data: InstitutionCooperative[]; total: number }>('/admin/groupes/cooperatives');
}

export async function fetchInstitutionGroupList(
  kind: 'marches' | 'membres' | 'producteurs' | 'identificateurs',
  params: Record<string, string | undefined> = {},
) {
  const query = Object.entries(params)
    .filter(([, value]) => value)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value as string)}`)
    .join('&');
  return request<{ data: any[]; total: number }>(`/admin/groupes/${kind}${query ? `?${query}` : ''}`);
}

export async function fetchInstitutionSalesByActor(bucket: 'jour' | 'mois' | 'annee') {
  return request<{ data: any[]; total: number; bucket: string }>(
    `/institution/ventes-par-acteur?bucket=${bucket}`,
  );
}

export async function createInstitutionIdentificateur(input: {
  firstName: string;
  lastName?: string;
  phone: string;
  email: string;
  zoneId: string;
  marcheId: string;
}) {
  return request<{ id: string; status: string; message: string; remise?: unknown }>(
    '/users/backoffice/create',
    {
      method: 'POST',
      body: JSON.stringify({ ...input, role: 'identificateur' }),
    },
  );
}
