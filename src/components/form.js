'use client'
import { cloneElement, useEffect, useId, useRef } from 'react'
import { CircleAlert, LoaderCircle, X } from 'lucide-react'
import { maskMoney, parseMoney } from '@/lib/format'
import { useOnline } from '@/lib/online'

export const inputClass =
  'h-12 w-full rounded-tombol border border-gray-400 bg-white px-3.5 text-base transition-colors focus:border-utama disabled:border-gray-200 disabled:bg-gray-100'

export function Field({ label, hint, children }) {
  const id = useId()
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {cloneElement(children, { id, className: `${inputClass} ${children.props.className ?? ''}`, 'aria-describedby': hint && `${id}h` })}
      {hint && (
        <p id={`${id}h`} className="text-sm text-gray-600">
          {hint}
        </p>
      )}
    </div>
  )
}

/** Groups thousands while typing (UI-5). Read it with parseMoney. */
export function MoneyInput({ defaultValue, onValue, className = '', ...props }) {
  function format({ target }) {
    const fromEnd = target.value.length - target.selectionStart
    target.value = maskMoney(target.value)
    const caret = Math.max(0, target.value.length - fromEnd)
    target.setSelectionRange(caret, caret)
    onValue?.(parseMoney(target.value))
  }
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-gray-600">Rp</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={maskMoney(String(defaultValue ?? '').replace('.', ','))}
        onInput={format}
        className={`${className} pl-11 tabular-nums`}
        {...props}
      />
    </div>
  )
}

export function Check({ label, ...props }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-tombol border border-gray-200 px-3.5 text-sm font-medium has-disabled:cursor-default has-disabled:text-gray-600">
      {label}
      <input type="checkbox" className="size-6 shrink-0 accent-utama" {...props} />
    </label>
  )
}

const VARIANTS = {
  primary: 'bg-utama text-white hover:bg-utama-gelap',
  accent: 'bg-aksen-tombol text-white hover:brightness-110',
  soft: 'bg-utama-muda text-utama-gelap hover:brightness-95',
  plain: 'text-utama hover:bg-utama-muda/50',
  danger: 'text-bahaya hover:bg-red-50',
}
/** needsOnline: approvals, verification and payouts wait for the internet (PW-4). */
export function Button({ variant = 'primary', busy = false, disabled, needsOnline = false, className = '', children, ...props }) {
  const online = useOnline()
  return (
    <button
      type="button"
      disabled={busy || disabled || (needsOnline && !online)}
      aria-busy={busy}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol px-5 font-semibold transition duration-200 active:scale-[0.98] disabled:opacity-60 [&>svg]:shrink-0 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {busy && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  )
}

export function Notice({ tone = 'error', children }) {
  if (!children) return null
  const error = tone === 'error'
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-tombol p-3 text-sm font-medium ${error ? 'bg-red-50 text-bahaya' : 'bg-utama-muda text-utama-gelap'}`}
    >
      <CircleAlert className="mt-px size-[18px] shrink-0" aria-hidden="true" />
      {children}
    </p>
  )
}

/** Bottom sheet on phones, centered dialog from 640 px. Mount it to open it. */
export function Modal({ title, onClose, children }) {
  const ref = useRef(null)
  const id = useId()
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal()
  }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={id} className="modal">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-white py-3 pr-2 pl-5">
        <h2 id={id} className="min-w-0 truncate text-lg font-semibold">
          {title}
        </h2>
        <button type="button" onClick={() => ref.current.close()} aria-label="Tutup" className="grid size-12 shrink-0 place-items-center rounded-full hover:bg-gray-100">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="grid gap-4 px-5 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  )
}
