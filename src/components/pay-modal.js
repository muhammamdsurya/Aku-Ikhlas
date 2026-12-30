'use client'
import { useState } from 'react'
import { Banknote } from 'lucide-react'
import { uploadFiles } from '@/lib/files'
import { formatRupiah, today } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'
import { Button, Field, Modal, Notice } from './form'
import PhotoInput from './photo-input'

/** FR-4.5. Lists the accounts of the owner only (UG-2) with their balance (UG-4). */
export default function PayModal({ request: r, onClose, onSaved }) {
  const separate = r.unit?.pembukuan_terpisah
  const accounts = useQuery(() => {
    const query = supabase.from('saldo_rekening_kini').select('id, nama, jenis, saldo').eq('id_divisi', r.id_divisi).eq('aktif', true).order('nama')
    return separate ? query.eq('id_unit', r.id_unit) : query.is('id_unit', null)
  })
  const payee = useQuery(async () => (r.id_penerima ? supabase.rpc('nomor_rekening_penuh', { id: r.id_penerima }) : { data: '' }))
  const [accountId, setAccountId] = useState('')
  const [files, setFiles] = useState([])
  const [{ busy, error }, run] = useAction()
  const account = accounts.data?.find((a) => a.id === accountId)
  const short = account && account.saldo < r.nilai

  function submit(event) {
    event.preventDefault()
    const tanggal = new FormData(event.currentTarget).get('date')
    run(async () => {
      await uploadFiles('pencairan', r.id, files)
      await rpc('cairkan_pengajuan', { id: r.id, rekening: accountId, tanggal })
      onSaved()
    })
  }
  return (
    <Modal title="Cairkan dana" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <div>
          <p className="text-sm text-gray-600">{r.nama_penerima ?? r.pemohon?.nama}</p>
          <p className="text-2xl font-bold tabular-nums">{formatRupiah(r.nilai)}</p>
          {payee.data && (
            <p className="text-sm font-medium">
              {r.penerima?.nama_bank} <span className="tabular-nums">{payee.data}</span>
            </p>
          )}
        </div>
        <Field label="Dari rekening" hint={short ? `Saldo hanya ${formatRupiah(account.saldo)}` : undefined}>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
            <option value="">Pilih</option>
            {accounts.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nama}, {formatRupiah(a.saldo)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tanggal">
          <input type="date" name="date" defaultValue={today()} max={today()} required className="min-w-0" />
        </Field>
        <PhotoInput label={account?.jenis === 'bank' ? 'Bukti transfer' : 'Bukti (opsional)'} files={files} onChange={setFiles} />
        <Notice>{error || (accounts.error && 'Rekening gagal dimuat. Tutup, lalu coba lagi.')}</Notice>
        <Button needsOnline type="submit" variant="accent" busy={busy} disabled={short}>
          <Banknote className="size-5" aria-hidden="true" />
          Cairkan
        </Button>
      </form>
    </Modal>
  )
}
