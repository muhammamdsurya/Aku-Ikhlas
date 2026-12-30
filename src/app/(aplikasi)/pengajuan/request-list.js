'use client'
import Link from '@/components/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import Badge from '@/components/badge'
import OfflineDrafts from '@/components/offline-drafts'
import Pager, { PAGE, pageRange } from '@/components/pager'
import QueryState from '@/components/query-state'
import SearchInput from '@/components/search-input'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { inScope, ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah, today } from '@/lib/format'
import { searchFilter } from '@/lib/search'
import { requestStatus } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

const TABS = [['', 'Semua'], ['draft', 'Draf'], ['open', 'Berjalan'], ['advance', 'Uang muka'], ['done', 'Selesai'], ['dropped', 'Batal']]
const STATUSES = {
  draft: ['draf', 'dikembalikan'],
  open: ['menunggu_kepala', 'menunggu_bendahara', 'menunggu_ketua', 'disetujui'],
  advance: ['dicairkan', 'lpj_diajukan'],
  done: ['selesai'],
  dropped: ['ditolak', 'dibatalkan'],
}

export default function RequestList() {
  const { scope } = useSession()
  const wanted = useSearchParams().get('status')
  const [tab, setTab] = useState(STATUSES[wanted] ? wanted : '')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const change = (set) => (value) => {
    set(value)
    setPage(0)
  }
  const requests = useQuery(() => {
    let query = inScope(
      supabase
        .from('pengajuan')
        .select('id, dibuat_pada, jenis, keperluan, nilai, status, tenggat_lpj, divisi(nama), unit(nama), pemohon:nama_pengguna!id_pemohon(nama)')
        .order('dibuat_pada', { ascending: false }),
      scope,
    )
    if (tab) query = query.in('status', STATUSES[tab])
    if (search.trim()) query = query.or(searchFilter(search, ['keperluan', 'nama_penerima', 'nomor_bukti']))
    return pageRange(query, page)
  }, [scope.id, tab, search, page])

  return (
    <div className="grid grid-cols-1 gap-4">
      <OfflineDrafts kind="pengajuan" onSent={requests.reload} />
      <Tabs label="Status" items={TABS} value={tab} onChange={change(setTab)} />
      <SearchInput label="Cari pengajuan" value={search} onChange={change(setSearch)} />
      <QueryState query={requests} icon={search ? Search : ArrowUpRight} empty={search ? 'Tidak ditemukan' : 'Belum ada pengajuan'}>
        {(rows) => (
          <>
            <table className="data money enter">
              <thead>
                <tr>
                  <th>Pengajuan</th>
                  <th>Divisi</th>
                  <th>Status</th>
                  <th className="text-right!">Nilai</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PAGE).map((r) => {
                  const [tone, text] = requestStatus(r, today())
                  return (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/pengajuan/detail?id=${r.id}`} className="block after:absolute after:inset-0">
                          <span className="block font-semibold break-words">{r.keperluan}</span>
                          <span className="block text-sm text-gray-600">
                            {formatDate(r.dibuat_pada)} · {r.pemohon?.nama}
                          </span>
                        </Link>
                      </td>
                      <td className="text-sm text-gray-600 max-lg:hidden">{ownerLabel(r.divisi, r.unit)}</td>
                      <td className="max-lg:order-last max-lg:col-span-2">
                        <Badge tone={tone}>{text}</Badge>
                      </td>
                      <td className="font-bold whitespace-nowrap tabular-nums lg:text-right">{formatRupiah(r.nilai)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <Pager page={page} rows={rows} onChange={setPage} />
          </>
        )}
      </QueryState>
    </div>
  )
}
