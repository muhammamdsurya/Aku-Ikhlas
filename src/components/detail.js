import Badge from './badge'

export const Card = ({ title, children }) => (
  <section className="grid content-start gap-4 rounded-kartu bg-white p-5 shadow-kartu">
    {title && <h2 className="text-lg font-semibold">{title}</h2>}
    {children}
  </section>
)

/** Secondary and main button side by side, also at 360 px. */
export const Pair = ({ children }) => <div className="grid grid-cols-[auto_1fr] gap-3 *:px-3">{children}</div>

/** Amount and status on top of a detail page. */
export function Hero({ icon: Icon, title, amount, status, note }) {
  return (
    <section className="pattern grid gap-5 rounded-kartu p-5 text-white shadow-kartu">
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/15">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <Badge tone={status[0]}>{status[1]}</Badge>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium break-words text-white/85">{title}</p>
        <p className="text-[1.75rem] leading-tight font-bold tracking-tight break-words tabular-nums sm:text-4xl">{amount}</p>
        {note && <p className="mt-1 text-sm text-white/85">{note}</p>}
      </div>
    </section>
  )
}

/** [[label, value], ...]. Empty values are left out. */
export function Facts({ items }) {
  return (
    <dl className="grid gap-3 text-sm">
      {items
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="shrink-0 text-gray-600">{label}</dt>
            <dd className="min-w-0 text-right font-semibold break-words">{value}</dd>
          </div>
        ))}
    </dl>
  )
}
