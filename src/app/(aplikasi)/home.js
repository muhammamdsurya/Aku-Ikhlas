'use client'
import { ArrowDownLeft, ArrowUpRight, Banknote, ClipboardCheck, DatabaseBackup, FileCheck, HandCoins, Hourglass, ScanSearch, Users } from 'lucide-react'
import Badge from '@/components/badge'
import { Card } from '@/components/detail'
import Link from '@/components/link'
import OfflineDrafts from '@/components/offline-drafts'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { inScope } from '@/lib/access'
import { formatDate, formatDateTime, formatMonth, formatRupiah, monthEnd, today } from '@/lib/format'
import { groupBy } from '@/lib/group'
import { QUEUES, countQueues } from '@/lib/queues'
import { buildReport } from '@/lib/report'
import { rpc } from '@/lib/rpc'
import { ACCOUNT_KIND } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

/** FR-6.1, content per role (8.3). */
export default function Home() {
  const { role, scope } = useSession()
  return role === 'admin' ? <AdminHome /> : <MoneyHome key={`${scope.id}${role}`} />
}

const ICONS = { verify: ScanSearch, check: ClipboardCheck, pay: Banknote, lpj: FileCheck, request: ClipboardCheck, allocation: HandCoins, approve: ClipboardCheck }
const WORKERS = ['staf', 'panitia', 'kepala', 'sekretaris']

