import type {
  BabyRecord,
  Medicine,
  MedicineInput,
  RecordInput,
  RecordType,
} from '../shared/types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  })
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`
    try {
      const body = await res.json()
      if (body?.error) msg = typeof body.error === 'string' ? body.error : msg
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  return res.json() as Promise<T>
}

const json = (body: unknown) => JSON.stringify(body)

export const api = {
  me: () => request<{ email: string | null }>('/me'),

  listRecords: (q: { from?: number; to?: number; type?: RecordType } = {}) => {
    const p = new URLSearchParams()
    if (q.from !== undefined) p.set('from', String(q.from))
    if (q.to !== undefined) p.set('to', String(q.to))
    if (q.type) p.set('type', q.type)
    return request<BabyRecord[]>(`/records?${p}`)
  },
  latest: () => request<BabyRecord[]>('/records/latest'),
  createRecord: (r: RecordInput) => request<{ id: string }>('/records', { method: 'POST', body: json(r) }),
  createRecordsBatch: (records: RecordInput[], batchId?: string) =>
    request<{ count: number; duplicate?: boolean }>('/records/batch', { method: 'POST', body: json({ records, batch_id: batchId }) }),
  updateRecord: (id: string, r: RecordInput) =>
    request<{ ok: true }>(`/records/${id}`, { method: 'PUT', body: json(r) }),
  deleteRecord: (id: string) => request<{ ok: true }>(`/records/${id}`, { method: 'DELETE' }),
  restoreRecord: (id: string) => request<{ ok: true }>(`/records/${id}/restore`, { method: 'POST' }),

  listMedicines: () => request<Medicine[]>('/medicines'),
  createMedicine: (m: MedicineInput) => request<{ id: string }>('/medicines', { method: 'POST', body: json(m) }),
  updateMedicine: (id: string, m: MedicineInput) =>
    request<{ ok: true }>(`/medicines/${id}`, { method: 'PUT', body: json(m) }),
  deleteMedicine: (id: string) => request<{ ok: true }>(`/medicines/${id}`, { method: 'DELETE' }),

  getSettings: () => request<Record<string, string>>('/settings'),
  saveSettings: (s: Record<string, string>) => request<{ ok: true }>('/settings', { method: 'PUT', body: json(s) }),

  aiParse: (text: string) =>
    request<{ records: RecordInput[]; question: string | null }>('/ai/parse', {
      method: 'POST',
      body: json({ text }),
    }),
}
