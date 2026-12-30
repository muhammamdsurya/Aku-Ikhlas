'use client'
import { useState } from 'react'
import { Button, Field, Modal, Notice } from '@/components/form'
import OwnerFields from '@/components/owner-fields'
import { categoriesOf, loadOptions, pick } from '@/lib/options'
import { rpc } from '@/lib/rpc'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

/** Gives unidentified money its fund (6.4 tetapkan_penerimaan). */
export default function AssignModal({ receipt, onClose, onSaved }) {
  const scope = { divisionId: receipt.id_divisi, unitIds: [receipt.id_unit] }
  const options = useQuery(() => loadOptions(scope).then((data) => ({ data }), (error) => ({ error })))
  const [values, setValues] = useState({ id_divisi: receipt.id_divisi, id_unit: receipt.id_unit ?? '', id_program: '', id_jenis_dana: '', id_kategori: '' })
  const [{ busy, error }, run] = useAction()
  const set = (patch) => setValues((old) => ({ ...old, ...patch }))
  const fund = options.data?.funds.find((f) => f.id === values.id_jenis_dana)
  const categories = options.data ? categoriesOf(options.data, 'masuk', fund) : []
  const category = pick(categories, values.id_kategori)

  function submit(event) {
    event.preventDefault()
    run(async () => {
      await rpc('tetapkan_penerimaan', { id: receipt.id, jenis_dana: values.id_jenis_dana, kategori: category, program: values.id_program || null })
      onSaved()
    })
  }
  return (
    <Modal title="Tetapkan jenis dana" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Notice>{error || (options.error && 'Data gagal dimuat. Tutup, lalu coba lagi.')}</Notice>
        {options.data && <OwnerFields options={options.data} scope={scope} values={values} set={set} />}
        <Field label="Kategori">
          <select value={category} onChange={(e) => set({ id_kategori: e.target.value })} required>
            <option value="">Pilih</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nama}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" busy={busy} disabled={!options.data}>
          Simpan
        </Button>
      </form>
    </Modal>
  )
}
