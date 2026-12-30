/** Six digits unless told otherwise. Phones offer the code from the notification. */
export default function CodeInput({ className = '', ...props }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      required
      className={`${className} h-16! pl-[calc(0.875rem+0.4em)]! text-center text-3xl! font-semibold tracking-[0.4em] tabular-nums`}
      {...props}
    />
  )
}
