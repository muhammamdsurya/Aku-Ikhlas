/** One choice out of a few, shown at once. Items: [value, label, Icon?]. */
export default function Choice({ label, name, items, value, onChange, columns = 'grid-cols-3' }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className={`grid gap-2 ${columns}`}>
        {items.map(([key, text, Icon]) => (
          <label
            key={key}
            className={`flex cursor-pointer items-center justify-center rounded-tombol border border-gray-300 bg-white px-2 text-center text-sm font-medium transition-colors duration-200 hover:border-utama has-checked:border-utama has-checked:bg-utama has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-aksen ${Icon ? 'min-h-20 flex-col gap-1.5 py-2' : 'min-h-12'}`}
          >
            <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} className="sr-only" />
            {Icon && <Icon className="size-6" aria-hidden="true" />}
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
