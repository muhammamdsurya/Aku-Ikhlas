import { expect, test } from '@playwright/test'
import { call, createAccount, createUser, loadMaster, loadUnits, setup } from '../db/helpers.js'
import { today } from '../../src/lib/format.js'
import { openAs } from './auth.js'

let id, master, treasurer
test.beforeAll(async () => {
  ;[id, master, treasurer] = await Promise.all([loadUnits(), loadMaster(), createUser('layar-bendahara', [{ peran: 'bendahara' }])])
})
const other = async (browser, user, path) => {
  const page = await (await browser.newContext()).newPage()
  await openAs(page, user, path)
  return page
}
/** Different on every run, so older rows never look like duplicates. */
const random = () => 1000 + Math.floor(Math.random() * 90000)
const receiptId = (page) => new URL(page.url()).searchParams.get('id')

test('FR-3.1 FR-3.6 FR-3.7 UT-01 staff records a transfer, bendahara verifies it next to the proof', async ({ page, browser }) => {
  const [staff, outsider] = await Promise.all([
    createUser('layar-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]),
    createUser('layar-staf-sos', [{ peran: 'staf', id_divisi: id.SOS }]),
  ])
  await openAs(page, staff, '/penerimaan/baru')
  const amount = String(random() * 100)
  await page.getByLabel('Nilai').pressSequentially(amount)
  await expect(page.getByLabel('Nilai')).toHaveValue(Number(amount).toLocaleString('id-ID'))
  await page.getByLabel('Jenis dana').selectOption('Penerimaan sekolah dan pesantren')
  await page.getByLabel('Kategori').selectOption('SPP')
  await page.getByText('Transfer', { exact: true }).click()
  await page.getByLabel('Masuk ke').selectOption('Bank TK')
  await expect(page.getByLabel('Masuk ke')).not.toContainText('SD')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('bukti')

  await page.getByLabel('Pilih berkas').setInputFiles('public/logo.png')
  await expect(page.getByRole('button', { name: 'Hapus berkas' })).toBeVisible()
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('Menunggu verifikasi')).toBeVisible()
  await expect(page.getByText('Hamba Allah')).toBeVisible()
  const row = receiptId(page)
  await setup.from('penerimaan').update({ dibuat_pada: '2000-01-01' }).eq('id', row) // first in the queue

  const hidden = await other(browser, outsider, `/penerimaan/detail?id=${row}`)
  await expect(hidden.getByText('Data tidak ditemukan')).toBeVisible()

  const queue = await other(browser, treasurer, '/antrean')
  const card = queue.getByRole('listitem').filter({ has: queue.locator(`a[href$="${row}"]`) })
  await expect(card.getByRole('button', { name: 'Buka bukti 1' }).locator('img')).toHaveJSProperty('complete', true)
  await card.getByRole('button', { name: 'Verifikasi' }).click()
  await expect(card).toHaveCount(0)

  await page.reload()
  await expect(page.getByText('Terverifikasi', { exact: true })).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Bagikan kwitansi' }).click()])
  await download.saveAs('test-results/kwitansi.pdf')
  expect(download.suggestedFilename()).toMatch(/^Kwitansi KW-\d{4}-\d{5}\.pdf$/)
  await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0)
})

test('FR-3.2 FR-3.5 infaq box counts by itself, a duplicate only warns', async ({ page }) => {
  const staff = await createUser('layar-staf', [{ peran: 'staf', id_divisi: id.SOS }])
  const sheets = random()
  for (const round of [1, 2]) {
    await openAs(page, staff, '/penerimaan/baru')
    await page.locator('label', { hasText: 'Kotak infaq' }).click()
    await page.getByLabel('Lembar Rp50.000').fill(String(sheets))
    await page.getByLabel('Lembar Rp2.000', { exact: true }).fill('7')
    await expect(page.getByRole('status').filter({ hasText: `Rp${(sheets * 50000 + 14000).toLocaleString('id-ID')}` })).toBeVisible()
    await page.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
    await expect(page.getByLabel('Kategori')).toHaveValue(master.category['masuk/Kotak infaq'])
    await page.getByLabel('Masuk ke').selectOption('Kas SOS')
    await page.getByLabel('Saksi 1').fill('Ali')
    await page.getByLabel('Saksi 2').fill('Budi')
    await page.getByRole('button', { name: 'Kirim' }).click()
    if (round === 2) await page.getByRole('button', { name: 'Tetap kirim' }).click()
    await expect(page.getByText('Menunggu verifikasi')).toBeVisible()
    await expect(page.getByText('Ali, Budi')).toBeVisible()
  }
})

test('6.4 return, edit, assign the fund, cancel', async ({ page, browser }) => {
  const staff = await createUser('layar-staf', [{ peran: 'staf', id_divisi: id.SOS }])
  const account = await createAccount(id.SOS)
  const { id: row } = await call(staff, 'simpan_penerimaan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'belum_teridentifikasi', tanggal: today(), cara_bayar: 'tunai', nilai: 75000, id_divisi: id.SOS, id_rekening: account.id },
  })
  await call(staff, 'ajukan_penerimaan', { id: row })
  const desk = await other(browser, treasurer, `/penerimaan/detail?id=${row}`)
  await desk.getByRole('button', { name: 'Kembalikan' }).click()
  await desk.getByLabel('Alasan').fill('Nilai kurang')
  await desk.getByRole('dialog').getByRole('button', { name: 'Kembalikan' }).click()
  await expect(desk.getByText('Dikembalikan')).toBeVisible()

  await openAs(page, staff, '/penerimaan')
  await page.getByRole('main').locator(`a[href$="${row}"]`).click()
  await expect(page.getByText('Nilai kurang')).toBeVisible()
  await page.getByRole('link', { name: 'Ubah' }).click()
  await expect(page.getByLabel('Nilai')).toHaveValue('75.000')
  await page.getByLabel('Nilai').fill('80000')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('Menunggu verifikasi')).toBeVisible()
  await expect(page.getByText('Rp80.000')).toBeVisible()

  await desk.reload()
  await desk.getByRole('button', { name: 'Verifikasi' }).click()
  await desk.getByRole('button', { name: 'Tetapkan jenis dana' }).click()
  await desk.getByRole('combobox', { name: 'Jenis dana' }).selectOption('Zakat maal')
  await desk.getByLabel('Kategori').selectOption('Zakat maal')
  await desk.getByRole('button', { name: 'Simpan' }).click()
  await expect(desk.getByRole('dialog')).toHaveCount(0)
  await expect(desk.getByRole('button', { name: 'Tetapkan jenis dana' })).toHaveCount(0)

  await desk.getByRole('button', { name: 'Batalkan' }).click()
  await desk.getByLabel('Alasan').fill('Salah catat')
  await desk.getByRole('dialog').getByRole('button', { name: 'Batalkan' }).click()
  await expect(desk.getByText('Dibatalkan', { exact: true })).toBeVisible()
  const [download] = await Promise.all([desk.waitForEvent('download'), desk.getByRole('button', { name: 'Bagikan kwitansi' }).click()])
  await download.saveAs('test-results/kwitansi-batal.pdf')
})
