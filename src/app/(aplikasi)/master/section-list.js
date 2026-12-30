'use client'
import { useState } from 'react'
import { FileSpreadsheet, Plus, Search, Settings2 } from 'lucide-react'
import Badge from '@/components/badge'
import EmptyState from '@/components/empty-state'
import { Button } from '@/components/form'
import QueryState from '@/components/query-state'
import RecordModal from '@/components/record-modal'
import SearchInput from '@/components/search-input'
import { ownerLabel } from '@/lib/access'
import { IMPORTS } from '@/lib/import-master'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import ImportModal from './import-modal'
import { SECTIONS } from './sections'

const active = (query) => query.eq('aktif', true)

async function loadLists() {
  const [accounts, divisions, people] = await Promise.all([
    active(supabase.from('akun').select('id, kode, nama')).order('kode'),
    active(supabase.from('divisi').select('id, nama, unit(id, nama, aktif, pembukuan_terpisah)')).order('nama'),
    supabase.from('nama_pengguna').select('id, nama').order('nama'),
  ])
  const error = accounts.error ?? divisions.error ?? people.error
  if (error) return { error }
  return {
    data: {
      accounts: accounts.data.map((a) => [a.id, `${a.kode} ${a.nama}`]),
      accountIds: Object.fromEntries(accounts.data.map((a) => [a.kode, a.id])),
      // UG-2: a division, or a unit with its own books
      owners: divisions.data.flatMap((d) => [
        [`${d.id}/`, d.nama],
        ...d.unit.filter((u) => u.aktif && u.pembukuan_terpisah).map((u) => [`${d.id}/${u.id}`, ownerLabel(d, u)]),
      ]),
      people: people.data.map((p) => [p.id, p.nama]),
    },
  }
}

export default function SectionList({ table }) {
  const section = SECTIONS[table]
  const rows = useQuery(() =>
    section.order.reduce((q, column) => q.order(column), supabase.from(table).select(section.select).order('aktif', { ascending: false })),
  )
  const lists = useQuery(loadLists)
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState(null)
  const [importing, setImporting] = useState(false)

  async function open(row) {
    if (table !== 'penerima_pembayaran') return setEdit(row)
    const { data } = await supabase.rpc('nomor_rekening_penuh', { id: row.id }) // AK-7
    setEdit({ ...row, nomor_rekening: data })
  }
  const done = () => {
    rows.reload()
    setEdit(null)
    setImporting(false)
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-3">
        <SearchInput label={`Cari ${section.label.toLowerCase()}`} value={search} onChange={setSearch} />
        {IMPORTS[table] && (
          <Button variant="soft" onClick={() => setImporting(true)} disabled={!lists.data || !rows.data} aria-label="Impor Excel" className="px-4 lg:ml-auto">
            <FileSpreadsheet className="size-5" aria-hidden="true" />
            <span className="max-sm:sr-only">Impor</span>
          </Button>
        )}
        <Button variant="accent" onClick={() => setEdit({})} disabled={!lists.data} className={IMPORTS[table] ? '' : 'lg:ml-auto'}>
          <Plus className="size-5" aria-hidden="true" />
          Tambah
        </Button>
      </div>

      <QueryState query={rows} icon={Settings2}>
        {(all) => {
          const shown = all.filter((r) => `${r.nama} ${r.kode ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()))
          if (!shown.length) return <EmptyState icon={Search} text="Tidak ditemukan" />
          return (
            <table className="data enter">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Keterangan</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button type="button" onClick={() => open(r)} disabled={!lists.data} className="w-full text-left font-semibold after:absolute after:inset-0">
                        {r.nama}
                      </button>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-2">
                        {section.badges(r).filter(Boolean).map((b) => (
                          <Badge key={b} tone="muted">
                            {b}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className={r.aktif ? 'max-lg:hidden' : ''}>
                      <Badge tone={r.aktif ? 'good' : 'bad'}>{r.aktif ? 'Aktif' : 'Nonaktif'}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }}
      </QueryState>

      {edit && (
        <RecordModal
          title={`${edit.id ? 'Ubah' : 'Tambah'} ${section.label.toLowerCase()}`}
          table={table}
          row={edit}
          fields={section.fields(lists.data)}
          onClose={() => setEdit(null)}
          onSaved={done}
        />
      )}
      {importing && <ImportModal table={table} rows={rows.data} accounts={lists.data.accountIds} onClose={() => setImporting(false)} onSaved={done} />}
    </div>
  )
}
