'use client'
import { useState } from 'react'
import { Download } from 'lucide-react'
import { Button, Field, Modal, Notice } from '@/components/form'
import { headerRow, readSheet, saveExcel } from '@/lib/excel'
import { IMPORTS, checkRows } from '@/lib/import-master'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'

/** FR-2.3: template, preview with the wrong rows, then one insert for all good rows. */
export default function ImportModal({ table, rows, accounts, onClose, onSaved }) {
  const { label, columns, examples, unique } = IMPORTS[table]
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const good = preview?.filter((r) => r.value) ?? []

  async function choose(event) {
    const [file] = event.target.files
    setPreview(null)
    setError('')
    if (!file) return
    try {
      const taken = rows.map((r) => unique({ ...r, nomor_rekening: r.empat_digit_akhir }))
      const checked = checkRows(table, await readSheet(file), { taken, accounts })
      if (checked.length) setPreview(checked)
      else setError('Berkas ini kosong.')
    } catch (e) {
      setError(e.message.startsWith('Judul') ? e.message : 'Berkas tidak bisa dibaca. Gunakan templat .xlsx.')
    }
  }

  async function save() {
    setBusy(true)
    const { error } = await supabase.from(table).insert(good.map((r) => r.value))
    if (!error) return onSaved()
    setError(dbMessage(error))
    setBusy(false)
  }

  const template = () =>
    saveExcel(`templat-${label}.xlsx`, [
      { sheet: 'Data', data: [headerRow(columns), ...examples.map((row) => row.map((value) => ({ value, type: String })))], columns: columns.map(() => ({ width: 24 })) },
    ])

  return (
    <Modal title={`Impor ${label}`} onClose={onClose}>
      <Button variant="soft" onClick={template}>
        <Download className="size-5" aria-hidden="true" />
        Unduh templat
      </Button>
      <Field label="Berkas Excel">
        <input type="file" accept=".xlsx" onChange={choose} className="h-auto! py-2.5 file:mr-3 file:rounded-tombol file:border-0 file:bg-utama-muda file:px-3 file:py-1.5 file:font-medium file:text-utama-gelap" />
      </Field>
      <Notice>{error}</Notice>
      {preview && (
        <>
          <p className="text-sm font-medium" role="status">
            {good.length} siap disimpan, {preview.length - good.length} salah
          </p>
          <ul className="grid max-h-72 gap-2 overflow-y-auto">
            {preview.map((r) => (
              <li key={r.line} className={`rounded-tombol border p-3 text-sm ${r.error ? 'border-bahaya/40 bg-red-50' : 'border-gray-200'}`}>
                <p className="font-medium break-words">{r.cells.filter((c) => c != null && c !== '').join(' · ')}</p>
                {r.error && (
                  <p className="text-bahaya">
                    Baris {r.line}: {r.error}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <Button onClick={save} busy={busy} disabled={!good.length}>
            Simpan {good.length} baris
          </Button>
        </>
      )}
    </Modal>
  )
}
