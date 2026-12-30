'use client'
import { useState } from 'react'
import { Button, Field, Modal, Notice } from '@/components/form'
import { ROLE_LABEL } from '@/lib/access'
import { today } from '@/lib/format'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'

// Panitia is assigned from its program (FR-2.4, T-04).
const CHOICES = Object.keys(ROLE_LABEL).filter((r) => r !== 'panitia')

export default function AssignmentModal({ user, assignment, divisions, onClose, onSaved }) {
  const [role, setRole] = useState(assignment.peran ?? 'staf')
  const [divisionId, setDivisionId] = useState(assignment.id_divisi ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const hasDivision = role === 'staf' || role === 'kepala'
  const usable = (current) => (row) => row.aktif || row.id === current
  const units = divisions.find((d) => d.id === divisionId)?.unit.filter(usable(assignment.id_unit)) ?? []

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('simpan_penugasan', {
      data: {
        id: assignment.id,
        id_pengguna: user.id,
        peran: role,
        id_divisi: hasDivision ? divisionId : null,
        id_unit: (role === 'staf' && form.get('unit')) || null,
        mulai: form.get('mulai'),
        berakhir: form.get('berakhir') || null,
      },
    })
    if (!error) return onSaved()
    setError(dbMessage(error))
    setBusy(false)
  }

  return (
    <Modal title={assignment.id ? 'Ubah penugasan' : 'Tambah penugasan'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Notice>{error}</Notice>
        <Field label="Peran">
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {CHOICES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        {hasDivision && (
          <Field label="Divisi">
            <select value={divisionId} onChange={(e) => setDivisionId(e.target.value)} required>
              <option value="">Pilih</option>
              {divisions.filter(usable(assignment.id_divisi)).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nama}
                </option>
              ))}
            </select>
          </Field>
        )}
        {role === 'staf' && units.length > 0 && (
          <Field label="Unit">
            <select name="unit" key={divisionId} defaultValue={assignment.id_unit ?? ''}>
              <option value="">Semua unit</option>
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
            <input name="mulai" type="date" defaultValue={assignment.mulai ?? today()} required className="min-w-0" />
          </Field>
          <Field label="Berakhir (opsional)">
            <input name="berakhir" type="date" defaultValue={assignment.berakhir ?? ''} className="min-w-0" />
          </Field>
        </div>
        <Button type="submit" busy={busy}>
          Simpan
        </Button>
      </form>
    </Modal>
  )
}
