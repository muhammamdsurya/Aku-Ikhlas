'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { ArrowDownLeft, Search } from 'lucide-react'
import Badge from '@/components/badge'
import OfflineDrafts from '@/components/offline-drafts'
import Pager, { PAGE, pageRange } from '@/components/pager'
import QueryState from '@/components/query-state'
import SearchInput from '@/components/search-input'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { inScope, ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah } from '@/lib/format'
import { searchFilter } from '@/lib/search'
import { donorName, hasDonor, receiptStatus, receiptTitle } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

const TABS = [['', 'Semua'], ['draf', 'Draf'], ['menunggu_verifikasi', 'Menunggu'], ['terverifikasi', 'Terverifikasi'], ['dibatalkan', 'Batal']]

export default function ReceiptList() {
  const { scope } = useSession()
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const change = (set) => (value) => {
    set(value)
    setPage(0)
  }
  const receipts = useQuery(() => {
    let query = inScope(
      supabase
        .from('penerimaan')
        .select('id, tanggal, jenis, nilai, status, alasan_batal, nama_donatur, nomor_kwitansi, kategori(nama), jenis_dana(nama), divisi(nama), unit(nama)')
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false }),
      scope,
    )
    if (status) query = query.eq('status', status)
    if (search.trim()) query = query.or(searchFilter(search, ['nama_donatur', 'nomor_kwitansi', 'keterangan']))
    return pageRange(query, page)
  }, [scope.id, status, search, page])

  return (
    <div className="grid grid-cols-1 gap-4">
      <OfflineDrafts kind="penerimaan" onSent={receipts.reload} />
      <Tabs label="Status" items={TABS} value={status} onChange={change(setStatus)} />
      <SearchInput label="Cari uang masuk" value={search} onChange={change(setSearch)} />
      <QueryState query={receipts} icon={search ? Search : ArrowDownLeft} empty={search ? 'Tidak ditemukan' : 'Belum ada uang masuk'}>
        {(rows) => (
          <>
            <table className="data money enter">
              <thead>
                <tr>
                  <th>Uang masuk</th>
                  <th>Divisi</th>
                  <th>Status</th>
                  <th className="text-right!">Nilai</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PAGE).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/penerimaan/detail?id=${r.id}`} className="block after:absolute after:inset-0">
                        <span className="block font-semibold break-words">{receiptTitle(r)}</span>
                        <span className="block text-sm text-gray-600">{[formatDate(r.tanggal), hasDonor(r) && donorName(r)].filter(Boolean).join(' · ')}</span>
                      </Link>
                    </td>
                    <td className="text-sm text-gray-600 max-lg:hidden">{ownerLabel(r.divisi, r.unit)}</td>
                    <td className="max-lg:order-last max-lg:col-span-2">
                      <Badge tone={receiptStatus(r)[0]}>{receiptStatus(r)[1]}</Badge>
                    </td>
                    <td className="font-bold whitespace-nowrap tabular-nums lg:text-right">{formatRupiah(r.nilai)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={page} rows={rows} onChange={setPage} />
          </>
        )}
      </QueryState>
    </div>
  )
}
