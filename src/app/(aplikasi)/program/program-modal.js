'use client'
import { useState } from 'react'
import { Button, Field, Modal, MoneyInput, Notice } from '@/components/form'
import { parseMoney, today } from '@/lib/format'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

/** FR-2.4. `divisions` are the ones the user leads, all of them for bendahara. */
export default function ProgramModal({ program = {}, divisions, onClose, onSaved }) {
  const people = useQuery(() => supabase.from('nama_pengguna').select('id, nama').order('nama'))
  const [divisionId, setDivisionId] = useState(program.id_divisi ?? (divisions.length === 1 ? divisions[0].id : ''))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const units = divisions.find((d) => d.id === divisionId)?.unit.filter((u) => u.aktif || u.id === program.id_unit) ?? []

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    const { data, error } = await supabase.rpc('simpan_program', {
      data: {
        id: program.id,
        nama: form.get('nama'),
        id_divisi: divisionId,
        id_unit: program.id ? program.id_unit : form.get('unit') || null,
        target: parseMoney(form.get('target')),
        mulai: form.get('mulai'),
        selesai: form.get('selesai'),
        penanggung_jawab: form.get('penanggung_jawab') || null,
      },
    })
    if (!error) return onSaved(data)
    setError(dbMessage(error))
    setBusy(false)
  }

  return (
    <Modal title={program.id ? 'Ubah program' : 'Tambah program'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Notice>{error}</Notice>
        <Field label="Nama program">
          <input name="nama" defaultValue={program.nama} required maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Divisi">
          <select value={divisionId} onChange={(e) => setDivisionId(e.target.value)} disabled={!!program.id} required>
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
            <select key={divisionId} name="unit" defaultValue={program.id_unit ?? ''} disabled={!!program.id}>
              <option value="">Tanpa unit</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nama}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mulai">
            <input name="mulai" type="date" defaultValue={program.mulai ?? today()} required className="min-w-0" />
          </Field>
          <Field label="Selesai">
            <input name="selesai" type="date" defaultValue={program.selesai ?? ''} required className="min-w-0" />
          </Field>
        </div>
        <Field label="Target dana (opsional)">
          <MoneyInput name="target" defaultValue={program.target} />
        </Field>
        <Field label="Penanggung jawab (opsional)">
          <select key={people.data ? 'ready' : 'wait'} name="penanggung_jawab" defaultValue={program.penanggung_jawab ?? ''}>
            <option value="">Pilih</option>
            {people.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" busy={busy} disabled={!people.data}>
          Simpan
        </Button>
      </form>
    </Modal>
  )
}
