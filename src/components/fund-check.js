'use client'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { formatRupiah } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

/** FR-4.2: money left in the chosen fund. A2: unrestricted funds only warn. */
export default function FundCheck({ request: r, value = 0 }) {
  const key = [r.id_divisi, r.id_unit, r.id_jenis_dana, r.id_program, r.id]
  const fund = useQuery(
    () =>
      supabase.rpc('dana_tersedia', {
        id_divisi: r.id_divisi, id_unit: r.id_unit || null, id_jenis_dana: r.id_jenis_dana, id_program: r.id_program || null, kecuali: r.id ?? null,
      }),
    key,
  )
  if (fund.data === undefined) return null
  const enough = fund.data >= value
  const Icon = enough ? CircleCheck : TriangleAlert
  return (
    <p role="status" className={`flex items-center gap-2 rounded-tombol p-3 text-sm font-medium ${enough ? 'bg-utama-muda/60 text-utama-gelap' : 'bg-orange-50 text-aksen-tombol'}`}>
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span>
        Dana tersedia <b className="tabular-nums">{formatRupiah(Math.max(0, fund.data))}</b>
        {!enough && <>, kurang {formatRupiah(value - Math.max(0, fund.data))}</>}
      </span>
    </p>
  )
}
