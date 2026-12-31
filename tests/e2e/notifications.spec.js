import { expect, test } from '@playwright/test'
import { today } from '../../src/lib/format.js'
import { call, createUser, loadMaster, loadUnits, setup } from '../db/helpers.js'
import { openAs } from './auth.js'

test.use({ serviceWorkers: 'allow' }) // Web Push needs it
let id, master
test.beforeAll(async () => {
  ;[id, master] = await Promise.all([loadUnits(), loadMaster()])
})
const submit = async (staff, keperluan) => {
  const { id: row } = await call(staff, 'simpan_pengajuan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'langsung', keperluan, tanggal_dibutuhkan: today(), id_divisi: id.SOS, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], nama_penerima: 'Toko' },
    rincian: [{ uraian: 'x', id_kategori: master.category['keluar/Sembako'], jumlah: 1, harga_satuan: 75_000 }],
  })
  await call(staff, 'ajukan_pengajuan', { id: row })
  return row
}

test('FR-7.4 the head sees a new request on the bell and opens it from the list', async ({ page }) => {
  const [staff, head] = await Promise.all([
    createUser('layar-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('layar-kepala', [{ peran: 'kepala', id_divisi: id.SOS }]),
  ])
  await submit(staff, 'Beras santunan')
  await submit(staff, 'Air minum')
  await openAs(page, head)
  await page.getByRole('link', { name: 'Notifikasi, 2 belum dibaca' }).click()
  await page.getByRole('link', { name: /Beras santunan, Rp75\.000/ }).click()
  await expect(page).toHaveURL(/pengajuan\/detail/)
  await expect(page.getByRole('link', { name: 'Notifikasi, 1 belum dibaca' })).toBeVisible()
  await page.getByRole('link', { name: 'Notifikasi, 1 belum dibaca' }).click()
  await page.getByRole('button', { name: 'Tandai dibaca' }).click()
  await expect(page.getByRole('button', { name: 'Tandai dibaca' })).toBeHidden()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Notifikasi', exact: true })).toBeVisible()
})

test('FR-7.4 PW-5 a phone is registered on request and forgotten at sign-out', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
  // The real push service is outside this test
  await page.addInitScript((endpoint) => {
    const make = () => ({
      endpoint,
      toJSON: () => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
      unsubscribe: async () => localStorage.removeItem('test_push'),
    })
    PushManager.prototype.getSubscription = async () => (localStorage.getItem('test_push') ? make() : null)
    PushManager.prototype.subscribe = async (options) => {
      if (!options.applicationServerKey || !options.userVisibleOnly) throw new Error('bad options')
      if (!window.refused) {
        window.refused = true // Chrome's push service may refuse the first time
        throw new DOMException('Registration failed - push service error', 'AbortError')
      }
      localStorage.setItem('test_push', '1')
      return make()
    }
  }, endpoint)
  const user = await createUser('layar-hp', [{ peran: 'staf', id_divisi: id.SOS }])
  const saved = async () => (await setup.from('langganan_notifikasi').select('id_pengguna').eq('endpoint', endpoint)).data.map((l) => l.id_pengguna)
  await openAs(page, user, '/notifikasi')
  await page.getByRole('button', { name: 'Nyalakan' }).click()
  await expect(page.getByText('Notifikasi menyala')).toBeVisible({ timeout: 40_000 }) // waits until all app files are on the phone
  expect(await saved()).toEqual([user.id])
  await page.getByRole('button', { name: 'Matikan' }).click()
  await expect(page.getByRole('button', { name: 'Nyalakan' })).toBeVisible()
  expect(await saved()).toEqual([])
  await page.getByRole('button', { name: 'Nyalakan' }).click()
  await expect(page.getByText('Notifikasi menyala')).toBeVisible()
  await page.goto('/profil')
  await page.getByRole('button', { name: 'Keluar' }).click()
  await expect(page).toHaveURL('/masuk')
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
})

test('FR-7.2 FR-7.3 sign-in, failed sign-in and export can be searched by pengawas, not by others', async ({ page, browser }) => {
  const audit = await createUser(`awas-${crypto.randomUUID().slice(0, 6)}`, [{ peran: 'pengawas' }])
  await page.addInitScript(() => delete Navigator.prototype.canShare)
  await page.goto('/masuk')
  await page.getByLabel('Email').fill(audit.email)
  await page.getByLabel('Kata sandi', { exact: true }).fill('kata sandi salah')
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page.getByText('Email atau kata sandi salah.')).toBeVisible()
  await page.getByLabel('Kata sandi', { exact: true }).fill(audit.password)
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page).toHaveURL('/')

  await page.goto('/laporan/papan')
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Bagikan PDF' }).click()])

  await page.goto('/audit')
  await page.getByLabel('Data').selectOption({ label: 'Masuk dan ekspor' })
  await expect(page.getByRole('listitem').filter({ hasText: audit.email }).getByText('Gagal masuk')).toBeVisible()
  await page.getByLabel('Pengguna').selectOption(audit.id)
  const entries = page.getByRole('main').getByRole('listitem')
  await expect(entries).toHaveCount(2)
  await expect(entries.nth(0)).toContainText('Ekspor')
  await expect(entries.nth(0)).toContainText('Laporan keuangan')
  await expect(entries.nth(1)).toContainText('Masuk')

  await page.getByLabel('Pengguna').selectOption('')
  await page.getByLabel('Data').selectOption({ label: 'Pengajuan' })
  await expect(entries.first()).toContainText('Pengajuan')
  await page.getByLabel('Sampai').fill('2026-01-01')
  await expect(page.getByText('Tidak ada jejak')).toBeVisible()

  const guest = await (await browser.newContext()).newPage()
  await openAs(guest, await createUser('layar-admin', [{ peran: 'admin' }]), '/audit')
  await expect(guest.getByText('Data tidak ditemukan')).toBeVisible()
})