function MoneyHome() {
  const { role, scope } = useSession()
  const month = `${today().slice(0, 7)}-01`
  const report = useQuery(() =>
    rpc('laporan_ringkas', {
      dari: month, sampai: monthEnd(month), id_divisi: scope.divisionId ?? null, id_program: scope.programId ?? null,
      id_unit: scope.unitIds?.length === 1 ? scope.unitIds[0] : null,
    }).then((raw) => ({ data: [{ ...buildReport(raw, scope), raw }] }), (error) => ({ error })),
  )
  return (
    <div className="grid grid-cols-1 gap-4">
      <OfflineDrafts />
      <QueryState query={report}>
        {([m]) => {
          const funds = groupBy(m.raw.dana, (f) => (role === 'panitia' ? `${f.jenis_dana}, ${f.program}` : f.jenis_dana))
            .map(([name, rows]) => [name, rows.reduce((sum, f) => sum + f.saldo_akhir, 0)])
            .filter(([, value]) => value)
            .sort((a, b) => b[1] - a[1])
          const total = m.cash ?? funds.reduce((sum, [, value]) => sum + value, 0)
          const divisions = role === 'ketua' && m.sections.find((s) => s.id === 'pemilik')
          return (
            <div className="enter grid items-start gap-4 lg:grid-cols-2">
              <section className="pattern grid gap-5 rounded-kartu p-5 text-white shadow-kartu lg:col-span-2">
                <div>
                  <p className="text-sm font-medium text-white/85">{m.cash === null ? 'Saldo dana' : 'Saldo rekening'}</p>
                  <p className="text-[1.75rem] leading-tight font-bold tracking-tight break-words tabular-nums sm:text-4xl">{formatRupiah(total)}</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
                  <Flow icon={ArrowDownLeft} label="Masuk" value={m.income} />
                  <Flow icon={ArrowUpRight} label="Keluar" value={m.expense} />
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium *:underline *:underline-offset-4">
                  <Link href="/laporan">{formatMonth(month)}</Link>
                  <Link href="/dashboard">Dashboard</Link>
                </div>
              </section>
              <Work />
              {WORKERS.includes(role) && <DueReports />}
              {role === 'bendahara' && <AccountList />}
              {divisions && (
                <Card title="Per divisi">
                  <ul className="-my-2 grid">
                    {divisions.rows.map((r) => (
                      <li key={r.key} className="border-t border-gray-100 first:border-0">
                        <Link href={`/laporan?divisi=${r.owner}`} className="grid min-h-12 gap-1 py-3">
                          <span className="font-medium break-words">{r.cells[0]}</span>
                          <span className="flex flex-wrap justify-between gap-x-4 text-sm font-semibold tabular-nums">
                            <Amount icon={ArrowDownLeft} label="Masuk" value={r.cells[1]} className="text-utama" />
                            <Amount icon={ArrowUpRight} label="Keluar" value={r.cells[2]} className="text-aksen-tombol" />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {funds.length > 0 && role !== 'bendahara' && (
                <Card title={role === 'panitia' ? 'Dana program' : 'Saldo dana'}>
                  <Balances rows={funds} />
                </Card>
              )}
            </div>
          )
        }}
      </QueryState>
    </div>
  )
}

const Amount = ({ icon: Icon, label, value, className }) => (
  <span className={`flex items-center gap-1 whitespace-nowrap ${className}`}>
    <Icon className="size-4" aria-hidden="true" />
    <span className="sr-only">{label}</span>
    {formatRupiah(value)}
  </span>
)

const Flow = ({ icon: Icon, label, value }) => (
  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 rounded-kartu bg-white/12 px-4 py-3">
    <p className="flex items-center gap-1.5 text-sm text-white/90">
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </p>
    <p className="font-bold break-words tabular-nums sm:text-xl">{formatRupiah(value)}</p>
  </div>
)

function Balances({ rows }) {
  const largest = Math.max(...rows.map(([, value]) => Math.abs(value)))
  return (
    <ul className="grid gap-4">
      {rows.map(([name, value]) => (
        <li key={name} className="grid gap-1.5">
          <p className="flex flex-wrap justify-between gap-x-4 text-sm">
            <span className="min-w-0 break-words">{name}</span>
            <b className={`tabular-nums ${value < 0 ? 'text-bahaya' : ''}`}>{formatRupiah(value)}</b>
          </p>
          <span className="h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
            <span className={`block h-full rounded-full ${value < 0 ? 'bg-bahaya' : 'bg-utama'}`} style={{ width: `${(Math.abs(value) / largest) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Queues of the role, and running requests for the people who make them. */
function Work() {
  const session = useSession()
  const { role, scope } = session
  const queues = Object.entries(QUEUES[role] ?? {})
  const counts = useQuery(() => countQueues(session))
  const running = useQuery(async () => {
    if (!WORKERS.includes(role)) return { data: null }
    const { count, error } = await inScope(
      supabase.from('pengajuan').select('id', { count: 'exact', head: true }).in('status', ['menunggu_kepala', 'menunggu_bendahara', 'menunggu_ketua', 'disetujui']),
      scope,
    )
    return { data: count, error }
  })
  const tiles = [
    ...queues.map(([key, [label]], i) => [label, counts.data?.[i], `/antrean?tab=${key}`, ICONS[key]]),
    ...(WORKERS.includes(role) ? [['Pengajuan berjalan', running.data, '/pengajuan?status=open', Hourglass]] : []),
  ]
  if (!tiles.length) return null
  return (
    <ul className={`grid gap-3 lg:col-span-2 ${tiles.length > 1 ? 'grid-cols-2' : ''} ${tiles.length > 2 ? 'lg:grid-cols-4' : ''}`}>
      {tiles.map(([label, count, href, Icon]) => (
        <li key={label} className="relative grid content-start gap-3 rounded-kartu bg-white p-4 shadow-kartu transition-shadow duration-200 hover:shadow-lg">
          <span className={`grid size-11 place-items-center rounded-full ${count ? 'bg-orange-50 text-aksen-tombol' : 'bg-utama-muda text-utama-gelap'}`}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <Link href={href} className="block after:absolute after:inset-0 after:rounded-kartu">
            <span className="block text-2xl leading-none font-bold tabular-nums">{count ?? '-'}</span>
            <span className="mt-1.5 block text-sm font-medium text-gray-600">{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Advances whose LPJ is late or due within a week. */
function DueReports() {
  const { scope } = useSession()
  const week = new Date(Date.parse(today()) + 7 * 86_400_000).toISOString().slice(0, 10)
  const due = useQuery(() =>
    inScope(
      supabase.from('pengajuan').select('id, keperluan, nilai, tenggat_lpj, pemohon:nama_pengguna!id_pemohon(nama)').eq('status', 'dicairkan').lte('tenggat_lpj', week).order('tenggat_lpj').limit(5),
      scope,
    ),
  )
  if (!due.data?.length) return null
  return (
    <Card title="LPJ jatuh tempo">
      <ul className="-my-2 grid">
        {due.data.map((r) => (
          <li key={r.id} className="relative flex items-center justify-between gap-3 border-t border-gray-100 py-3 first:border-0">
            <Link href={`/pengajuan/detail?id=${r.id}`} className="min-w-0 after:absolute after:inset-0">
              <span className="block font-medium break-words">{r.keperluan}</span>
              <span className="block text-sm text-gray-600">{r.pemohon?.nama}</span>
            </Link>
            <span className="shrink-0">
              <Badge tone={r.tenggat_lpj < today() ? 'bad' : 'wait'}>{r.tenggat_lpj < today() ? 'Terlambat' : formatDate(r.tenggat_lpj)}</Badge>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function AccountList() {
  const accounts = useQuery(() => supabase.from('saldo_rekening_kini').select('id, nama, jenis, saldo').eq('aktif', true).order('saldo', { ascending: false }).limit(8))
  if (!accounts.data?.length) return null
  return (
    <section className="grid gap-3 lg:col-span-2">
      <h2 className="flex items-center justify-between px-1">
        <span className="text-lg font-semibold">Rekening</span>
        <Link href="/rekening" className="grid min-h-12 place-items-center font-semibold text-utama">
          Semua
        </Link>
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {accounts.data.map((a) => {
          const Icon = ACCOUNT_KIND[a.jenis][1]
          return (
            <li key={a.id} className="relative flex items-center gap-3 rounded-kartu bg-white p-4 shadow-kartu">
              <Icon className="size-5 shrink-0 text-utama" aria-hidden="true" />
              <Link href={`/rekening/detail?id=${a.id}`} className="min-w-0 after:absolute after:inset-0">
                <span className="block text-sm break-words text-gray-600">{a.nama}</span>
                <span className="block font-bold break-words tabular-nums">{formatRupiah(a.saldo)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const MB = 1024 * 1024
/** Free plan limits of Supabase (4.4) and the warning levels of PRD 7. */
const QUOTAS = [['Basis data', 'basis_data', 500, 400], ['Foto dan berkas', 'berkas', 1024, 800]]

function AdminHome() {
  const status = useQuery(() => rpc('status_sistem').then((s) => ({ data: [s] }), (error) => ({ error })))
  return (
    <QueryState query={status}>
      {([s]) => (
        <div className="enter grid items-start gap-4 sm:grid-cols-2">
          <section className="pattern relative grid gap-4 rounded-kartu p-5 text-white shadow-kartu">
            <Users className="size-7" aria-hidden="true" />
            <Link href="/pengguna" className="after:absolute after:inset-0">
              <span className="block text-4xl font-bold tabular-nums">{s.pengguna_aktif}</span>
              <span className="text-sm font-medium text-white/85">Pengguna aktif</span>
            </Link>
          </section>
          <Card>
            <DatabaseBackup className="size-7 text-utama" aria-hidden="true" />
            <div className="grid justify-items-start gap-2">
              <h2 className="font-semibold">Cadangan malam</h2>
              {s.cadangan ? <Badge tone={s.cadangan.berhasil ? 'good' : 'bad'}>{s.cadangan.berhasil ? 'Berhasil' : 'Gagal'}</Badge> : <Badge tone="muted">Belum ada</Badge>}
              {s.cadangan && <p className="text-sm text-gray-600">{formatDateTime(s.cadangan.pada)}</p>}
            </div>
          </Card>
          <div className="sm:col-span-2">
            <Card title="Kuota">
              {QUOTAS.map(([label, key, limit, warn]) => {
                const used = s[key] / MB
                return (
                  <div key={key} className="grid gap-1.5">
                    <p className="flex justify-between gap-4 text-sm">
                      <span>{label}</span>
                      <b className="tabular-nums">
                        {used.toFixed(0)} / {limit} MB
                      </b>
                    </p>
                    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.round(used)} className="h-2.5 overflow-hidden rounded-full bg-gray-100">
                      <div className={`h-full rounded-full ${used >= warn ? 'bg-bahaya' : 'bg-utama'}`} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
                    </div>
                  </div>
                )
              })}
            </Card>
          </div>
        </div>
      )}
    </QueryState>
  )
}
