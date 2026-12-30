import { useSyncExternalStore } from 'react'

// ponytail: preview role picked on /lainnya. T-03 replaces it with `penugasan` from Supabase.
const KEY = 'preview_role'

const subscribe = (notify) => {
  window.addEventListener('storage', notify)
  return () => window.removeEventListener('storage', notify)
}

export const useRole = () =>
  useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? 'staf', () => 'staf')

export function setRole(role) {
  localStorage.setItem(KEY, role)
  window.dispatchEvent(new Event('storage'))
}

export const SCOPE = {
  staf: 'Pendidikan, TK',
  panitia: 'Program Kurban',
  kepala: 'Pendidikan',
  sekretaris: 'Sekretariat & Umum',
  bendahara: 'Semua divisi',
  ketua: 'Semua divisi',
  pengawas: 'Semua divisi',
  pembina: 'Gabungan yayasan',
  admin: 'Admin sistem',
}
