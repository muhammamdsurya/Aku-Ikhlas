'use client'
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import Choice from '@/components/choice'
import { Button, Field, Modal, MoneyInput, Notice } from '@/components/form'
import { formatRupiah, today } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

/** Moved by transactions only, simpan_jurnal refuses them too. */
const LOCKED = ['kas', 'bank', 'uang_muka', 'belum_teridentifikasi', 'titipan']
/** Common journals: debit code, credit code. They only fill in the accounts. */
const EXAMPLES = [
  ['Penyusutan', '5106', '1402'],
  ['Aset lama', '1401', '3101'],
  ['Aset baru dari beban', '1401', '5104'],
  ['Tagihan belum dibayar', '5101', '2201'],
  ['Piutang', '1301', '4103'],
]
const RESTRICTION = [['free', 'Tanpa pembatasan'], ['restricted', 'Dengan pembatasan']]
let nextKey = 0
const line = (account = '', side = 'debit') => ({ key: nextKey++, account, side, value: null })

export default function JournalModal({ divisions, owner, onClose, onSaved }) {
  const accounts = useQuery(() => supabase.from('akun').select('id, kode, nama, kunci').eq('aktif', true).order('kode'))
  const list = accounts.data?.filter((a) => !LOCKED.includes(a.kunci)) ?? []
  const [division, setDivision] = useState(owner.id_divisi ?? '')
  const [unit, setUnit] = useState(owner.id_unit ?? '')
  const [restriction, setRestriction] = useState('free')
  const [lines, setLines] = useState(() => [line('', 'debit'), line('', 'credit')])
  const [{ busy, error }, run] = useAction()
  const units = divisions.find((d) => d.id === division)?.unit ?? []
  const total = (side) => Math.round(lines.reduce((n, l) => n + (l.side === side ? (l.value ?? 0) : 0), 0) * 100) / 100
  const gap = Math.round((total('debit') - total('credit')) * 100) / 100
  const patch = (key, change) => setLines((old) => old.map((l) => (l.key === key ? { ...l, ...change } : l)))
  const byCode = (code) => list.find((a) => a.kode === code)?.id ?? ''

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    run(async () => {
      await rpc('simpan_jurnal', {
        data: { tanggal: form.get('date'), keterangan: form.get('note'), id_divisi: division, id_unit: unit || null, terikat: restriction === 'restricted' },
        rincian: lines.map((l) => ({ id_akun: l.account, debit: l.side === 'debit' ? l.value : 0, kredit: l.side === 'credit' ? l.value : 0 })),
      })
      onSaved()
    })
  }
  return (
    <Modal title="Jurnal penyesuaian" onClose={onClose}>
      <form onSubmit={submit} className="grid grid-cols-1 gap-4">
        <div role="group" aria-label="Contoh" className="flex flex-wrap gap-2">
          {EXAMPLES.map(([name, debit, credit]) => (
            <button
              key={name}
              type="button"
              disabled={!list.length}
              onClick={() => setLines([line(byCode(debit), 'debit'), line(byCode(credit), 'credit')])}
              className="min-h-12 rounded-full bg-utama-muda px-4 text-sm font-medium text-utama-gelap transition hover:brightness-95"
            >
              {name}
            </button>
          ))}
        </div>
        <Field label="Tanggal">
          <input type="date" name="date" defaultValue={today()} max={today()} required className="min-w-0" />
        </Field>
        <Field label="Keterangan">
          <input name="note" required maxLength={300} autoComplete="off" />
        </Field>
        <Field label="Divisi">
          <select
            required
            value={division}
            onChange={(e) => {
              setDivision(e.target.value)
              setUnit('')
            }}
          >
            <option value="">Pilih</option>
            {divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nama}
              </option>
            ))}
          </select>
        </Field>
        {units.length > 0 && (
          <Field label="Unit (opsional)">
            <select value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="">Divisi</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nama}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Choice label="Dana" name="restriction" items={RESTRICTION} value={restriction} onChange={setRestriction} columns="grid-cols-2" />

        {lines.map((l, i) => (
          <fieldset key={l.key} className="grid min-w-0 grid-cols-1 gap-3 rounded-kartu border border-gray-200 p-3">
            <legend className="sr-only">Baris {i + 1}</legend>
            <Field label={`Akun ${i + 1}`}>
              <select required value={l.account} onChange={(e) => patch(l.key, { account: e.target.value })}>
                <option value="">Pilih</option>
                {list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.kode} {a.nama}
                  </option>
                ))}
              </select>
            </Field>
            <Choice label="Sisi" name={`side${l.key}`} items={[['debit', 'Debit'], ['credit', 'Kredit']]} value={l.side} onChange={(side) => patch(l.key, { side })} columns="grid-cols-2" />
            <Field label="Nilai">
              <MoneyInput required onValue={(value) => patch(l.key, { value })} />
            </Field>
            {lines.length > 2 && (
              <Button variant="danger" onClick={() => setLines((old) => old.filter((x) => x.key !== l.key))}>
                <Trash2 className="size-5" aria-hidden="true" />
                Hapus baris
              </Button>
            )}
          </fieldset>
        ))}
        <Button variant="soft" onClick={() => setLines((old) => [...old, line()])}>
          <Plus className="size-5" aria-hidden="true" />
          Tambah baris
        </Button>
        <p role="status" className={`text-sm font-semibold ${gap ? 'text-aksen-tombol' : 'text-utama'}`}>
          {gap ? `Debit dan kredit selisih ${formatRupiah(Math.abs(gap))}` : `Seimbang, ${formatRupiah(total('debit'))}`}
        </p>
        <Notice>{error || (accounts.error && 'Akun gagal dimuat. Tutup, lalu coba lagi.')}</Notice>
        <Button needsOnline type="submit" busy={busy} disabled={!!gap || !total('debit')}>
          Simpan
        </Button>
      </form>
    </Modal>
  )
}
