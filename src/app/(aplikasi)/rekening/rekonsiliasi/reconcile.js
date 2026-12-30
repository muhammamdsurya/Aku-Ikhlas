'use client'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { EyeOff, FileUp, Link2, LockOpen, SearchX, Undo2, WandSparkles } from 'lucide-react'
import Badge from '@/components/badge'
import { Card } from '@/components/detail'
import { Button, Field, MoneyInput, Notice } from '@/components/form'
import Link from '@/components/link'
import MonthPicker from '@/components/month-picker'
import QueryState from '@/components/query-state'
import ReasonModal from '@/components/reason-modal'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { addMonths, formatDate, formatRupiah, today } from '@/lib/format'
import { must, rpc } from '@/lib/rpc'
import { BANK_LINE_STATUS, LEDGER_SOURCE } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'
import MatchModal from './match-modal'
import StatementModal from './statement-modal'

/** One month: draft or closed row, bank lines, ledger rows, closing balance. ponytail: at most 1,000 rows per month (API limit). */
async function loadMonth(id, month) {
  const next = addMonths(month, 1)
  const inMonth = (table, columns) => must(supabase.from(table).select(columns).eq('id_rekening', id).gte('tanggal', month).lt('tanggal', next).order('tanggal').order('dibuat_pada'))
  const [[record], lines, entries, [last]] = await Promise.all([
    must(supabase.from('rekonsiliasi').select('id, saldo_bank, status').eq('id_rekening', id).eq('bulan', month)),
    inMonth('mutasi_bank_impor', 'id, id_rekening, tanggal, keterangan, nilai, status'),
    inMonth('buku_kas', 'id, tanggal, nilai, sumber, keterangan'),
    must(supabase.from('buku_kas').select('saldo').eq('id_rekening', id).lt('tanggal', next).order('tanggal', { ascending: false }).order('dibuat_pada', { ascending: false }).order('id', { ascending: false }).limit(1)),
  ])
  // A ledger row of this month can belong to a bank line a few days later
  const used = await must(
    supabase.from('mutasi_bank_impor').select('id_mutasi_kas').eq('id_rekening', id).not('id_mutasi_kas', 'is', null).gte('tanggal', addMonths(month, -1)).lt('tanggal', addMonths(month, 2)),
  )
  const paired = new Set(used.map((u) => u.id_mutasi_kas))
  return { record, lines, missing: entries.filter((m) => !paired.has(m.id)), balance: last?.saldo ?? 0 }
}

export default function Reconcile() {
  const id = useIdParam()
  const wanted = useSearchParams().get('bulan')
  const lastEnded = addMonths(today(), -1)
  const [month, setMonth] = useState(/^\d{4}-(0[1-9]|1[0-2])$/.test(wanted ?? '') && `${wanted}-01` <= lastEnded ? `${wanted}-01` : lastEnded)
  const account = useQuery(() => supabase.from('rekening').select('id, nama').eq('id', id).eq('jenis', 'bank'), [id])
  return (
    <QueryState query={account} icon={SearchX} empty="Data tidak ditemukan">
      {([a]) => (
        <div className="enter mx-auto grid max-w-3xl gap-4">
          <Link href={`/rekening/detail?id=${a.id}`} className="justify-self-start px-1 font-semibold break-words text-utama underline-offset-4 hover:underline">
            {a.nama}
          </Link>
          <Month key={month} id={a.id} month={month} picker={<MonthPicker value={month} max={lastEnded} onChange={setMonth} />} />
        </div>
      )}
    </QueryState>
  )
}

function Month({ id, month, picker }) {
  const { roles } = useSession()
  const data = useQuery(() => loadMonth(id, month).then((d) => ({ data: [d] }), (error) => ({ error })), [id, month])
  const [open, setOpen] = useState('')
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState('bank')
  const [{ busy, error }, run] = useAction()
  const refresh = (text = '') => {
    setOpen('')
    setMessage(text)
    data.reload()
  }
  return (
    <>
      <Card>
        {picker}
        {data.data && <Totals key={data.data[0].record?.status === 'disahkan'} id={id} month={month} {...data.data[0]} roles={roles} onOpen={() => setOpen('unlock')} onSaved={refresh} />}
      </Card>
      <QueryState query={data}>
        {([{ record, lines, missing }]) => {
          const edit = roles.includes('bendahara') && record?.status !== 'disahkan'
          const loose = lines.filter((l) => l.status === 'belum').length
          return (
            <>
              {edit && (
                <div className={`grid gap-3 *:px-2 ${loose ? 'grid-cols-2' : ''}`}>
                  <Button variant="accent" onClick={() => setOpen('import')}>
                    <FileUp className="size-5" aria-hidden="true" />
                    Impor
                  </Button>
                  {loose > 0 && (
                    <Button
                      variant="soft"
                      busy={busy}
                      onClick={() => run(async () => refresh(`${await rpc('cocokkan_mutasi', { id_rekening: id, bulan: month })} cocok`))}
                    >
                      <WandSparkles className="size-5" aria-hidden="true" />
                      Cocokkan
                    </Button>
                  )}
                </div>
              )}
              <Notice>{error}</Notice>
              <Notice tone="good">{message}</Notice>
              <Tabs label="Mutasi" items={[['bank', 'Dari bank', loose], ['book', 'Belum di bank', missing.length]]} value={tab} onChange={setTab} />
              {tab === 'bank' ? (
                <Lines empty="Belum ada mutasi bank" rows={lines}>
                  {(l) => <BankLine line={l} edit={edit} onMatch={() => setOpen(l)} onSaved={refresh} />}
                </Lines>
              ) : (
                <Lines empty="Semua catatan sudah cocok" rows={missing} />
              )}
              {open === 'import' && <StatementModal accountId={id} month={month} onClose={() => setOpen('')} onSaved={refresh} />}
              {open === 'unlock' && (
                <ReasonModal
                  title="Buka rekonsiliasi"
                  button="Buka"
                  onClose={() => setOpen('')}
                  action={async (alasan) => {
                    await rpc('buka_rekonsiliasi', { id: record.id, alasan })
                    refresh()
                  }}
                />
              )}
              {open.id && <MatchModal line={open} onClose={() => setOpen('')} onSaved={refresh} />}
            </>
          )
        }}
      </QueryState>
    </>
  )
}

