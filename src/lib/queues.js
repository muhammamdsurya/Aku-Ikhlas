import { inScope } from './access'
import { supabase } from './supabase'

const LEADER = { approve: ['Persetujuan', 'pengajuan', 'menunggu_kepala', 'id_pemohon'] }

/** Work waiting per role: { key: [label, table, status, column of the maker whose own rows are left out] } */
export const QUEUES = {
  bendahara: {
    verify: ['Verifikasi', 'penerimaan', 'menunggu_verifikasi'],
    check: ['Periksa', 'pengajuan', 'menunggu_bendahara', 'id_pemohon'],
    pay: ['Cairkan', 'pengajuan', 'disetujui'],
    lpj: ['LPJ', 'pengajuan', 'lpj_diajukan'],
  },
  ketua: {
    request: ['Pengajuan', 'pengajuan', 'menunggu_ketua', 'id_pemohon'],
    allocation: ['Alokasi', 'alokasi_dana', 'menunggu_ketua', 'dibuat_oleh'],
  },
  kepala: LEADER,
  sekretaris: LEADER,
}

/** useQuery shape: { data: [count, ...] } in the order of QUEUES[role]. */
export async function countQueues({ role, user, scope }) {
  const all = await Promise.all(
    Object.values(QUEUES[role] ?? {}).map(([, table, status, maker]) => {
      let query = supabase.from(table).select('id', { count: 'exact', head: true }).eq('status', status)
      if (maker) query = query.neq(maker, user.id)
      return role === 'kepala' || role === 'sekretaris' ? inScope(query, scope) : query
    }),
  )
  return { data: all.map((c) => c.count), error: all.find((c) => c.error)?.error }
}
