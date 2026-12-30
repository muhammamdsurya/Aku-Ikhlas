'use client'
import { useState } from 'react'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import AllocationQueue from './allocation-queue'
import LpjQueue from './lpj-queue'
import RequestQueue from './request-queue'
import VerifyList from './verify-list'

/** key: [label, component, table, status, column of the maker whose own rows are left out] */
const TABS = {
  bendahara: {
    verify: ['Verifikasi', VerifyList, 'penerimaan', 'menunggu_verifikasi'],
    check: ['Periksa', RequestQueue, 'pengajuan', 'menunggu_bendahara', 'id_pemohon'],
    pay: ['Cairkan', RequestQueue, 'pengajuan', 'disetujui'],
    lpj: ['LPJ', LpjQueue, 'pengajuan', 'lpj_diajukan'],
  },
  ketua: {
    request: ['Pengajuan', RequestQueue, 'pengajuan', 'menunggu_ketua', 'id_pemohon'],
    allocation: ['Alokasi', AllocationQueue, 'alokasi_dana', 'menunggu_ketua', 'dibuat_oleh'],
  },
}

/** One queue per role (8.4). */
export default function Queue() {
  const { role, scope } = useSession()
  return TABS[role] ? <TabbedQueue key={role} tabs={TABS[role]} /> : <RequestQueue key={scope.id} status="menunggu_kepala" />
}

function TabbedQueue({ tabs }) {
  const { user } = useSession()
  const [tab, setTab] = useState(Object.keys(tabs)[0])
  const counts = useQuery(async () => {
    const all = await Promise.all(
      Object.values(tabs).map(([, , table, status, maker]) => {
        const query = supabase.from(table).select('id', { count: 'exact', head: true }).eq('status', status)
        return maker ? query.neq(maker, user.id) : query
      }),
    )
    return { data: all.map((c) => c.count) }
  })
  const [, List, , status] = tabs[tab]
  return (
    <div className="grid gap-4">
      <Tabs label="Antrean" items={Object.entries(tabs).map(([key, [label]], i) => [key, label, counts.data?.[i]])} value={tab} onChange={setTab} />
      <List key={tab} status={status} onChange={counts.reload} />
    </div>
  )
}
