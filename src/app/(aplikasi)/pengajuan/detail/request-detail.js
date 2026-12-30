'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { Banknote, FileCheck, Pencil, SearchX, Send, Share2, X } from 'lucide-react'
import Attachments from '@/components/attachments'
import Decide from '@/components/decide'
import { Card, Facts, Hero, Pair } from '@/components/detail'
import { Button, Notice } from '@/components/form'
import FundCheck from '@/components/fund-check'
import PayModal from '@/components/pay-modal'
import QueryState from '@/components/query-state'
import ReasonModal from '@/components/reason-modal'
import { useSession } from '@/components/session-provider'
import { canDecide, ownerLabel } from '@/lib/access'
import { shareFile } from '@/lib/files'
import { formatDate, formatRupiah, today } from '@/lib/format'
import { REQUEST_COLUMNS } from '@/lib/request-query'
import { rpc } from '@/lib/rpc'
import { REQUEST_KIND, requestStatus } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'
import { voucherPdf } from '@/lib/voucher-pdf'
import Timeline from './timeline'

const COLUMNS = `${REQUEST_COLUMNS}, rincian_pengajuan(urutan, uraian, jumlah, harga_satuan, nilai, kategori(nama)),
  lpj!id_pengajuan(id), asal:lpj!id_lpj_asal(id_pengajuan), persetujuan(id, tahap, hasil, catatan, pada, oleh:nama_pengguna!id_pengguna(nama))`

