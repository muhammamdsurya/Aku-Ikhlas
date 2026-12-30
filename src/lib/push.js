import { rpc } from './rpc'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()

const isIos = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** 'on' | 'off' | 'blocked' | 'install' (iPhone, PW-7) | 'none' */
export async function pushState() {
  if (!supported()) return isIos() && !navigator.standalone ? 'install' : 'none'
  if (Notification.permission === 'denied') return 'blocked'
  return (await current()) ? 'on' : 'off'
}

const save = (subscription) => {
  const { endpoint, keys } = subscription.toJSON()
  return rpc('simpan_langganan', { endpoint, kunci: keys })
}

const REASON = {
  NotAllowedError: 'Izinkan notifikasi untuk Chrome di pengaturan HP.',
  AbortError: 'Layanan notifikasi Google menolak. Matikan VPN atau pemblokir iklan, lalu coba lagi.',
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

/** A new browser can need half a minute, and its push service may refuse at first. */
async function subscribe(pushManager) {
  for (const pause of [3000, 6000, 0]) {
    try {
      return await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY })
    } catch (e) {
      if (e.name !== 'AbortError' || !pause) throw new Error(`${REASON[e.name] ?? 'Notifikasi gagal dinyalakan.'} (${e.name})`)
      await wait(pause)
    }
  }
}

export async function turnOnPush() {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Izinkan notifikasi di pengaturan browser.')
  await navigator.serviceWorker.register('/sw.js')
  const { pushManager } = await navigator.serviceWorker.ready
  const subscription = await subscribe(pushManager)
  try {
    await save(subscription)
  } catch (e) {
    await subscription.unsubscribe()
    throw e
  }
}

/** A dead address is also removed by the server, so sign-out works offline. */
export async function turnOffPush() {
  const subscription = supported() && (await current())
  if (!subscription) return
  await subscription.unsubscribe()
  await rpc('hapus_langganan', { endpoint: subscription.endpoint }).catch(() => {})
}

/** After sign-in: this phone now belongs to the new user, not to the one before. */
export async function claimPush() {
  const subscription = supported() && (await current())
  if (subscription) await save(subscription)
}
