import { expect, test } from '@playwright/test'
import { call, createAccount, createUser, loadMaster, loadUnits, receive, setup } from '../db/helpers.js'
import { openAs } from './auth.js'

let id, master, staff, head, treasurer, chair
test.beforeAll(async () => {
  ;[id, master] = await Promise.all([loadUnits(), loadMaster()])
  ;[staff, head, treasurer, chair] = await Promise.all([
    createUser('layar-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('layar-kepala', [{ peran: 'kepala', id_divisi: id.SOS }]),
    createUser('layar-bendahara', [{ peran: 'bendahara' }]),
    createUser('layar-ketua', [{ peran: 'ketua' }]),
  ])
})
const as = async (browser, user, path) => {
  const page = await (await browser.newContext()).newPage()
  await openAs(page, user, path)
  return page
}
const inQueue = (page, row) => page.getByRole('listitem').filter({ has: page.locator(`a[href$="${row}"]`) })
const toFront = (row) => setup.from('pengajuan').update({ dibuat_pada: '2000-01-01' }).eq('id', row)

test('FR-4.1 to FR-4.7 from request to payout, above Batas Ketua', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const account = await createAccount(id.SOS, null, 'bank')
  await receive(staff, treasurer, {
    nilai: 9_000_000, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], id_kategori: master.category['masuk/Infaq transfer'],
  })
  const title = `Sembako ${crypto.randomUUID().slice(0, 8)}`
  await openAs(page, staff, '/pengajuan/baru')
  await page.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
  await expect(page.getByText('Dana tersedia')).toBeVisible()
  await page.getByLabel('Keperluan').fill(title)
  await page.getByLabel('Nama penerima').fill('Toko Uji')
  const item = (n) => page.getByRole('group', { name: `Rincian ${n}` })
  await item(1).getByLabel('Uraian').fill('Beras')
  await item(1).getByLabel('Kategori').selectOption('Sembako')
  await item(1).getByLabel('Jumlah').fill('2,5')
  await item(1).getByLabel('Harga satuan').fill('1000000')
  await page.getByRole('button', { name: 'Tambah rincian' }).click()
  await item(2).getByLabel('Uraian').fill('Ongkos')
  await item(2).getByLabel('Kategori').selectOption('Transportasi')
  await item(2).getByLabel('Harga satuan').fill('75000')
  await expect(page.getByRole('status').filter({ hasText: 'Rp2.575.000' })).toBeVisible()
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('Menunggu Kepala').first()).toBeVisible()
  const row = new URL(page.url()).searchParams.get('id')
  await toFront(row)

  const boss = await as(browser, head, '/antrean')
  await inQueue(boss, row).getByRole('button', { name: 'Setuju' }).click()
  await expect(inQueue(boss, row)).toHaveCount(0)

  const desk = await as(browser, treasurer, '/antrean')
  await desk.getByRole('button', { name: /^Periksa/ }).click()
  await inQueue(desk, row).getByRole('button', { name: 'Setuju' }).click()
  await expect(inQueue(desk, row)).toHaveCount(0)

  const top = await as(browser, chair, `/pengajuan/detail?id=${row}`)
  await top.getByRole('button', { name: 'Setuju' }).click()
  await expect(top.getByText('Siap dicairkan')).toBeVisible()
  await expect(top.getByRole('button', { name: 'Cairkan' })).toHaveCount(0)

  await desk.getByRole('button', { name: /^Cairkan/ }).first().click()
  await inQueue(desk, row).getByRole('button', { name: 'Cairkan' }).click()
  const dialog = desk.getByRole('dialog')
  await dialog.getByLabel('Dari rekening').selectOption(account.id)
  await dialog.getByRole('button', { name: 'Cairkan' }).click()
  await expect(dialog.getByRole('alert')).toContainText('bukti transfer')
  await dialog.getByLabel('Pilih berkas').setInputFiles('public/logo.png')
  await expect(dialog.getByRole('button', { name: 'Hapus berkas' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cairkan' }).click()
  await expect(dialog).toHaveCount(0)

  await page.reload()
  await expect(page.getByText('Selesai', { exact: true })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Setuju, ' })).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Buka bukti cair 1' })).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Bagikan bukti kas' }).click()])
  await download.saveAs('test-results/bukti-kas.pdf')
  expect(download.suggestedFilename()).toMatch(/^Bukti kas BKK-\d{4}-\d{5}\.pdf$/)

  await page.goto('/pengajuan')
  await page.getByLabel('Cari pengajuan').fill(title)
  await expect(page.getByRole('row').filter({ hasText: title })).toHaveCount(1)
})

test('6.4 UT-01 return, edit, reject, and the wrong division sees nothing', async ({ page, browser }) => {
  const { id: row } = await call(staff, 'simpan_pengajuan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'uang_muka', keperluan: 'Santunan', tanggal_dibutuhkan: '2026-07-01', tanggal_selesai_kegiatan: '2026-07-05', id_divisi: id.SOS, id_jenis_dana: master.fund['Zakat maal'] },
    rincian: [{ uraian: 'Amplop', id_kategori: master.category['keluar/Santunan'], jumlah: 3, harga_satuan: 50_000_000_000 }],
  })
  await call(staff, 'ajukan_pengajuan', { id: row })
  const boss = await as(browser, head, `/pengajuan/detail?id=${row}`)
  await expect(boss.getByText(/kurang Rp/)).toBeVisible()
  await expect(boss.getByText('19 Jul 2026')).toBeVisible() // FR-4.8
  await boss.getByRole('button', { name: 'Kembalikan' }).click()
  await boss.getByLabel('Alasan').fill('Terlalu besar')
  await boss.getByRole('dialog').getByRole('button', { name: 'Kembalikan' }).click()
  await expect(boss.getByText('Dikembalikan', { exact: true })).toBeVisible()

  await openAs(page, staff, `/pengajuan/detail?id=${row}`)
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Terlalu besar')
  await page.getByRole('link', { name: 'Ubah' }).click()
  await expect(page.getByLabel('Harga satuan')).toHaveValue('50.000.000.000')
  await page.getByLabel('Harga satuan').fill('100000')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('Menunggu Kepala').first()).toBeVisible()
  await expect(page.getByText('Rp300.000').first()).toBeVisible()

  await boss.reload()
  await boss.getByRole('button', { name: 'Tolak' }).click()
  await boss.getByLabel('Alasan').fill('Tidak jadi')
  await boss.getByRole('dialog').getByRole('button', { name: 'Tolak' }).click()
  await expect(boss.getByText('Ditolak', { exact: true })).toBeVisible()

  const outsider = await as(browser, await createUser('layar-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]), `/pengajuan/detail?id=${row}`)
  await expect(outsider.getByText('Data tidak ditemukan')).toBeVisible()
})