export default function RequestDetail() {
  const id = useIdParam()
  const session = useSession()
  const request = useQuery(
    () => supabase.from('pengajuan').select(COLUMNS).eq('id', id).order('urutan', { referencedTable: 'rincian_pengajuan' }).order('pada', { referencedTable: 'persetujuan' }),
    [id],
  )
  const [{ busy, error }, run] = useAction()
  const [open, setOpen] = useState(null)
  const done = () => {
    request.reload()
    setOpen(null)
  }
  const reason = (name) => async (alasan) => {
    await rpc(name, { id, alasan })
    done()
  }

  return (
    <QueryState query={request} icon={SearchX} empty="Data tidak ditemukan">
      {([r]) => {
        const treasurer = session.roles.includes('bendahara')
        const draft = ['draf', 'dikembalikan'].includes(r.status) && r.id_pemohon === session.user.id
        const waiting = r.status.startsWith('menunggu_')
        return (
          <div className="enter grid gap-4 lg:grid-cols-2 lg:items-start">
            <div className="grid gap-4">
              <Hero icon={REQUEST_KIND[r.jenis][1]} title={r.keperluan} amount={formatRupiah(r.nilai)} status={requestStatus(r, today())} note={r.nomor_bukti} />
              {r.alasan && <Notice>{r.alasan}</Notice>}
              <Notice>{error}</Notice>

              {draft && (
                <Pair>
                  <Link href={`/pengajuan/baru?id=${r.id}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol bg-utama-muda px-5 font-semibold text-utama-gelap">
                    <Pencil className="size-5" aria-hidden="true" />
                    Ubah
                  </Link>
                  <Button
                    variant="accent"
                    busy={busy}
                    onClick={() =>
                      run(async () => {
                        await rpc('ajukan_pengajuan', { id })
                        done()
                      })
                    }
                  >
                    <Send className="size-5" aria-hidden="true" />
                    Kirim
                  </Button>
                </Pair>
              )}
              {canDecide(r, session) && (
                <>
                  <FundCheck request={r} value={r.nilai} />
                  <Decide id={r.id} onDone={done} />
                </>
              )}
              {treasurer && r.status === 'disetujui' && (
                <Button needsOnline variant="accent" onClick={() => setOpen('pay')}>
                  <Banknote className="size-5" aria-hidden="true" />
                  Cairkan
                </Button>
              )}
              {(r.lpj || (r.jenis === 'uang_muka' && r.status === 'dicairkan' && r.id_pemohon === session.user.id)) && (
                <Link href={`/pengajuan/lpj?id=${r.id}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol bg-aksen-tombol px-5 font-semibold text-white">
                  <FileCheck className="size-5" aria-hidden="true" />
                  {r.status === 'dicairkan' && r.id_pemohon === session.user.id ? 'Isi LPJ' : 'Lihat LPJ'}
                </Link>
              )}
              {r.asal && (
                <Link href={`/pengajuan/lpj?id=${r.asal.id_pengajuan}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol bg-utama-muda px-5 font-semibold text-utama-gelap">
                  <FileCheck className="size-5" aria-hidden="true" />
                  Lihat LPJ asal
                </Link>
              )}
              {r.nomor_bukti && (
                <Button busy={busy} onClick={() => run(async () => shareFile(await voucherPdf(r)))}>
                  <Share2 className="size-5" aria-hidden="true" />
                  Bagikan bukti kas
                </Button>
              )}
              {treasurer && r.nomor_bukti && !(r.jenis === 'uang_muka' && r.status === 'selesai') && (
                <Button needsOnline variant="danger" onClick={() => setOpen('unpay')}>
                  <X className="size-5" aria-hidden="true" />
                  Batalkan pencairan
                </Button>
              )}
              {((treasurer && r.status === 'disetujui') || draft) && (
                <Button needsOnline variant="danger" onClick={() => setOpen('drop')}>
                  <X className="size-5" aria-hidden="true" />
                  Batalkan pengajuan
                </Button>
              )}
              <Card title="Persetujuan">
                <Timeline request={r} waiting={waiting} />
              </Card>
            </div>

            <div className="grid gap-4">
              <Card>
                <Facts
                  items={[
                    ['Jenis', REQUEST_KIND[r.jenis][0]],
                    ['Pemohon', r.pemohon?.nama],
                    ['Dibayar ke', r.nama_penerima],
                    ['Rekening penerima', r.penerima?.empat_digit_akhir && `${r.penerima.nama_bank ?? ''} ···· ${r.penerima.empat_digit_akhir}`],
                    ['Divisi', ownerLabel(r.divisi, r.unit)],
                    ['Program', r.program?.nama],
                    ['Jenis dana', r.jenis_dana?.nama],
                    ['Dibutuhkan', formatDate(r.tanggal_dibutuhkan)],
                    ['Kegiatan selesai', r.tanggal_selesai_kegiatan && formatDate(r.tanggal_selesai_kegiatan)],
                    ['Tenggat LPJ', r.tenggat_lpj && formatDate(r.tenggat_lpj)],
                    ['Dicairkan', r.dicairkan_pada && formatDate(r.dicairkan_pada)],
                    ['Dari rekening', r.rekening?.nama],
                  ]}
                />
                <Attachments source="pengajuan" id={r.id} title="Lampiran" />
                {r.nomor_bukti && <Attachments source="pencairan" id={r.id} title="Bukti cair" />}
              </Card>
              <Card title="Rincian">
                <ul className="grid gap-3 text-sm">
                  {r.rincian_pengajuan.map((i) => (
                    <li key={i.urutan} className="flex justify-between gap-4 border-b border-gray-100 pb-3 last:border-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="block font-medium break-words">{i.uraian}</span>
                        <span className="block text-gray-600">
                          {i.jumlah.toLocaleString('id-ID')} x {formatRupiah(i.harga_satuan)} · {i.kategori?.nama}
                        </span>
                      </span>
                      <b className="whitespace-nowrap tabular-nums">{formatRupiah(i.nilai)}</b>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>

            {open === 'pay' && <PayModal request={r} onClose={() => setOpen(null)} onSaved={done} />}
            {open === 'unpay' && <ReasonModal title="Batalkan pencairan" button="Batalkan" action={reason('batalkan_pencairan')} onClose={() => setOpen(null)} />}
            {open === 'drop' && <ReasonModal title="Batalkan pengajuan" button="Batalkan" action={reason('batalkan_pengajuan')} onClose={() => setOpen(null)} />}
          </div>
        )
      }}
    </QueryState>
  )
}
