'use client'
import Link from '@/components/link'
import { SearchX } from 'lucide-react'
import { Card, Hero } from '@/components/detail'
import { Notice } from '@/components/form'
import LpjReview, { LPJ_COLUMNS } from '@/components/lpj-review'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { formatDate, formatRupiah, today } from '@/lib/format'
import { REQUEST_KIND, requestStatus } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'
import LpjForm from './lpj-form'

/** ?id= is the request. The requester writes, bendahara decides, others read. */
export default function LpjPage() {
  const id = useIdParam()
  const { user, roles } = useSession()
  const request = useQuery(async () => {
    const result = await supabase
      .from('pengajuan')
      .select(`id, jenis, keperluan, nilai, status, tenggat_lpj, id_pemohon, id_divisi, id_unit, jenis_dana(sifat), unit(pembukuan_terpisah), ${LPJ_COLUMNS}`)
      .eq('id', id)
      .eq('jenis', 'uang_muka')
    const mine = (r) => r.status === 'dicairkan' && r.id_pemohon === user.id
    return result.error ? result : { data: result.data.filter((r) => mine(r) || r.lpj).map((r) => ({ ...r, writing: mine(r) })) }
  }, [id])
  return (
    <QueryState query={request} icon={SearchX} empty="Data tidak ditemukan">
      {([r]) => (
        <div className="enter mx-auto grid max-w-2xl gap-4">
          <Hero icon={REQUEST_KIND.uang_muka[1]} title={r.keperluan} amount={formatRupiah(r.nilai)} status={requestStatus(r, today())} note={`Tenggat ${formatDate(r.tenggat_lpj)}`} />
          {r.lpj?.status === 'dikembalikan' && <Notice>{r.lpj.catatan}</Notice>}
          {r.writing ? (
            <LpjForm request={r} />
          ) : (
            <Card>
              <LpjReview request={r} decide={roles.includes('bendahara') && r.status === 'lpj_diajukan'} onDone={request.reload} />
            </Card>
          )}
          <Link href={`/pengajuan/detail?id=${r.id}`} className="grid min-h-12 place-items-center font-semibold text-utama">
            Lihat pengajuan
          </Link>
        </div>
      )}
    </QueryState>
  )
}
