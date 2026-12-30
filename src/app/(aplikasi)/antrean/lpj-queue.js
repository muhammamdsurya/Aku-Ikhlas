'use client'
import Link from '@/components/link'
import { ClipboardCheck } from 'lucide-react'
import { Card } from '@/components/detail'
import LpjReview, { LPJ_COLUMNS } from '@/components/lpj-review'
import QueryState from '@/components/query-state'
import { ownerLabel } from '@/lib/access'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

export default function LpjQueue({ onChange }) {
  const requests = useQuery(() =>
    supabase
      .from('pengajuan')
      .select(`id, keperluan, nilai, id_divisi, id_unit, divisi(nama), unit(nama, pembukuan_terpisah), pemohon:nama_pengguna!id_pemohon(nama), ${LPJ_COLUMNS}`)
      .eq('status', 'lpj_diajukan')
      .order('dicairkan_pada')
      .limit(25),
  )
  const done = () => {
    requests.reload()
    onChange()
  }
  return (
    <QueryState query={requests} icon={ClipboardCheck} empty="Tidak ada yang menunggu">
      {(rows) => (
        <ul className="enter grid items-start gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Card>
                <div>
                  <Link href={`/pengajuan/detail?id=${r.id}`} className="font-semibold break-words text-utama underline-offset-4 hover:underline">
                    {r.keperluan}
                  </Link>
                  <p className="text-sm text-gray-600">
                    {r.pemohon?.nama} · {ownerLabel(r.divisi, r.unit)}
                  </p>
                </div>
                <LpjReview request={r} decide onDone={done} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  )
}
