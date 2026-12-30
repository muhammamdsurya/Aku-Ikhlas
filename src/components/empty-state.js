export default function EmptyState({ icon: Icon, text = 'Belum ada data', children }) {
  return (
    <section className="enter grid min-h-[52dvh] place-content-center justify-items-center gap-6 rounded-kartu bg-white p-8 shadow-kartu">
      <div className="relative grid size-36 place-items-center">
        <svg viewBox="0 0 144 144" className="absolute inset-0" fill="none" aria-hidden="true">
          <g className="star">
            <path d="M31 31h82v82H31z" fill="var(--utama-muda)" />
            <path d="m72 14 58 58-58 58-58-58z" fill="var(--utama-muda)" />
            <path d="M39 39h66v66H39z" stroke="var(--utama)" strokeOpacity=".35" />
            <path d="M72 25.300 118.700 72 72 118.700 25.300 72z" stroke="var(--utama)" strokeOpacity=".35" />
          </g>
          <circle cx="122" cy="26" r="6" fill="var(--aksen)" />
        </svg>
        <Icon className="relative size-11 text-utama" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <p className="text-lg font-semibold text-balance">{text}</p>
      {children}
    </section>
  )
}
