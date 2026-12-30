import { expect, test } from '@playwright/test'
import { today } from '../../src/lib/format.js'
import { call, createAccount, createUser, loadMaster, loadUnits, setup } from '../db/helpers.js'
import { fillLogin, openAs } from './auth.js'

test.use({ serviceWorkers: 'allow' })
let id, master
test.beforeAll(async () => {
  ;[id, master] = await Promise.all([loadUnits(), loadMaster()])
})
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
/** The app is on this phone: files stored, page controlled, form choices kept. */
const ready = (page) =>
  page.waitForFunction(() => navigator.serviceWorker.controller && Object.keys(localStorage).some((k) => k.startsWith('cache:options')))
const rows = async (table, match) => (await setup.from(table).select('*').match(match)).data
/** Everything the browser keeps, as text. */
const stored = (page) =>
  page.evaluate(async () => {
    const urls = []
    let text = JSON.stringify(localStorage) + JSON.stringify(sessionStorage)
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        urls.push(request.url)
        if (!request.url.includes('/_next/')) text += await (await cache.match(request)).text()
      }
    }
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((resolve) => (indexedDB.open(name).onsuccess = (e) => resolve(e.target.result)))
      for (const store of db.objectStoreNames) {
        text += JSON.stringify(await new Promise((resolve) => (db.transaction(store).objectStore(store).getAll().onsuccess = (e) => resolve(e.target.result))))
      }
      db.close()
    }
    return { urls, text, keys: Object.keys(localStorage) }
  })

test('UT-32 (PW-3) a receipt made offline is sent once, with its photo', async ({ page, context }) => {
  const staff = await createUser('luring-staf', [{ peran: 'staf', id_divisi: id.EKO }])
  const account = await createAccount(id.EKO)
  const donor = `Luring ${crypto.randomUUID().slice(0, 8)}`
  await openAs(page, staff)
  await ready(page)
  await context.setOffline(true)
  await expect(page.getByText('Anda sedang offline.')).toBeVisible()

  await page.getByRole('button', { name: 'Input' }).click()
  await page.getByRole('link', { name: 'Uang masuk', exact: true }).last().click()
  await expect(page).toHaveURL('/penerimaan/baru')
  await page.getByLabel('Nilai').fill('125000')
  await page.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
  await page.getByLabel('Kategori').selectOption('Infaq transfer')
  await page.getByLabel('Masuk ke').selectOption(account.id)
  await page.getByLabel('Donatur (opsional)').fill(donor)
  await page.getByLabel('Pilih berkas').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByRole('button', { name: 'Hapus berkas' })).toBeVisible()
  await page.getByRole('button', { name: 'Kirim' }).click()

  const unsent = page.getByRole('region', { name: 'Belum terkirim' })
  await expect(unsent).toContainText('Rp125.000')
  await expect(unsent.getByRole('button', { name: 'Offline' })).toBeDisabled()
  await page.goto('/penerimaan') // a full load, still offline
  await expect(unsent).toContainText('Rp125.000')

  await unsent.getByRole('link', { name: 'Ubah draf' }).click()
  await expect(page.getByLabel('Nilai')).toHaveValue('125.000')
  await expect(page.getByRole('button', { name: 'Hapus berkas' })).toBeVisible()
  await page.getByLabel('Nilai').fill('130000')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(unsent).toContainText('Rp130.000')
  expect(await rows('penerimaan', { dibuat_oleh: staff.id })).toEqual([])

  await context.setOffline(false)
  await expect(page.getByText('Anda sedang offline.')).toBeHidden()
  await unsent.getByRole('button', { name: 'Kirim' }).click()
  await expect(unsent).toBeHidden()
  await expect(page.getByRole('row').filter({ hasText: donor })).toContainText('Menunggu verifikasi')
  const sent = await rows('penerimaan', { dibuat_oleh: staff.id })
  expect(sent.map((r) => [r.nilai, r.status])).toEqual([[130_000, 'menunggu_verifikasi']])
  expect((await rows('lampiran', { id_sumber: sent[0].id })).length).toBe(1)
})

test('PW-3 PW-5 a request made offline survives the automatic sign-out, locked to its owner', async ({ page, context }) => {
  const [staff, other] = await Promise.all(['luring-satu', 'luring-dua'].map((n) => createUser(n, [{ peran: 'staf', id_divisi: id.SOS }])))
  await openAs(page, staff)
  await ready(page)
  await context.setOffline(true)
  await page.goto('/pengajuan/baru')
  await page.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
  await page.getByLabel('Keperluan').fill('Beras luring')
  await page.getByLabel('Nama penerima').fill('Toko')
  await page.getByLabel('Uraian').fill('Beras')
  await page.getByLabel('Kategori').selectOption('Sembako')
  await page.getByLabel('Harga satuan').fill('80000')
  await page.getByRole('button', { name: 'Kirim' }).click()
  const unsent = page.getByRole('region', { name: 'Belum terkirim' })
  await expect(unsent).toContainText('Beras luring')

  // 31 idle minutes while offline
  await page.evaluate(() => localStorage.setItem('last_activity', Date.now() - 31 * 60_000))
  await page.goto('/')
  await expect(page).toHaveURL('/masuk')
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token|cache:/.test(k)))).toEqual([])
  await context.setOffline(false)

  await page.reload()
  await fillLogin(page, other)
  await expect(page.getByText('Saldo rekening')).toBeVisible()
  await expect(unsent).toBeHidden()
  await page.goto('/profil')
  await page.getByRole('button', { name: 'Keluar' }).click()
  await expect(page).toHaveURL('/masuk')

  await fillLogin(page, staff)
  await expect(unsent).toContainText('Beras luring')
  await page.goto('/profil')
  await page.getByRole('button', { name: 'Keluar' }).click()
  const warning = page.getByRole('dialog', { name: 'Ada draf belum terkirim' })
  await expect(warning).toContainText('1 draf')
  await warning.getByRole('button', { name: 'Batal' }).click()
  await page.goto('/')
  await unsent.getByRole('button', { name: 'Kirim' }).click()
  await expect(unsent).toBeHidden()
  expect((await rows('pengajuan', { id_pemohon: staff.id })).map((r) => [r.keperluan, r.nilai, r.status])).toEqual([['Beras luring', 80_000, 'menunggu_kepala']])
})

