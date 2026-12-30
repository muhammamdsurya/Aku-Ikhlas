'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { ArrowLeftRight, Calculator, ListChecks, SearchX } from 'lucide-react'
import { Card, Facts, Hero } from '@/components/detail'
import { Button } from '@/components/form'
import Pager, { PAGE, pageRange } from '@/components/pager'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah } from '@/lib/format'
import { sourceHref, withRequests } from '@/lib/ledger'
import { ACCOUNT_KIND, LEDGER_SOURCE } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'
import MoveModal from '../move-modal'
import CountModal from './count-modal'

const linkClass = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol bg-utama-muda px-4 font-semibold text-utama-gelap transition hover:brightness-95'

export default function AccountDetail() {
  const id = useIdParam()
  const { roles } = useSession()
  const [open, setOpen] = useState('')
  const [version, setVersion] = useState(0)
  const account = useQuery(() => supabase.from('saldo_rekening_kini').select('*, divisi(nama), unit(nama)').eq('id', id), [id, version])
  const count = useQuery(() => supabase.from('hitung_kas').select('tanggal, selisih, penjelasan').eq('id_rekening', id).order('dibuat_pada', { ascending: false }).limit(1), [id, version])
  const saved = () => {
    setOpen('')
    setVersion((n) => n + 1)
  }
  return (
    <QueryState query={account} icon={SearchX} empty="Data tidak ditemukan">
      {([a]) => {
        const [kind, Icon] = ACCOUNT_KIND[a.jenis]
        const manage = roles.includes('bendahara') && a.aktif
        const refill = a.jenis === 'kas_kecil' && a.pagu > a.saldo ? a.pagu - a.saldo : 0
        const last = count.data?.[0]
        return (
          <div className="enter grid items-start gap-4 lg:grid-cols-[1fr_2fr]">
            <div className="grid gap-4">
              <Hero icon={Icon} title={a.nama} amount={formatRupiah(a.saldo)} status={a.aktif ? ['good', kind] : ['bad', 'Nonaktif']} note={[a.nama_bank, a.nomor].filter(Boolean).join(' ')} />
              <div className="grid gap-3">
                {manage && (
                  <Button variant="accent" onClick={() => setOpen('move')}>
                    <ArrowLeftRight className="size-5" aria-hidden="true" />
                    {refill ? `Isi ulang ${formatRupiah(refill)}` : 'Pindah kas'}
                  </Button>
                )}
                {manage && a.jenis !== 'bank' && (
                  <Button variant="soft" onClick={() => setOpen('count')}>
                    <Calculator className="size-5" aria-hidden="true" />
                    Hitung kas
                  </Button>
                )}
                {a.jenis === 'bank' && (
                  <Link href={`/rekening/rekonsiliasi?id=${a.id}`} className={linkClass}>
                    <ListChecks className="size-5" aria-hidden="true" />
                    Rekonsiliasi
                  </Link>
                )}
              </div>
              <Card>
                {a.pagu > 0 && (
                  <div
                    role="meter"
                    aria-label="Sisa kas kecil"
                    aria-valuemin={0}
                    aria-valuemax={a.pagu}
                    aria-valuenow={a.saldo}
                    className="h-3 overflow-hidden rounded-full bg-gray-100"
                  >
                    <div className="h-full rounded-full bg-utama" style={{ width: `${Math.min(100, (a.saldo / a.pagu) * 100)}%` }} />
                  </div>
                )}
                <Facts
                  items={[
                    ['Pemilik', ownerLabel(a.divisi, a.unit)],
                    ['Pagu', a.pagu && formatRupiah(a.pagu)],
                    ['Sisa', a.pagu && formatRupiah(a.saldo)],
                    ['Penanggung jawab', a.penanggung_jawab],
                    ['Terakhir dihitung', last && formatDate(last.tanggal)],
                    ['Selisih', last?.selisih ? `${formatRupiah(last.selisih)}, ${last.penjelasan}` : null],
                  ]}
                />
              </Card>
            </div>
            <Ledger key={version} id={id} />
            {open === 'move' && <MoveModal {...(refill ? { to: a.id, amount: refill } : { from: a.id })} onClose={() => setOpen('')} onSaved={saved} />}
            {open === 'count' && <CountModal account={a} onClose={() => setOpen('')} onSaved={saved} />}
          </div>
        )
      }}
    </QueryState>
  )
}

/** FR-5.1 */
function Ledger({ id }) {
  const [page, setPage] = useState(0)
  const entries = useQuery(
    () =>
      pageRange(
        supabase
          .from('buku_kas')
          .select('id, tanggal, nilai, saldo, sumber, id_sumber, keterangan')
          .eq('id_rekening', id)
          .order('tanggal', { ascending: false })
          .order('dibuat_pada', { ascending: false })
          .order('id', { ascending: false }),
        page,
      ).then(withRequests),
    [id, page],
  )
  return (
    <div className="grid gap-4">
      <QueryState query={entries} icon={ArrowLeftRight} empty="Belum ada mutasi">
        {(rows) => (
          <>
            <table className="data money enter">
              <thead>
                <tr>
                  <th>Mutasi</th>
                  <th className="text-right!">Nilai</th>
                  <th className="text-right!">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PAGE).map((m) => {
                  const title = (
                    <>
                      <span className="block font-semibold break-words">{m.keterangan ?? LEDGER_SOURCE[m.sumber]}</span>
                      <span className="block text-sm text-gray-600">
                        {formatDate(m.tanggal)} · {LEDGER_SOURCE[m.sumber]}
                      </span>
                    </>
                  )
                  return (
                    <tr key={m.id}>
                      <td>
                        {sourceHref(m) ? (
                          <Link href={sourceHref(m)} className="block after:absolute after:inset-0">
                            {title}
                          </Link>
                        ) : (
                          title
                        )}
                      </td>
                      <td className={`text-right font-bold whitespace-nowrap tabular-nums ${m.nilai > 0 ? 'text-utama' : 'text-bahaya'}`}>
                        {m.nilai > 0 && '+'}
                        {formatRupiah(m.nilai)}
                      </td>
                      <td className="text-sm whitespace-nowrap text-gray-600 tabular-nums max-lg:col-span-2 max-lg:border-t max-lg:border-gray-100 max-lg:pt-2 lg:text-right">
                        <span className="lg:sr-only">Saldo </span>
                        {formatRupiah(m.saldo)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <Pager page={page} rows={rows} onChange={setPage} />
          </>
        )}
      </QueryState>
    </div>
  )
}
