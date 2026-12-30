'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { Check, Pencil, SearchX, Send, Share2, Tag, Undo2, X } from 'lucide-react'
import Attachments from '@/components/attachments'
import { Card, Facts, Hero, Pair } from '@/components/detail'
import { Button, Notice } from '@/components/form'
import QueryState from '@/components/query-state'
import ReasonModal from '@/components/reason-modal'
import { useSession } from '@/components/session-provider'
import { ownerLabel } from '@/lib/access'
import { shareFile } from '@/lib/files'
import { formatDate, formatRupiah } from '@/lib/format'
import { receiptPdf } from '@/lib/receipt-pdf'
import { rpc } from '@/lib/rpc'
import { PAYMENT, RECEIPT_KIND, donorName, hasDonor, receiptStatus, receiptTitle } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'
import AssignModal from './assign-modal'

const COLUMNS = `id, jenis, tanggal, nilai, cara_bayar, nama_donatur, no_hp_donatur, keterangan, status, nomor_kwitansi, alasan_batal, dibuat_oleh,
  id_divisi, id_unit, id_jenis_dana, divisi(nama), unit(nama), program(nama), jenis_dana(nama), kategori(nama), rekening(nama),
  hitung_kotak_infaq(pecahan, saksi_1, saksi_2), pembuat:nama_pengguna!dibuat_oleh(nama), pemeriksa:nama_pengguna!diverifikasi_oleh(nama)`

export default function ReceiptDetail() {
  const id = useIdParam()
  const { user, roles } = useSession()
  const receipt = useQuery(() => supabase.from('penerimaan').select(COLUMNS).eq('id', id), [id])
  const [{ busy, error }, run] = useAction()
  const [open, setOpen] = useState(null)
  const act = (name, args) =>
    run(async () => {
      await rpc(name, { id, ...args })
      receipt.reload()
    })
  const reason = (name) => async (alasan) => {
    await rpc(name, { id, alasan })
    receipt.reload()
    setOpen(null)
  }

  return (
    <QueryState query={receipt} icon={SearchX} empty="Data tidak ditemukan">
      {([r]) => {
        const treasurer = roles.includes('bendahara')
        const mine = r.status === 'draf' && r.dibuat_oleh === user.id
        const count = r.hitung_kotak_infaq
        return (
          <div className="enter grid gap-4 lg:grid-cols-2 lg:items-start">
            <div className="grid gap-4">
              <Hero icon={RECEIPT_KIND[r.jenis][1]} title={receiptTitle(r)} amount={formatRupiah(r.nilai)} status={receiptStatus(r)} note={r.nomor_kwitansi} />
              {r.alasan_batal && <Notice>{r.alasan_batal}</Notice>}
              <Notice>{error}</Notice>

              {mine && (
                <div className="grid grid-cols-2 gap-3">
                  <Link href={`/penerimaan/baru?id=${r.id}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol bg-utama-muda px-5 font-semibold text-utama-gelap">
                    <Pencil className="size-5" aria-hidden="true" />
                    Ubah
                  </Link>
                  <Button variant="accent" busy={busy} onClick={() => act('ajukan_penerimaan')}>
                    <Send className="size-5" aria-hidden="true" />
                    Kirim
                  </Button>
                </div>
              )}
              {treasurer && r.status === 'menunggu_verifikasi' && (
                <Pair>
                  <Button needsOnline variant="soft" disabled={busy} onClick={() => setOpen('return')}>
                    <Undo2 className="size-5" aria-hidden="true" />
                    Kembalikan
                  </Button>
                  <Button needsOnline busy={busy} onClick={() => act('verifikasi_penerimaan')}>
                    <Check className="size-5" aria-hidden="true" />
                    Verifikasi
                  </Button>
                </Pair>
              )}
              {treasurer && r.jenis === 'belum_teridentifikasi' && !r.id_jenis_dana && r.status === 'terverifikasi' && (
                <Button needsOnline variant="accent" onClick={() => setOpen('assign')}>
                  <Tag className="size-5" aria-hidden="true" />
                  Tetapkan jenis dana
                </Button>
              )}
              {r.nomor_kwitansi && r.jenis !== 'saldo_awal' && (
                <Button busy={busy} onClick={() => run(async () => shareFile(await receiptPdf(r)))}>
                  <Share2 className="size-5" aria-hidden="true" />
                  Bagikan kwitansi
                </Button>
              )}
              {treasurer && r.status === 'terverifikasi' && (
                <Button needsOnline variant="danger" disabled={busy} onClick={() => setOpen('cancel')}>
                  <X className="size-5" aria-hidden="true" />
                  Batalkan
                </Button>
              )}
            </div>

            <div className="grid gap-4">
              <Card>
                <Facts
                  items={[
                    ['Tanggal', formatDate(r.tanggal)],
                    ['Donatur', hasDonor(r) && donorName(r)],
                    ['Nomor HP', r.no_hp_donatur],
                    ['Divisi', ownerLabel(r.divisi, r.unit)],
                    ['Program', r.program?.nama],
                    ['Jenis dana', r.jenis_dana?.nama],
                    ['Cara bayar', PAYMENT[r.cara_bayar]],
                    ['Masuk ke', r.rekening?.nama],
                    ['Saksi', count && [count.saksi_1, count.saksi_2].filter(Boolean).join(', ')],
                    ['Keterangan', r.keterangan],
                    ['Dicatat oleh', r.pembuat?.nama],
                    ['Diverifikasi oleh', r.pemeriksa?.nama],
                  ]}
                />
                <Attachments source="penerimaan" id={r.id} />
              </Card>
              {count && (
                <Card title="Hitungan">
                  <Facts
                    items={Object.entries(count.pecahan)
                      .sort(([a], [b]) => b - a)
                      .map(([note, n]) => [`${formatRupiah(note)} x ${n}`, formatRupiah(note * n)])}
                  />
                </Card>
              )}
            </div>

            {open === 'return' && <ReasonModal title="Kembalikan" button="Kembalikan" action={reason('kembalikan_penerimaan')} onClose={() => setOpen(null)} />}
            {open === 'cancel' && <ReasonModal title="Batalkan uang masuk" button="Batalkan" action={reason('batalkan_penerimaan')} onClose={() => setOpen(null)} />}
            {open === 'assign' && (
              <AssignModal
                receipt={r}
                onClose={() => setOpen(null)}
                onSaved={() => {
                  receipt.reload()
                  setOpen(null)
                }}
              />
            )}
          </div>
        )
      }}
    </QueryState>
  )
}
