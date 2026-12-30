'use client'
import { formatMonth, formatRupiah } from '@/lib/format'
import { niceTicks } from '@/lib/ticks'

const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 })
const shortMonth = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' })
const FILL = { masuk: 'bg-grafik-masuk', keluar: 'bg-grafik-keluar', saldo: 'bg-grafik-masuk' }
export const LABEL = { masuk: 'Masuk', keluar: 'Keluar', saldo: 'Saldo' }

/**
 * Twelve months with bars side by side, or one line. months: rows of arus_bulanan, `last` is the newest month to draw.
 * Hover, focus or tap picks a month, the parent shows its figures.
 */
export default function MonthChart({ label, months, keys, line, last, active, onPick }) {
  const drawn = months.filter((m) => m.bulan <= last)
  const values = drawn.flatMap((m) => keys.map((k) => m[k]))
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values))
  const [low, high] = [ticks[0], ticks.at(-1)]
  const at = (value) => ((value - low) / (high - low)) * 100
  const points = line && drawn.map((m, i) => `${((i + 0.5) / 12) * 100},${100 - at(m[keys[0]])}`)

  return (
    <div role="group" aria-label={label} className="grid h-60 grid-cols-[auto_1fr] grid-rows-[1fr_1.5rem] gap-x-2 pt-2 lg:h-72">
      <div className="relative w-12 text-right text-xs text-gray-600 tabular-nums" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${at(t)}%` }}>
            {compact.format(t)}
          </span>
        ))}
      </div>
      <div className="relative row-span-2 grid grid-rows-subgrid">
        <div className="relative" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? 'border-gray-400' : 'border-gray-200'}`} style={{ bottom: `${at(t)}%` }} />
          ))}
          {line && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible text-grafik-masuk">
              <polygon points={`${50 / 12},${100 - at(0)} ${points.join(' ')} ${((drawn.length - 0.5) / 12) * 100},${100 - at(0)}`} fill="currentColor" opacity="0.1" />
              <polyline points={points.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
        </div>
        <div className="absolute inset-0 grid grid-cols-12 grid-rows-[1fr_1.5rem]">
          {months.map((m) => {
            const future = m.bulan > last
            const picked = m.bulan === active
            const pick = () => onPick(m.bulan)
            return (
              <button
                key={m.bulan}
                type="button"
                disabled={future}
                onPointerEnter={(e) => e.pointerType === 'mouse' && pick()}
                onFocus={pick}
                onClick={pick}
                aria-pressed={picked}
                aria-label={`${formatMonth(m.bulan)}: ${keys.map((k) => `${LABEL[k]} ${formatRupiah(m[k])}`).join(', ')}`}
                className={`row-span-2 grid grid-rows-subgrid rounded-tombol transition-colors ${picked ? 'bg-utama-gelap/8' : ''}`}
              >
                <span className="relative flex h-full justify-center gap-0.5 px-[8%]">
                  {!future &&
                    keys.map((k) =>
                      line ? (
                        picked && <span key={k} className={`absolute left-1/2 size-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white ${FILL[k]}`} style={{ bottom: `${at(m[k])}%` }} />
                      ) : (
                        <span key={k} className="relative w-full max-w-6">
                          <span
                            className={`absolute inset-x-0 ${m[k] < 0 ? 'rounded-b' : 'rounded-t'} ${FILL[k]}`}
                            style={{ bottom: `${at(Math.min(m[k], 0))}%`, height: `${at(Math.abs(m[k])) - at(0)}%` }}
                          />
                        </span>
                      ),
                    )}
                </span>
                <span className={`self-center text-center text-xs ${picked ? 'font-semibold text-utama-gelap' : 'text-gray-600'}`}>
                  <span className="sm:hidden">{shortMonth.format(new Date(m.bulan))[0]}</span>
                  <span className="max-sm:hidden">{shortMonth.format(new Date(m.bulan))}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export const Key = ({ name }) => <span className={`inline-block size-2.5 shrink-0 rounded-[3px] ${FILL[name]}`} aria-hidden="true" />
