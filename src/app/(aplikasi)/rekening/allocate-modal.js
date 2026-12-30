'use client'
import { useState } from 'react'
import { Send } from 'lucide-react'
import { Button, Field, Modal, MoneyInput, Notice } from '@/components/form'
import FundCheck from '@/components/fund-check'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'
import AccountSelect, { useAccounts } from './account-select'

/** FR-5.6. Ketua decides afterwards (A-4). */
export default function AllocateModal({ onClose, onSaved }) {
  const accounts = useAccounts()
  const choices = useQuery(async () => {
    const [funds, programs] = await Promise.all([
      supabase.from('jenis_dana').select('id, nama, wajib_program').eq('aktif', true).order('nama'),
      supabase.from('program').select('id, nama, id_divisi, id_unit, unit(pembukuan_terpisah)').eq('status', 'berjalan').order('nama'),
    ])
    return { data: { funds: funds.data, programs: programs.data }, error: funds.error ?? programs.error }
  })
  const [form, setForm] = useState({ from: '', to: '', fund: '', fromProgram: '', toProgram: '', value: null })
  const set = (patch) => setForm((old) => ({ ...old, ...patch }))
  const [{ busy, error }, run] = useAction()
  const account = (id) => accounts.data?.find((a) => a.id === id)
  const fund = choices.data?.funds.find((f) => f.id === form.fund)
  const source = account(form.from)
  const programsOf = (a) => choices.data?.programs.filter((p) => a && p.id_divisi === a.id_divisi && (p.unit?.pembukuan_terpisah ? p.id_unit : null) === a.id_unit) ?? []

  function submit(event) {
    event.preventDefault()
    const alasan = new FormData(event.currentTarget).get('reason')
    run(async () => {
      await rpc('usulkan_alokasi', {
        data: {
          id_rekening_asal: form.from, id_rekening_tujuan: form.to, id_jenis_dana: form.fund, nilai: form.value, alasan,
          id_program_asal: form.fromProgram || null, id_program_tujuan: form.toProgram || null,
        },
      })
      onSaved()
    })
  }
  const program = (label, a, key) => {
    const list = programsOf(a)
    if (!list.length && !fund?.wajib_program) return null
    return (
      <Field label={fund?.wajib_program ? label : `${label} (opsional)`}>
        <select value={form[key]} onChange={(e) => set({ [key]: e.target.value })} required={fund?.wajib_program}>
          <option value="">{fund?.wajib_program ? 'Pilih' : 'Tanpa program'}</option>
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nama}
            </option>
          ))}
        </select>
      </Field>
    )
  }
  return (
    <Modal title="Usulkan alokasi" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Jenis dana">
          <select value={form.fund} onChange={(e) => set({ fund: e.target.value })} required>
            <option value="">Pilih</option>
            {choices.data?.funds.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nama}
              </option>
            ))}
          </select>
        </Field>
        <AccountSelect label="Dari" accounts={accounts.data} value={form.from} onChange={(from) => set({ from, fromProgram: '' })} />
        {program('Program asal', source, 'fromProgram')}
        <AccountSelect label="Ke" accounts={accounts.data} value={form.to} onChange={(to) => set({ to, toProgram: '' })} />
        {program('Program tujuan', account(form.to), 'toProgram')}
        <Field label="Nilai">
          <MoneyInput onValue={(value) => set({ value })} required />
        </Field>
        {source && form.fund && (
          <FundCheck request={{ id_divisi: source.id_divisi, id_unit: source.id_unit, id_jenis_dana: form.fund, id_program: form.fromProgram }} value={form.value ?? 0} />
        )}
        <Field label="Alasan">
          <textarea name="reason" required maxLength={300} rows={2} className="h-auto py-3" />
        </Field>
        <Notice>{error || ((accounts.error || choices.error) && 'Pilihan gagal dimuat. Tutup, lalu coba lagi.')}</Notice>
        <Button type="submit" busy={busy}>
          <Send className="size-5" aria-hidden="true" />
          Kirim ke Ketua
        </Button>
      </form>
    </Modal>
  )
}
