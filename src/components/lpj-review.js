'use client'
import { useState } from 'react'
import { Check, Undo2 } from 'lucide-react'
import { formatDate, formatRupiah } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'
import Attachments from './attachments'
import { Pair } from './detail'
import { Button, Field, Notice } from './form'
import ReasonModal from './reason-modal'

export const LPJ_COLUMNS = 'lpj!id_pengajuan(id, total_nota, sisa_dikembalikan, status, catatan, rincian_lpj(urutan, tanggal, uraian, nilai, id_kategori, kategori(nama)))'

/** Three figures of an LPJ (FR-4.6). */
export function LpjTotals({ advance, total }) {
  const rest = advance - total
  return (
    <dl className="grid grid-cols-2 gap-3 *:rounded-tombol *:bg-latar *:p-3 [&_dd]:font-bold [&_dd]:break-words [&_dd]:tabular-nums [&_dt]:text-sm [&_dt]:text-gray-600">
      <div>
        <dt>Uang muka</dt>
        <dd>{formatRupiah(advance)}</dd>
      </div>
      <div>
        <dt>Total nota</dt>
        <dd>{formatRupiah(total)}</dd>
      </div>
      <div className={`col-span-2 ${rest < 0 ? 'bg-orange-50! text-aksen-tombol' : 'bg-utama-muda! text-utama-gelap'}`}>
        <dt className="text-inherit!">{rest < 0 ? 'Kurang, dibuatkan pengajuan ganti' : 'Sisa dikembalikan'}</dt>
        <dd className="text-xl">{formatRupiah(Math.abs(rest))}</dd>
      </div>
    </dl>
  )
}

/** Notes with their photos. Bendahara decides here while the LPJ waits. */
export default function LpjReview({ request: r, decide, onDone }) {
  const lpj = r.lpj
  const separate = r.unit?.pembukuan_terpisah
  const refund = decide && lpj.sisa_dikembalikan > 0
  const accounts = useQuery(async () => {
    if (!refund) return { data: [] }
    const query = supabase.from('rekening').select('id, nama').eq('id_divisi', r.id_divisi).eq('aktif', true).order('nama')
    return separate ? query.eq('id_unit', r.id_unit) : query.is('id_unit', null)
  })
  const [accountId, setAccountId] = useState('')
  const [returning, setReturning] = useState(false)
  const [{ busy, error }, run] = useAction()
  const send = async (args) => {
    await rpc('putuskan_lpj', { id: lpj.id, ...args })
    setReturning(false)
    onDone()
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        run(() => send({ hasil: 'setuju', rekening_kembali: refund ? accountId : null }))
      }}
      className="grid gap-4"
    >
      <LpjTotals advance={r.nilai} total={lpj.total_nota} />
      <Attachments source="lpj" id={lpj.id} title="Nota" empty="Belum ada foto nota" />
      <ul className="grid gap-3 text-sm">
        {lpj.rincian_lpj
          .sort((a, b) => a.urutan - b.urutan)
          .map((n) => (
            <li key={n.urutan} className="flex justify-between gap-4 border-b border-gray-100 pb-3 last:border-0 last:pb-0">
              <span className="min-w-0">
                <span className="block font-medium break-words">{n.uraian}</span>
                <span className="block text-gray-600">
                  {formatDate(n.tanggal)} · {n.kategori?.nama}
                </span>
              </span>
              <b className="whitespace-nowrap tabular-nums">{formatRupiah(n.nilai)}</b>
            </li>
          ))}
      </ul>
      {decide && (
        <>
          {refund && (
            <Field label="Sisa masuk ke">
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
                <option value="">Pilih</option>
                {accounts.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nama}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Notice>{error}</Notice>
          <Pair>
            <Button needsOnline variant="soft" disabled={busy} onClick={() => setReturning(true)}>
              <Undo2 className="size-5" aria-hidden="true" />
              Kembalikan
            </Button>
            <Button needsOnline type="submit" busy={busy}>
              <Check className="size-5" aria-hidden="true" />
              Terima
            </Button>
          </Pair>
        </>
      )}
      {returning && <ReasonModal title="Kembalikan LPJ" button="Kembalikan" action={(catatan) => send({ hasil: 'kembalikan', catatan })} onClose={() => setReturning(false)} />}
    </form>
  )
}
