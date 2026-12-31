'use client'
import { BookOpen, FileSpreadsheet, Share2 } from 'lucide-react'
import { Button, Notice } from '@/components/form'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { buildStatements, restrictedFunds, trialBalance } from '@/lib/accounting'
import { formatDate, today } from '@/lib/format'
import { periodKind, periodName, previousRange } from '@/lib/period'
import { saveReportExcel, shareReportPdf } from '@/lib/report-export'
import { rpc } from '@/lib/rpc'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'
import Closing from './closing'
import Statement from './statement'

const NOTES = [
  ['Dasar penyusunan', 'Disajikan dalam rupiah dengan mengacu pada ISAK 335. Uang masuk dan keluar dicatat pada tanggal kasnya. Aset tetap, piutang, utang, dan penyusutan dicatat lewat jurnal penyesuaian.'],
  ['Uang muka kegiatan', 'Uang yang sudah dicairkan dan menunggu LPJ. Menjadi beban setelah LPJ diterima.'],
  ['Donasi barang', 'Dicatat di aplikasi, tetapi nilainya tidak masuk angka laporan ini.'],
]

export default function Statements({ filter, args, owner }) {
  const { user } = useSession()
  const [from, to] = previousRange(filter)
  const [{ busy, error }, run] = useAction()
  const query = useQuery(
    () =>
      Promise.all([
        rpc('laporan_akuntansi', { ...args, banding_dari: from, banding_sampai: to }),
        rpc('laporan_ringkas', args),
        rpc('laporan_ringkas', { ...args, dari: from, sampai: to }),
      ]).then(
        ([raw, plain, earlierPlain]) => {
          const days = [filter.to < today() ? filter.to : today(), to].map(formatDate)
          const model = buildStatements([raw.baris, raw.pembanding], { days, names: [periodName(filter), periodName({ from, to })] })
          return { data: raw.baris.length || raw.pembanding.length ? [{ ...model, raw, funds: restrictedFunds([plain, earlierPlain], days) }] : [] }
        },
        (error) => ({ error }),
      ),
  )
  /** Same figures for PDF and Excel */
  const file = ({ statements, funds, raw }) => {
    const statementSections = [...statements, ...(funds.rows.length ? [funds] : [])].map((s, i) => ({
      ...s, page: i > 0 && i < 4, columns: ['Uraian', ...s.columns.slice(1)], rows: s.rows.map((r) => ({ ...r, strong: r.kind !== 'row' })),
    }))
    const balance = trialBalance(raw).map((r) => ({ cells: [[r.code, r.name].filter(Boolean).join(' '), r.opening, r.debit, r.credit, r.closing] }))
    return {
      name: `Laporan keuangan ${periodName(filter)}`,
      user,
      info: [['Periode', `${formatDate(filter.from)} sampai ${formatDate(filter.to)}`], ['Divisi', owner.division ?? 'Seluruh yayasan'], ['Unit', owner.unit]],
      sections: [...statementSections, { title: 'Neraca saldo, kredit bertanda minus', page: true, columns: ['Akun', 'Awal', 'Debit', 'Kredit', 'Akhir'], rows: balance }],
      notes: NOTES,
      sign: ['Ketua', 'Bendahara', 'Pengawas'],
    }
  }
  return (
    <QueryState query={query} icon={BookOpen} empty="Belum ada transaksi">
      {([m]) => (
        <div className="enter grid items-start gap-4 lg:grid-cols-2">
          {periodKind(filter) === 'year' && filter.to < today() && (
            <div className="lg:col-span-2">
              <Closing year={Number(filter.to.slice(0, 4))} closedUntil={m.raw.ditutup} onDone={query.reload} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 lg:col-span-2">
            <Button busy={busy} onClick={() => run(() => shareReportPdf(file(m)))}>
              {!busy && <Share2 className="size-5" aria-hidden="true" />}
              PDF
            </Button>
            <Button variant="soft" disabled={busy} onClick={() => run(() => saveReportExcel(file(m)))}>
              <FileSpreadsheet className="size-5" aria-hidden="true" />
              Excel
            </Button>
          </div>
          <Notice>{error || (!m.balanced && 'Neraca tidak seimbang. Hubungi admin.')}</Notice>
          {[...m.statements, m.funds].map((s) => s.rows.length > 0 && <Statement key={s.id} statement={s} />)}
        </div>
      )}
    </QueryState>
  )
}