function Totals({ id, month, record, balance, roles, onOpen, onSaved }) {
  const [bank, setBank] = useState(record?.saldo_bank ?? null)
  const [{ busy, error }, run] = useAction()
  const closed = record?.status === 'disahkan'
  const difference = bank === null ? null : Math.round((bank - balance) * 100) / 100
  const save = (event) => {
    event.preventDefault()
    run(async () => {
      const saved = await rpc('simpan_rekonsiliasi', { id_rekening: id, bulan: month, saldo_bank: bank })
      if (!difference) await rpc('sahkan_rekonsiliasi', { id: saved })
      onSaved(difference ? 'Tersimpan' : 'Bulan ini sudah disahkan')
    })
  }
  return (
    <form onSubmit={save} className="grid gap-4">
      <dl className="grid gap-3 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-gray-600">Saldo catatan</dt>
          <dd className="text-lg font-bold tabular-nums">{formatRupiah(balance)}</dd>
        </div>
        {(closed || !roles.includes('bendahara')) && record && (
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-gray-600">Saldo bank</dt>
            <dd className="text-lg font-bold tabular-nums">{formatRupiah(record.saldo_bank)}</dd>
          </div>
        )}
      </dl>
      {!closed && roles.includes('bendahara') && (
        <Field label="Saldo akhir di bank">
          <MoneyInput defaultValue={record?.saldo_bank} onValue={setBank} required />
        </Field>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span role="status">
          <Badge tone={closed ? 'good' : difference === 0 ? 'good' : difference === null ? 'muted' : 'wait'}>
            {closed ? 'Disahkan' : difference === null ? 'Belum diisi' : difference === 0 ? 'Cocok' : `Selisih ${formatRupiah(Math.abs(difference))}`}
          </Badge>
        </span>
        {closed && roles.includes('ketua') && (
          <Button needsOnline variant="soft" onClick={onOpen}>
            <LockOpen className="size-5" aria-hidden="true" />
            Buka
          </Button>
        )}
        {!closed && roles.includes('bendahara') && (
          <Button needsOnline type="submit" busy={busy}>
            {difference === 0 ? 'Sahkan' : 'Simpan'}
          </Button>
        )}
      </div>
      <Notice>{error}</Notice>
    </form>
  )
}

function Lines({ rows, empty, children }) {
  if (!rows.length) return <p className="rounded-kartu bg-white p-8 text-center font-medium shadow-kartu">{empty}</p>
  return (
    <ul className="grid gap-3">
      {rows.map((l) => (
        <li key={l.id} className="grid gap-3 rounded-kartu bg-white p-4 shadow-kartu">
          <div className="flex justify-between gap-4">
            <div className="min-w-0">
              <p className="font-medium break-words">{l.keterangan || LEDGER_SOURCE[l.sumber] || 'Tanpa keterangan'}</p>
              <p className="text-sm text-gray-600">{formatDate(l.tanggal)}</p>
            </div>
            <b className={`whitespace-nowrap tabular-nums ${l.nilai > 0 ? 'text-utama' : 'text-bahaya'}`}>
              {l.nilai > 0 && '+'}
              {formatRupiah(l.nilai)}
            </b>
          </div>
          {children?.(l)}
        </li>
      ))}
    </ul>
  )
}

function BankLine({ line, edit, onMatch, onSaved }) {
  const [{ busy, error }, run] = useAction()
  const [tone, label] = BANK_LINE_STATUS[line.status]
  const change = (args) =>
    run(async () => {
      await rpc('cocokkan_manual', { id: line.id, ...args })
      onSaved()
    })
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Badge tone={tone}>{label}</Badge>
      {edit && (
        <div className="flex gap-1 *:px-3">
          {line.status === 'belum' ? (
            <>
              <Button variant="plain" disabled={busy} onClick={() => change({ abaikan: true })}>
                <EyeOff className="size-5" aria-hidden="true" />
                Abaikan
              </Button>
              <Button variant="soft" disabled={busy} onClick={onMatch}>
                <Link2 className="size-5" aria-hidden="true" />
                Pilih
              </Button>
            </>
          ) : (
            <Button variant="plain" busy={busy} onClick={() => change({})}>
              <Undo2 className="size-5" aria-hidden="true" />
              Urungkan
            </Button>
          )}
        </div>
      )}
      <Notice>{error}</Notice>
    </div>
  )
}
