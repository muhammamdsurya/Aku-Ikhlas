'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Plus, Send, Trash2 } from 'lucide-react'
import Attachments from '@/components/attachments'
import { Card, Pair } from '@/components/detail'
import { Button, Field, MoneyInput, Notice } from '@/components/form'
import { LpjTotals } from '@/components/lpj-review'
import PhotoInput from '@/components/photo-input'
import { uploadFiles } from '@/lib/files'
import { today } from '@/lib/format'
import { categoriesOf, pick } from '@/lib/options'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

const newNote = (n) => ({ key: crypto.randomUUID(), tanggal: today(), uraian: '', id_kategori: '', nilai: null, ...n })

/** FR-4.6 */
export default function LpjForm({ request: r }) {
  const router = useRouter()
  const [notes, setNotes] = useState(() => (r.lpj ? r.lpj.rincian_lpj.sort((a, b) => a.urutan - b.urutan).map(newNote) : [newNote()]))
  const [files, setFiles] = useState([])
  const [{ busy, error }, run] = useAction()
  const list = useQuery(() => supabase.from('kategori').select('id, nama, arah, akun(kelompok)').eq('aktif', true).order('nama'))
  const categories = list.data ? categoriesOf({ categories: list.data }, 'keluar', r.jenis_dana) : []
  const change = (key, patch) => setNotes((old) => old.map((n) => (n.key === key ? { ...n, ...patch } : n)))
  const total = notes.reduce((sum, n) => sum + (n.nilai ?? 0), 0)

  function save(send) {
    run(async () => {
      const id = await rpc('simpan_lpj', {
        id_pengajuan: r.id,
        data: {},
        rincian: notes.map(({ tanggal, uraian, id_kategori, nilai }) => ({ tanggal, uraian, id_kategori: pick(categories, id_kategori) || null, nilai })),
      })
      await uploadFiles('lpj', id, files)
      if (send) await rpc('ajukan_lpj', { id })
      router.push(`/pengajuan/detail?id=${r.id}`)
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(true)
      }}
      className="grid gap-4"
    >
      <Card title="Nota">
        <ul className="grid gap-4">
          {notes.map((n, i) => (
            <li key={n.key}>
              <fieldset className="grid gap-3 rounded-kartu bg-latar p-3">
                <legend className="sr-only">Nota {i + 1}</legend>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Field label="Uraian">
                      <input value={n.uraian} onChange={(e) => change(n.key, { uraian: e.target.value })} required maxLength={120} autoComplete="off" />
                    </Field>
                  </div>
                  {notes.length > 1 && (
                    <Button variant="danger" onClick={() => setNotes(notes.filter((x) => x !== n))} aria-label={`Hapus nota ${i + 1}`} className="px-3.5">
                      <Trash2 className="size-5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <Field label="Nilai">
                  <MoneyInput defaultValue={n.nilai} onValue={(nilai) => change(n.key, { nilai })} required />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Kategori">
                    <select value={pick(categories, n.id_kategori)} onChange={(e) => change(n.key, { id_kategori: e.target.value })} required>
                      <option value="">Pilih</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nama}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Tanggal">
                    <input type="date" value={n.tanggal} onChange={(e) => change(n.key, { tanggal: e.target.value })} max={today()} required className="min-w-0" />
                  </Field>
                </div>
              </fieldset>
            </li>
          ))}
        </ul>
        <Button variant="soft" onClick={() => setNotes([...notes, newNote()])}>
          <Plus className="size-5" aria-hidden="true" />
          Tambah nota
        </Button>
      </Card>
      <Card>
        <LpjTotals advance={r.nilai} total={total} />
        {r.lpj && <Attachments source="lpj" id={r.lpj.id} title="Nota" />}
        <PhotoInput label="Foto nota" files={files} onChange={setFiles} />
      </Card>
      <Notice>{error || (list.error && 'Kategori gagal dimuat. Muat ulang halaman.')}</Notice>
      <Pair>
        <Button variant="soft" disabled={busy} onClick={(e) => e.currentTarget.form.reportValidity() && save(false)}>
          Simpan draf
        </Button>
        <Button type="submit" variant="accent" busy={busy}>
          <Send className="size-5" aria-hidden="true" />
          Kirim
        </Button>
      </Pair>
    </form>
  )
}
