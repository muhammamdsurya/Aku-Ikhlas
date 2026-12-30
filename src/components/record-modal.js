'use client'
import { useState } from 'react'
import { parseMoney } from '@/lib/format'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'
import { Button, Check, Field, Modal, MoneyInput, Notice } from './form'

/**
 * Adds, edits and deletes one row of a table the user may write to directly.
 * Field: { name, label, type: text | money | select | check, options: [[value, label]], fixed, when, read, write }.
 * `fixed` fields are set once, `when(values)` hides a field, `read`/`write` convert between row and input.
 */
export default function RecordModal({ title, table, row, fields, extra, onClose, onSaved }) {
  const read = (f) => (f.read ? f.read(row) : row[f.name]) ?? f.initial
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, read(f)])))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const shown = fields.filter((f) => !f.when || f.when(values))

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
    const next = {}
    for (const f of fields) {
      if (f.fixed && row.id) continue
      const raw = shown.includes(f) ? form.get(f.name) : null
      let value = raw?.trim() || null
      if (f.type === 'check') value = raw !== null
      if (f.type === 'money') value = parseMoney(raw)
      if (f.upper) value = value?.toUpperCase()
      Object.assign(next, f.write ? f.write(value) : { [f.name]: value })
    }
    run(row.id ? supabase.from(table).update(next).eq('id', row.id) : supabase.from(table).insert({ ...next, ...extra }))
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={submit}
        onChange={(e) => setValues((old) => ({ ...old, [e.target.name]: e.target.value }))}
        className="grid gap-4"
      >
        <Notice>{error}</Notice>
        {shown.map((f) => {
          const disabled = !!(f.fixed && row.id)
          if (f.type === 'check') {
            return <Check key={f.name} name={f.name} label={f.label} defaultChecked={read(f) ?? true} disabled={disabled} />
          }
          const props = { name: f.name, defaultValue: read(f) ?? '', required: f.required, disabled }
          return (
            <Field key={f.name} label={f.label} hint={f.hint}>
              {f.type === 'money' ? (
                <MoneyInput {...props} />
              ) : f.type === 'select' ? (
                <select {...props}>
                  <option value="">Pilih</option>
                  {f.options.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : (
                <input {...props} autoComplete="off" inputMode={f.inputMode} pattern={f.pattern} title={f.hint} maxLength={f.maxLength ?? 120} className={f.upper ? 'uppercase' : ''} />
              )}
            </Field>
          )
        })}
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
