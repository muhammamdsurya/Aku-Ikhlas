'use client'
import { useState } from 'react'
import { Button, Field, Modal, MoneyInput, Notice } from '@/components/form'
import { formatRupiah } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

/** FR-5.5. The function compares with the balance at that moment. */
export default function CountModal({ account, onClose, onSaved }) {
  const funds = useQuery(() => supabase.from('jenis_dana').select('id, nama').eq('aktif', true).eq('wajib_program', false).order('nama'))
  const [counted, setCounted] = useState(null)
  const [{ busy, error }, run] = useAction()
  const difference = counted === null ? 0 : Math.round((counted - account.saldo) * 100) / 100

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    run(async () => {
      await rpc('simpan_hitung_kas', { data: { id_rekening: account.id, saldo_fisik: counted, id_jenis_dana: form.get('fund'), penjelasan: form.get('note') } })
      onSaved()
    })
  }
  return (
    <Modal title="Hitung kas" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <div>
          <p className="text-sm text-gray-600">Saldo catatan</p>
          <p className="text-2xl font-bold tabular-nums">{formatRupiah(account.saldo)}</p>
        </div>
        <Field label="Uang yang ada">
          <MoneyInput onValue={setCounted} required />
        </Field>
        {counted !== null && (
          <p role="status" className={`rounded-tombol p-3 text-sm font-medium ${difference ? 'bg-orange-50 text-aksen-tombol' : 'bg-utama-muda/60 text-utama-gelap'}`}>
            {difference ? `${difference < 0 ? 'Kurang' : 'Lebih'} ${formatRupiah(Math.abs(difference))}` : 'Cocok'}
          </p>
        )}
        {difference !== 0 && (
          <>
            <Field label="Masuk ke jenis dana">
              <select name="fund" required>
                <option value="">Pilih</option>
                {funds.data?.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nama}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Penjelasan">
              <input name="note" required maxLength={200} autoComplete="off" />
            </Field>
          </>
        )}
        <Notice>{error}</Notice>
        <Button type="submit" busy={busy}>
          Simpan
        </Button>
      </form>
    </Modal>
  )
}
