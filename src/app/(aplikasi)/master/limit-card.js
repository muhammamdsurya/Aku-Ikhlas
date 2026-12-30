'use client'
import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Button, Field, MoneyInput, Notice } from '@/components/form'
import QueryState from '@/components/query-state'
import { formatRupiah, parseMoney } from '@/lib/format'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

/** FR-2.2: Batas Ketua, changed by ketua only. */
export default function LimitCard({ editable }) {
  const settings = useQuery(() => supabase.from('pengaturan').select('kunci, nilai'))
  const [message, setMessage] = useState({})
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    const { error } = await supabase.rpc('ubah_batas_ketua', { nilai: parseMoney(new FormData(event.currentTarget).get('nilai')) })
    setMessage(error ? { error: dbMessage(error) } : { info: 'Tersimpan.' })
    setBusy(false)
    if (!error) settings.reload()
  }

  return (
    <QueryState query={settings} icon={ShieldCheck}>
      {(rows) => {
        const value = Object.fromEntries(rows.map((r) => [r.kunci, r.nilai]))
        return (
          <section className="enter grid max-w-lg gap-5 rounded-kartu bg-white p-5 shadow-kartu">
            <div className="pattern grid gap-1 rounded-kartu p-5 text-white">
              <p className="text-sm font-medium">Batas Ketua</p>
              <p className="text-3xl font-semibold tabular-nums">{formatRupiah(value.batas_ketua)}</p>
              <p className="text-sm">Di atas nilai ini, pengajuan perlu persetujuan Ketua.</p>
            </div>
            {editable && (
              <form onSubmit={submit} className="grid gap-4">
                <Notice>{message.error}</Notice>
                <Notice tone="info">{message.info}</Notice>
                <Field label="Batas baru">
                  <MoneyInput key={value.batas_ketua} name="nilai" defaultValue={value.batas_ketua} required />
                </Field>
                <Button type="submit" busy={busy}>
                  Simpan
                </Button>
              </form>
            )}
            <p className="flex justify-between gap-4 text-sm">
              Tenggat LPJ <span className="font-semibold">{value.tenggat_lpj_hari} hari</span>
            </p>
          </section>
        )
      }}
    </QueryState>
  )
}
