/** Filter pills. Wraps on phones, so nothing scrolls sideways (UI-1). */
export default function Tabs({ label, items, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {items.map(([key, text, count]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-gray-700 shadow-kartu transition-colors duration-200 hover:bg-utama-muda/60 aria-pressed:bg-utama aria-pressed:text-white"
        >
          {text}
          {count > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-aksen px-1.5 text-xs font-bold text-teks">{count}</span>}
        </button>
      ))}
    </div>
  )
}