test('UT-33 (PW-2, PW-5) after Keluar nothing financial is left on the phone', async ({ page, context }) => {
  const staff = await createUser('luring-keluar', [{ peran: 'staf', id_divisi: id.EKO }])
  const account = await createAccount(id.EKO)
  await call(staff, 'simpan_penerimaan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'uang', tanggal: today(), cara_bayar: 'tunai', nilai: 987_654, nama_donatur: 'Donatur Rahasia', id_divisi: id.EKO, id_rekening: account.id, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], id_kategori: master.category['masuk/Infaq transfer'] },
  })
  await openAs(page, staff)
  await ready(page)
  for (const path of ['/penerimaan', '/laporan', '/rekening', '/penerimaan/baru']) await page.goto(path)
  await expect(page.getByLabel('Nilai')).toBeVisible()
  // While signed in, the service worker keeps app files only
  const before = await stored(page)
  expect(before.urls.length).toBeGreaterThan(50)
  expect(before.urls.filter((url) => !url.startsWith('http://localhost:3100/'))).toEqual([])
  expect(before.text).not.toMatch(/987654|Donatur Rahasia/)

  await context.setOffline(true)
  await page.getByLabel('Nilai').fill('55555')
  await page.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
  await page.getByLabel('Kategori').selectOption('Infaq transfer')
  await page.getByLabel('Masuk ke').selectOption(account.id)
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByRole('region', { name: 'Belum terkirim' })).toBeVisible()
  await context.setOffline(false)

  await page.goto('/profil')
  await page.getByRole('button', { name: 'Keluar' }).click()
  await page.getByRole('button', { name: 'Hapus dan keluar' }).click()
  await expect(page).toHaveURL('/masuk')
  await context.setOffline(true)
  for (const path of ['/', '/penerimaan', '/laporan', '/rekening', `/rekening/detail?id=${account.id}`]) {
    await page.goto(path)
    await expect(page).toHaveURL('/masuk')
  }
  const after = await stored(page)
  expect(after.urls.filter((url) => !url.startsWith('http://localhost:3100/'))).toEqual([])
  expect(after.text).not.toMatch(/55555|987654|Donatur Rahasia|luring-keluar/)
  expect(after.text).not.toContain(account.nama)
  expect(after.text).not.toContain(staff.id)
  expect(after.keys).toEqual([])
})

test('PW-5 Keluar without internet clears the phone too', async ({ page, context }) => {
  await openAs(page, await createUser('luring-putus', [{ peran: 'staf', id_divisi: id.EKO }]))
  await ready(page)
  await page.goto('/profil')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Keluar' }).click()
  await expect(page).toHaveURL('/masuk')
  expect((await stored(page)).keys).toEqual([])
})

test('PW-4 approvals and payouts wait for the internet', async ({ page, context }) => {
  const staff = await createUser('luring-pemohon', [{ peran: 'staf', id_divisi: id.SOS }])
  const { id: row } = await call(staff, 'simpan_pengajuan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'langsung', keperluan: 'Uji luring', tanggal_dibutuhkan: today(), id_divisi: id.SOS, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], nama_penerima: 'Toko' },
    rincian: [{ uraian: 'x', id_kategori: master.category['keluar/Sembako'], jumlah: 1, harga_satuan: 1000 }],
  })
  await call(staff, 'ajukan_pengajuan', { id: row })
  await openAs(page, await createUser('luring-kepala', [{ peran: 'kepala', id_divisi: id.SOS }]), `/pengajuan/detail?id=${row}`)
  await expect(page.getByRole('button', { name: 'Setuju' })).toBeEnabled()
  await context.setOffline(true)
  for (const name of ['Setuju', 'Tolak', 'Kembalikan']) await expect(page.getByRole('button', { name })).toBeDisabled()
  await expect(page.getByText('Persetujuan, verifikasi, dan pencairan menunggu internet.')).toBeVisible()
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Setuju' }).click()
  await expect(page.getByRole('button', { name: 'Setuju' })).toBeHidden()
})

test('PW-1 PW-6 the app can be installed and never reloads a form by itself', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect([manifest.display, manifest.theme_color, manifest.start_url]).toEqual(['standalone', '#0F766E', '/'])
  for (const { src } of manifest.icons) expect((await request.get(src)).headers()['content-type']).toBe('image/png')

  await openAs(page, await createUser('luring-versi', [{ peran: 'staf', id_divisi: id.EKO }]), '/penerimaan/baru')
  await ready(page)
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1)
  await page.getByLabel('Nilai').fill('4321')
  await expect(page.getByText('Versi baru tersedia')).toBeHidden()
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js?next')) // same place, new file: an update
  await expect(page.getByText('Versi baru tersedia')).toBeVisible()
  await expect(page.getByLabel('Nilai')).toHaveValue('4.321')
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Muat ulang' }).click()])
  await expect(page.getByLabel('Nilai')).toHaveValue('')
  await expect(page.getByText('Versi baru tersedia')).toBeHidden()
})
