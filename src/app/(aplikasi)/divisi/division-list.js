'use client'
import { useState } from 'react'
import { Building2, Pencil, Plus } from 'lucide-react'
import { Button } from '@/components/form'
import QueryState from '@/components/query-state'
import RecordModal from '@/components/record-modal'
import { divisionCode } from '@/lib/division-code'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

const ACTIVE = { name: 'aktif', label: 'Aktif', type: 'check' }
const NAME = { name: 'nama', label: 'Nama', required: true }
const UNIT = [NAME, { name: 'pembukuan_terpisah', label: 'Rekening dan laporan sendiri', type: 'check', initial: false, fixed: true }, ACTIVE]

export default function DivisionList() {
  const divisions = useQuery(() =>
    supabase
      .from('divisi')
      .select('id, kode, nama, aktif, unit(id, nama, pembukuan_terpisah, aktif)')
      .order('aktif', { ascending: false })
      .order('nama')
      .order('nama', { referencedTable: 'unit' }),
  )
  const [edit, setEdit] = useState(null) // { table, row, divisionId }
  const codes = divisions.data?.map((d) => d.kode) ?? []
  const division = [NAME, { name: 'kode', label: 'Kode otomatis', auto: (values) => divisionCode(values.nama ?? '', codes) }, ACTIVE]

  return (
    <div className="grid gap-4">
      <Button variant="accent" disabled={!divisions.data} onClick={() => setEdit({ table: 'divisi', row: {} })} className="justify-self-end">
        <Plus className="size-5" aria-hidden="true" />
        Tambah divisi
      </Button>
      <QueryState query={divisions} icon={Building2} empty="Belum ada divisi">
        {(rows) => (
          <ul className="enter grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((d) => (
              <li key={d.id} className="grid content-start gap-4 rounded-kartu bg-white p-4 shadow-kartu">
                <button type="button" onClick={() => setEdit({ table: 'divisi', row: d })} className="group flex items-center gap-3 rounded-tombol text-left">
                  <span className={`grid size-12 shrink-0 place-items-center rounded-kartu text-sm font-semibold ${d.aktif ? 'pattern text-white' : 'bg-gray-200 text-gray-700'}`}>
                    {d.kode}
                  </span>
                  <span className="min-w-0 flex-1 font-semibold">
                    {d.nama}
                    {!d.aktif && <span className="block text-sm font-medium text-bahaya">Nonaktif</span>}
                  </span>
                  <Pencil className="size-[18px] shrink-0 text-gray-500 transition-colors group-hover:text-utama" aria-hidden="true" />
                  <span className="sr-only">Ubah divisi</span>
                </button>
                <div className="flex flex-wrap gap-2">
                  {d.unit.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setEdit({ table: 'unit', row: u, divisionId: d.id })}
                      className={`min-h-12 rounded-full px-4 text-left text-sm font-medium transition hover:brightness-95 ${u.aktif ? 'bg-utama-muda text-utama-gelap' : 'bg-gray-100 text-gray-700'}`}
                    >
                      {u.nama}
                      {u.pembukuan_terpisah && ' · buku sendiri'}
                      {!u.aktif && ' · nonaktif'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEdit({ table: 'unit', row: {}, divisionId: d.id })}
                    aria-label={`Tambah unit ${d.nama}`}
                    className="inline-flex min-h-12 items-center gap-1 rounded-full border border-dashed border-utama px-4 text-sm font-medium text-utama hover:bg-utama-muda/50"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Unit
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {edit && (
        <RecordModal
          title={`${edit.row.id ? 'Ubah' : 'Tambah'} ${edit.table}`}
          table={edit.table}
          row={edit.row}
          fields={edit.table === 'unit' ? UNIT : division}
          extra={edit.table === 'unit' ? { id_divisi: edit.divisionId } : undefined}
          onClose={() => setEdit(null)}
          onSaved={() => {
            divisions.reload()
            setEdit(null)
          }}
        />
      )}
    </div>
  )
}
