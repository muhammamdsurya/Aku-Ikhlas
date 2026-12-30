// Filled by scripts/write-sw.js after the build: every file of this version.
const VERSION = 'dev'
const FILES = []

self.addEventListener('install', (event) => {
  // Hashed files may come from the browser cache, pages must be fresh
  const requests = FILES.map((path) => new Request(path, { cache: path.startsWith('/_next/static/') ? 'default' : 'reload' }))
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(requests)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== VERSION).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  )
})

// PW-6: the new version starts only when the user says so, or when every window is closed
self.addEventListener('message', (event) => event.data === 'activate' && self.skipWaiting())

// PW-2: app files only. Nothing is added after the install, and requests to Supabase are never touched.
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || !FILES.includes(url.pathname)) return
  event.respondWith(
    caches
      .open(VERSION)
      .then((cache) => cache.match(url.pathname, { ignoreVary: true }))
      .then((hit) => hit ?? fetch(request)),
  )
})

// Web Push (FR-7.4). The text never holds donor names or account numbers (FR-7.7).
self.addEventListener('push', (event) => {
  const { judul, isi, tautan } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(judul, { body: isi, icon: '/ikon-192.png', badge: '/ikon-192.png', tag: judul + tautan, data: tautan }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data, self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      const open = windows.find((w) => w.visibilityState === 'visible') // hidden windows may hold a half filled form
      return open ? open.focus().then(() => open.navigate(url.href)) : self.clients.openWindow(url.href)
    }),
  )
})
