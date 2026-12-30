'use client'
import Link from '@/components/link'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import CodeInput from '@/components/code-input'
import { Button, Field, Notice } from '@/components/form'
import PasswordInput from '@/components/password-input'
import { touch } from '@/lib/idle'
import { authMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'

export default function ResetForm() {
  const router = useRouter()
  const verified = useRef(false)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(event, action) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    const failure = await action(values)
    if (failure) setError(authMessage(failure))
    setBusy(false)
  }

  async function requestCode({ email }) {
    let { error } = await supabase.auth.resetPasswordForEmail(email)
    // The mail function needs longer than Supabase Auth allows when nobody used it for a while
    if (error?.code === 'hook_timeout') ({ error } = await supabase.auth.resetPasswordForEmail(email))
    if (!error) setEmail(email)
    return error
  }

  async function savePassword({ code, password }) {
    // The code works once, so a rejected password must not verify it again.
    if (!verified.current) {
      const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'recovery' })
      if (error) return error
      verified.current = true
    }
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return error
    await supabase.auth.signOut({ scope: 'others' })
    touch()
    router.replace('/')
  }

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Atur kata sandi</h1>
      <Notice>{error}</Notice>
      {email ? (
        <form key="save" onSubmit={(e) => run(e, savePassword)} className="grid gap-5">
          {!error && <Notice tone="info">Jika {email} terdaftar, kodenya sudah dikirim.</Notice>}
          {/* Supabase sets the length of this code, 6 to 10 digits */}
          <Field label="Kode dari email">
            <CodeInput name="code" pattern="[0-9]{6,10}" maxLength={10} />
          </Field>
          <Field label="Kata sandi baru" hint="Minimal 10 karakter">
            <PasswordInput name="password" autoComplete="new-password" minLength={10} required />
          </Field>
          <Button type="submit" busy={busy}>
            Simpan
          </Button>
          <Button variant="plain" onClick={() => setEmail('')}>
            Minta kode baru
          </Button>
        </form>
      ) : (
        <form key="request" onSubmit={(e) => run(e, requestCode)} className="grid gap-5">
          <Field label="Email">
            <input name="email" type="email" autoComplete="username" required />
          </Field>
          <Button type="submit" busy={busy}>
            Kirim kode
          </Button>
        </form>
      )}
      <Link href="/masuk" className="grid min-h-12 place-items-center rounded-tombol font-semibold text-utama hover:bg-utama-muda/50">
        Kembali
      </Link>
    </div>
  )
}
