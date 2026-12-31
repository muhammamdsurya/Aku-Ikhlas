import { formatRupiah } from '@/lib/format'

const LOOK = {
  group: 'font-semibold text-utama *:pt-4',
  row: '',
  total: 'font-semibold *:border-t *:border-gray-200',
  grand: 'font-bold text-utama-gelap *:border-t-2 *:border-utama',
}

/** Two periods side by side. On phones the amounts go below the name. */
export default function Statement({ statement: s }) {
  const [label, ...periods] = s.columns
  return (
    <section aria-label={s.title} className="rounded-kartu bg-white p-5 shadow-kartu">
      <h2 className="pb-3 text-lg font-semibold">{s.title}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-gray-600 max-sm:grid max-sm:grid-cols-2">
            <th className="pb-2 text-left font-medium max-sm:sr-only">{label}</th>
            {periods.map((p) => (
              <th key={p} className="pb-2 text-right font-medium sm:w-36 sm:pl-3">
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.rows.map((r) => (
            <tr key={r.key} className={`max-sm:grid max-sm:grid-cols-2 ${LOOK[r.kind]}`}>
              <th scope="row" colSpan={r.kind === 'group' ? 3 : undefined} className={`py-2 text-left break-words max-sm:col-span-2 max-sm:pb-0 ${r.kind === 'row' ? 'font-normal' : 'font-[inherit]'}`}>
                {r.cells[0]}
              </th>
              {r.cells.slice(1).map((amount, i) => (
                <td key={i} className={`py-2 text-right whitespace-nowrap tabular-nums max-sm:border-t-0! sm:pl-3 ${i ? 'text-gray-600' : ''}`}>
                  {formatRupiah(amount)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
