'use client'
import { useState } from 'react'
import { Button, Field, Modal, Notice } from '@/components/form'
import { readSheet } from '@/lib/excel'
import { formatDate, formatRupiah, today } from '@/lib/format'
import { bankLines, guessColumns, parseCsv } from '@/lib/import-bank'
import { rpc } from '@/lib/rpc'
import { useAction } from '@/lib/use-action'

const COLUMNS = [['date', 'Tanggal'], ['note', 'Keterangan'], ['amount', 'Nilai masuk'], ['debit', 'Nilai keluar']]

/** FR-5.4: file, column mapping, preview, then import and automatic matching. `month` gives the year of short dates. */
export default function StatementModal({ accountId, month, onClose, onSaved }) {
  const [rows, setRows] = useState(null)
  const [map, setMap] = useState(null)
  const [problem, setProblem] = useState('')
  const [{ busy, error }, run] = useAction()
  const ready = rows && map.date !== '' && map.amount !== ''
  const lines = ready ? bankLines(rows, map, { year: month.slice(0, 4), today: today() }) : []
  const good = lines.filter((l) => !l.error)

  async function choose(event) {
    const [file] = event.target.files
    setRows(null)
    setProblem('')
    if (!file) return
    try {
      const cells = /\.xlsx$/i.test(file.name) ? await readSheet(file) : parseCsv(await file.text())
      setMap(guessColumns(cells))
      setRows(cells)
    } catch {
      setProblem('Berkas tidak bisa dibaca. Gunakan .csv atau .xlsx.')
    }
  }
  const save = () =>
    run(async () => {
      const baris = good.map(({ tanggal, keterangan, nilai }) => ({ tanggal, keterangan, nilai }))
      const result = await rpc('impor_mutasi_bank', { id_rekening: accountId, baris })
      let paired = 0
      // A closed month refuses matching, its rows were skipped as well
      for (const bulan of new Set(good.map((l) => `${l.tanggal.slice(0, 7)}-01`))) {
        paired += await rpc('cocokkan_mutasi', { id_rekening: accountId, bulan }).catch(() => 0)
      }
      onSaved(`${result.masuk} baris masuk, ${paired} cocok${result.dilewati ? `, ${result.dilewati} dilewati` : ''}`)
    })

  return (
    <Modal title="Impor mutasi bank" onClose={onClose}>
      <Field label="Berkas CSV atau Excel">
        <input type="file" accept=".csv,.xlsx" onChange={choose} className="h-auto! py-2.5 file:mr-3 file:rounded-tombol file:border-0 file:bg-utama-muda file:px-3 file:py-1.5 file:font-medium file:text-utama-gelap" />
      </Field>
      {rows && (
        <div className="grid grid-cols-2 gap-3">
          {COLUMNS.map(([key, label]) => (
            <Field key={key} label={key === 'amount' && map.debit === '' ? 'Nilai' : label}>
              <select value={map[key]} onChange={(e) => setMap({ ...map, [key]: e.target.value === '' ? '' : Number(e.target.value) })}>
                <option value="">{key === 'debit' ? 'Satu kolom' : 'Pilih'}</option>
                {rows[map.header].map((title, i) => (
                  <option key={i} value={i}>
                    {String(title ?? '').trim() || `Kolom ${i + 1}`}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      )}
      {ready && (
        <>
          <p className="text-sm font-medium" role="status">
            {good.length} siap diimpor, {lines.length - good.length} dilewati
          </p>
          <ul className="grid max-h-60 gap-2 overflow-y-auto text-sm">
            {/* Skipped lines first, they need a look */}
            {[...lines.filter((l) => l.error), ...good].slice(0, 50).map((l) => (
              <li key={l.line} className={`flex justify-between gap-3 rounded-tombol border p-3 ${l.error ? 'border-bahaya/40 bg-red-50 text-bahaya' : 'border-gray-200'}`}>
                {l.error ? (
                  `Baris ${l.line}: ${l.error}`
                ) : (
                  <>
                    <span className="min-w-0 break-words">
                      {formatDate(l.tanggal)} <span className="text-gray-600">{l.keterangan}</span>
                    </span>
                    <b className="whitespace-nowrap tabular-nums">{formatRupiah(l.nilai)}</b>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <Notice>{problem || error}</Notice>
      <Button onClick={save} busy={busy} disabled={!good.length}>
        Impor {good.length > 0 && `${good.length} baris`}
      </Button>
    </Modal>
  )
}
