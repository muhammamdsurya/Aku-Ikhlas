'use client'
import { useState } from 'react'
import { ChevronRight, Plus, Smartphone } from 'lucide-react'
import { Button, Check, Field, Modal, Notice } from '@/components/form'
import { useSession } from '@/components/session-provider'
import { assignmentLabel } from '@/lib/access'
import { formatDate, today } from '@/lib/format'
import { dbMessage, functionMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'

function period({ mulai, berakhir }) {
  if (berakhir && berakhir < today()) return `Berakhir ${formatDate(berakhir)}`
  if (mulai > today()) return `Mulai ${formatDate(mulai)}`
  return berakhir ? `Sampai ${formatDate(berakhir)}` : `Sejak ${formatDate(mulai)}`
}

export default function UserModal({ user, created, onClose, onSaved, onCreated, onAssignment }) {
  const { user: me } = useSession()
  const self = user?.id === me.id
  const [error, setError] = useState('')
  const [info, setInfo] = useState(created ? 'Tersimpan. Minta pengguna membuka "Lupa sandi?" untuk membuat kata sandi.' : '')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = { nama: form.get('nama').trim(), no_hp: form.get('no_hp').trim() || null }
    setBusy(true)
    setError('')
    setInfo('')
    if (!user) {
      const { data, error } = await supabase.functions.invoke('buat-pengguna', { body: { ...values, email: form.get('email') } })
      if (!error) return onCreated(data.id)
      setError(await functionMessage(error))
    } else {
      if (!self) values.aktif = form.has('aktif')
      const { error } = await supabase.from('pengguna').update(values).eq('id', user.id).select('id').single()
      if (error) setError(dbMessage(error))
      else {
        setInfo('Tersimpan.')
        onSaved()
      }
    }
    setBusy(false)
  }

  async function revokeDevices() {
    if (!confirm(`Cabut semua perangkat ${user.nama}?`)) return
    setError('')
    const { error } = await supabase.rpc('cabut_perangkat', { id_pengguna: user.id })
    if (error) setError(dbMessage(error))
    else setInfo('Perangkat dicabut. OTP diminta lagi saat masuk.')
  }

  return (
    <Modal title={user?.nama ?? 'Tambah pengguna'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Notice>{error}</Notice>
        <Notice tone="info">{info}</Notice>
        <Field label="Nama">
          <input name="nama" defaultValue={user?.nama} autoComplete="off" required />
        </Field>
        <Field label="Email">
          <input name="email" type="email" defaultValue={user?.email} disabled={!!user} autoComplete="off" required />
        </Field>
        <Field label="Nomor HP (opsional)">
          <input name="no_hp" type="tel" defaultValue={user?.no_hp ?? ''} autoComplete="off" />
        </Field>
        {user && <Check name="aktif" label="Akun aktif" defaultChecked={user.aktif} disabled={self} />}
        <Button type="submit" busy={busy}>
          Simpan
        </Button>
      </form>

      {user && (
        <section className="grid gap-3 border-t border-gray-200 pt-4">
          <h3 className="font-semibold">Penugasan</h3>
          <ul className="grid gap-2">
            {user.penugasan.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  disabled={self || a.peran === 'panitia'}
                  onClick={() => onAssignment(a)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-tombol border border-gray-200 px-3.5 py-2 text-left enabled:hover:border-utama"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{assignmentLabel(a)}</span>
                    <span className="block text-sm text-gray-600">{period(a)}</span>
                  </span>
                  {!self && a.peran !== 'panitia' && <ChevronRight className="size-5 shrink-0 text-gray-500" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
          {self ? (
            <Notice tone="info">Penugasan Anda diatur admin lain.</Notice>
          ) : (
            <Button variant="soft" onClick={() => onAssignment({})}>
              <Plus className="size-5" aria-hidden="true" />
              Tambah penugasan
            </Button>
          )}
          <Button variant="danger" onClick={revokeDevices}>
            <Smartphone className="size-5" aria-hidden="true" />
            Cabut perangkat
          </Button>
        </section>
      )}
    </Modal>
  )
}
