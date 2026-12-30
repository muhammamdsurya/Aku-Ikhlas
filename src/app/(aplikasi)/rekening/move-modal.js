'use client'
import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { Button, Field, Modal, MoneyInput, Notice } from '@/components/form'
import { formatRupiah, today } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { useAction } from '@/lib/use-action'
import AccountSelect, { sameOwner, useAccounts } from './account-select'

/** FR-5.2. Both accounts belong to one owner. `to` and `amount` prefill a petty cash refill (FR-5.3). */
export default function MoveModal({ from: startFrom = '', to: startTo = '', amount, onClose, onSaved }) {
  const accounts = useAccounts()
  const [from, setFrom] = useState(startFrom)
  const [to, setTo] = useState(startTo)
  const [value, setValue] = useState(amount ?? null)
  const [{ busy, error }, run] = useAction()
  const list = accounts.data ?? []
  const [source, target] = [from, to].map((id) => list.find((a) => a.id === id))
  const partners = (a) => list.filter((b) => b.id !== a.id && sameOwner(a, b))
  const sources = startTo && target ? partners(target) : list
  const short = source && source.saldo < value

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    run(async () => {
      await rpc('pindah_kas', { data: { id_rekening_asal: from, id_rekening_tujuan: to, nilai: value, tanggal: form.get('date'), keterangan: form.get('note') } })
      onSaved()
    })
  }
  return (
    <Modal title="Pindah kas" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <AccountSelect
          label="Dari"
          accounts={sources}
          value={from}
          onChange={(id) => {
            setFrom(id)
            const next = list.find((a) => a.id === id)
            if (target && next && !sameOwner(target, next)) setTo('')
          }}
        />
        <AccountSelect label="Ke" accounts={source ? partners(source) : list.filter((a) => a.id === startTo)} value={to} onChange={setTo} />
        <Field label="Nilai" hint={short ? `Saldo hanya ${formatRupiah(source.saldo)}` : undefined}>
          <MoneyInput defaultValue={amount} onValue={setValue} required />
        </Field>
        <Field label="Tanggal">
          <input type="date" name="date" defaultValue={today()} max={today()} required className="min-w-0" />
        </Field>
        <Field label="Catatan (opsional)">
          <input name="note" maxLength={120} autoComplete="off" />
        </Field>
        <Notice>{error || (accounts.error && 'Rekening gagal dimuat. Tutup, lalu coba lagi.')}</Notice>
        <Button type="submit" variant="accent" busy={busy} disabled={short}>
          <ArrowLeftRight className="size-5" aria-hidden="true" />
          Pindahkan
        </Button>
      </form>
    </Modal>
  )
}
