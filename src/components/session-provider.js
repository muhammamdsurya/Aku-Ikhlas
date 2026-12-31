'use client'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { isCurrent, resolveScopes } from '@/lib/access'
import { today } from '@/lib/format'
import { isIdle, touch } from '@/lib/idle'
import { forget, recall, store } from '@/lib/offline-cache'
import { claimPush, turnOffPush } from '@/lib/push'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { Button } from './form'

const SessionContext = createContext(null)
export const useSession = () => useContext(SessionContext)

const SCOPE_KEY = 'active_scope'
export const DEVICE_KEY = 'device_token'
export const COMPACT_KEY = 'compact_menu'
export const SIGNED_IN_KEY = 'signed_in' // set by the login form, until the sign-in is on record

/** Offline the server cannot be told, so the session is removed from this device only. */
async function endSession() {
  forget()
  if (navigator.onLine && !(await supabase.auth.signOut({ scope: 'local' })).error) return
  localStorage.removeItem(supabase.auth.storageKey)
  location.replace('/masuk')
}

const isOffline = (error) => !navigator.onLine || isAuthRetryableFetchError(error) || error?.code === ''
/** Who was signed in on this device, checked while online. */
function savedProfile() {
  const session = JSON.parse(localStorage.getItem(supabase.auth.storageKey))
  const saved = recall('profile')
  return saved && saved.user.id === session?.user?.id ? saved : null
}

/** PW-5: clears all local data except the verified device token. */
export async function signOut() {
  // Clear first: ending the session waits for the server.
  const keep = [DEVICE_KEY, COMPACT_KEY, supabase.auth.storageKey]
  Object.keys(localStorage).forEach((key) => keep.includes(key) || localStorage.removeItem(key))
  sessionStorage.clear()
  await turnOffPush().catch(() => {}) // needs the session
  await endSession()
}

/** After the first valid session of a sign-in, OTP included (FR-7.2). Never blocks the app. */
function recordSignIn() {
  if (!sessionStorage.getItem(SIGNED_IN_KEY)) return
  sessionStorage.removeItem(SIGNED_IN_KEY)
  rpc('catat_kejadian', { tindakan: 'masuk' }).catch(() => sessionStorage.setItem(SIGNED_IN_KEY, '1'))
  claimPush().catch(() => {})
}

async function load() {
  if (isIdle()) await endSession()
  if (!navigator.onLine && savedProfile()) return savedProfile()
  try {
    const next = await fetchProfile()
    if (next.user) store('profile', next)
    else forget()
    return next
  } catch (error) {
    if (isOffline(error) && savedProfile()) return savedProfile()
    throw error
  }
}

async function fetchProfile() {
  const { data, error } = await supabase.auth.getSession()
  if (!data.session) {
    if (isAuthRetryableFetchError(error)) throw error
    return { redirect: '/masuk' }
  }

  const valid = await supabase.rpc('sesi_sah')
  if (valid.error) throw valid.error
  if (!valid.data) return { redirect: '/masuk/otp' }
  recordSignIn()

  const [user, secretariat] = await Promise.all([
    supabase
      .from('pengguna')
      .select('id, nama, email, penugasan(peran, mulai, berakhir, divisi(id, nama), unit(id, nama), program(id, nama, id_divisi, id_unit))')
      .eq('id', data.session.user.id)
      .single(),
    supabase.from('divisi').select('id, nama').eq('kode', 'UMU').maybeSingle(),
  ])
  if (user.error ?? secretariat.error) throw user.error ?? secretariat.error
  const { penugasan, ...profile } = user.data
  return { user: profile, scopes: resolveScopes(penugasan.filter((a) => isCurrent(a, today())), secretariat.data) }
}

export default function SessionProvider({ children }) {
  const router = useRouter()
  const [state, setState] = useState({})
  const [scopeId, setScopeId] = useState(null)

  const refresh = useCallback(
    () =>
      load().then(
        (next) => {
          if (next.redirect) return router.replace(next.redirect)
          touch()
          setScopeId((id) => id ?? localStorage.getItem(SCOPE_KEY))
          setState(next)
        },
        () => setState((old) => (old.user ? old : { failed: true })),
      ),
    [router],
  )

  useEffect(() => {
    refresh()
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return
      forget()
      router.replace('/masuk')
    })

    let last = 0
    const onActivity = () => {
      if (Date.now() - last < 5000) return
      if (isIdle()) return endSession()
      last = Date.now()
      touch()
    }
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove']
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(() => isIdle() && endSession(), 15_000)
    return () => {
      data.subscription.unsubscribe()
      events.forEach((e) => window.removeEventListener(e, onActivity))
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(timer)
    }
  }, [refresh, router])

  const value = useMemo(() => {
    if (!state.user) return null
    const scope = state.scopes.find((s) => s.id === scopeId) ?? state.scopes[0]
    return {
      user: state.user,
      scopes: state.scopes,
      scope,
      role: scope?.roles[0],
      roles: [...new Set(state.scopes.flatMap((s) => s.roles))],
      setScope: (id) => {
        localStorage.setItem(SCOPE_KEY, id)
        setScopeId(id)
      },
    }
  }, [state, scopeId])

  if (value?.role) return <SessionContext value={value}>{children}</SessionContext>
  return (
    <div className="pattern grid min-h-dvh place-content-center justify-items-center gap-6 p-6 text-center text-white">
      <Image src="/lambang.png" alt="Aku-Ikhlas" width={96} height={96} priority className={`rounded-kartu ${value || state.failed ? '' : 'animate-pulse'}`} />
      {state.failed && (
        <>
          <p className="text-lg font-semibold">Tidak tersambung. Periksa internet Anda.</p>
          <Button variant="soft" onClick={refresh}>
            Coba lagi
          </Button>
        </>
      )}
      {value && (
        <>
          <p className="text-lg font-semibold">Belum ada penugasan. Hubungi admin.</p>
          <Button variant="soft" onClick={signOut}>
            Keluar
          </Button>
        </>
      )}
    </div>
  )
}
