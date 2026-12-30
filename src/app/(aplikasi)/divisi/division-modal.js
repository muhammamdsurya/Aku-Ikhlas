'use client'
import { useState } from 'react'
import { Button, Check, Field, Modal, Notice } from '@/components/form'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'

/** Edits a division or one of its units. */
export default function DivisionModal({ table, row, divisionId, onClose, onSaved }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isUnit = table === 'unit'

  async function run(query) {
    setBusy(true)
    setError('')
    const { error } = await query.select('id').single()
    if (!error) return onSaved()
    setError(dbMessage(error))
    setBusy(false)
  }

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = { nama: form.get('nama').trim(), aktif: form.has('aktif') }
    if (!isUnit) values.kode = form.get('kode').trim().toUpperCase()
    if (row.id) return run(supabase.from(table).update(values).eq('id', row.id))
    if (isUnit) Object.assign(values, { id_divisi: divisionId, pembukuan_terpisah: form.has('pembukuan_terpisah') })
    run(supabase.from(table).insert(values))
  }

  return (
    <Modal title={`${row.id ? 'Ubah' : 'Tambah'} ${table}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Notice>{error}</Notice>
        {!isUnit && (
          <Field label="Kode">
            <input name="kode" defaultValue={row.kode} maxLength={5} required className="uppercase" autoComplete="off" />
          </Field>
        )}
        <Field label="Nama">
          <input name="nama" defaultValue={row.nama} required autoComplete="off" />
        </Field>
        {isUnit && <Check name="pembukuan_terpisah" label="Rekening dan laporan sendiri" defaultChecked={row.pembukuan_terpisah} disabled={!!row.id} />}
        <Check name="aktif" label="Aktif" defaultChecked={row.aktif ?? true} />
        <Button type="submit" busy={busy}>
          Simpan
        </Button>
        {row.id && (
          <Button variant="danger" disabled={busy} onClick={() => confirm(`Hapus ${row.nama}?`) && run(supabase.from(table).delete().eq('id', row.id))}>
            Hapus
          </Button>
        )}
      </form>
    </Modal>
  )
}
