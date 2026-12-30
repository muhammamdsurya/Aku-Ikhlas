'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { Banknote, ClipboardCheck } from 'lucide-react'
import Attachments from '@/components/attachments'
import Badge from '@/components/badge'
import Decide from '@/components/decide'
import { Card, Facts } from '@/components/detail'
import { Button } from '@/components/form'
import FundCheck from '@/components/fund-check'
import PayModal from '@/components/pay-modal'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah } from '@/lib/format'
import { REQUEST_COLUMNS } from '@/lib/request-query'
import { REQUEST_KIND } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

/** Requests waiting in one status, oldest first. The own requests are left out (AK-6), except for payouts. */
export default function RequestQueue({ status, onChange }) {
  const { user, scope } = useSession()
  const requests = useQuery(() => {
    let query = supabase.from('pengajuan').select(REQUEST_COLUMNS).eq('status', status).order('dibuat_pada').limit(25)
    if (status !== 'disetujui') query = query.neq('id_pemohon', user.id)
    return scope.divisionId ? query.eq('id_divisi', scope.divisionId) : query
  }, [status, scope.id])
  const [paying, setPaying] = useState(null)
  const done = () => {
    setPaying(null)
    requests.reload()
    onChange?.()
  }
  return (
    <QueryState query={requests} icon={ClipboardCheck} empty="Tidak ada yang menunggu">
      {(rows) => (
        <ul className="enter grid items-start gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Card>
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link href={`/pengajuan/detail?id=${r.id}`} className="min-w-0 font-semibold break-words text-utama underline-offset-4 hover:underline">
                      {r.keperluan}
                    </Link>
                    <Badge tone="muted">{REQUEST_KIND[r.jenis][0]}</Badge>
                  </div>
                  <p className="text-2xl font-bold tabular-nums">{formatRupiah(r.nilai)}</p>
                </div>
                <Facts
                  items={[
                    ['Pemohon', r.pemohon?.nama],
                    ['Dibayar ke', r.nama_penerima],
                    ['Divisi', ownerLabel(r.divisi, r.unit)],
                    ['Program', r.program?.nama],
                    ['Jenis dana', r.jenis_dana?.nama],
                    ['Dibutuhkan', formatDate(r.tanggal_dibutuhkan)],
                  ]}
                />
                <Attachments source="pengajuan" id={r.id} title="Lampiran" />
                <FundCheck request={r} value={r.nilai} />
                {status === 'disetujui' ? (
                  <Button needsOnline variant="accent" onClick={() => setPaying(r)}>
                    <Banknote className="size-5" aria-hidden="true" />
                    Cairkan
                  </Button>
                ) : (
                  <Decide id={r.id} onDone={done} />
                )}
              </Card>
            </li>
          ))}
          {paying && <PayModal request={paying} onClose={() => setPaying(null)} onSaved={done} />}
        </ul>
      )}
    </QueryState>
  )
}
