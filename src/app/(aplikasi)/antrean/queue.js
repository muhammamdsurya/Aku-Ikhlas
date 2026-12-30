'use client'
import { useState } from 'react'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import LpjQueue from './lpj-queue'
import RequestQueue from './request-queue'
import VerifyList from './verify-list'

const TABS = { verify: 'Verifikasi', menunggu_bendahara: 'Periksa', disetujui: 'Cairkan', lpj: 'LPJ' }
const count = (table, status, userId) => {
  const query = supabase.from(table).select('id', { count: 'exact', head: true }).eq('status', status)
  return userId ? query.neq('id_pemohon', userId) : query
}

/** One queue per role (8.4). */
export default function Queue() {
  const { role, scope } = useSession()
  if (role === 'bendahara') return <TreasurerQueue />
  return <RequestQueue key={scope.id} status={role === 'ketua' ? 'menunggu_ketua' : 'menunggu_kepala'} />
}

function TreasurerQueue() {
  const { user } = useSession()
  const [tab, setTab] = useState('verify')
  const counts = useQuery(async () => {
    const all = await Promise.all([count('penerimaan', 'menunggu_verifikasi'), count('pengajuan', 'menunggu_bendahara', user.id), count('pengajuan', 'disetujui'), count('pengajuan', 'lpj_diajukan')])
    return { data: all.map((c) => c.count) }
  })
  return (
    <div className="grid gap-4">
      <Tabs label="Antrean" items={Object.entries(TABS).map(([key, text], i) => [key, text, counts.data?.[i]])} value={tab} onChange={setTab} />
      {tab === 'verify' && <VerifyList onChange={counts.reload} />}
      {tab === 'lpj' && <LpjQueue onChange={counts.reload} />}
      {['menunggu_bendahara', 'disetujui'].includes(tab) && <RequestQueue key={tab} status={tab} onChange={counts.reload} />}
    </div>
  )
}
