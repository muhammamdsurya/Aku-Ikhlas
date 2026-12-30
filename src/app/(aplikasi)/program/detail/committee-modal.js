'use client'
import { useState } from 'react'
import { Button, Check, Field, Modal, Notice } from '@/components/form'
import SearchInput from '@/components/search-input'
import { today } from '@/lib/format'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

export default function CommitteeModal({ programId, members, onClose, onSaved }) {
  const people = useQuery(() => supabase.from('nama_pengguna').select('id, nama').order('nama'))
  const [chosen, setChosen] = useState(() => members.map((m) => m.id_pengguna))
  const [search, setSearch] = useState('')
  const [until, setUntil] = useState(members[0]?.berakhir ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const shown = people.data?.filter((p) => p.nama.toLowerCase().includes(search.trim().toLowerCase()))
  const toggle = (id) => setChosen((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]))

  async function save() {
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('atur_panitia', { id_program: programId, daftar_pengguna: chosen, berakhir: until || null })
    if (!error) return onSaved()
    setError(dbMessage(error))
    setBusy(false)
  }

  return (
    <Modal title="Panitia" onClose={onClose}>
      <Notice>{error}</Notice>
      <SearchInput label="Cari nama" value={search} onChange={setSearch} />
      <div className="grid max-h-72 gap-2 overflow-y-auto p-1">
        {shown?.map((p) => (
          <Check key={p.id} label={p.nama} checked={chosen.includes(p.id)} onChange={() => toggle(p.id)} />
        ))}
      </div>
      <Field label="Berakhir (opsional)" hint="Kosong berarti sampai program ditutup.">
        <input type="date" min={today()} value={until} onChange={(e) => setUntil(e.target.value)} />
      </Field>
      <Button onClick={save} busy={busy} disabled={!people.data}>
        Simpan {chosen.length} panitia
      </Button>
    </Modal>
  )
}
