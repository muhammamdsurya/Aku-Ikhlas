import { expect, test } from '@playwright/test'
import { call, createAccount, createUser, loadMaster, loadUnits, receive, setup } from '../db/helpers.js'
import { openAs } from './auth.js'

let id, master, staff, head, treasurer, account
test.beforeAll(async () => {
  ;[id, master] = await Promise.all([loadUnits(), loadMaster()])
  ;[staff, head, treasurer, account] = await Promise.all([
    createUser('layar-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('layar-kepala', [{ peran: 'kepala', id_divisi: id.SOS }]),
    createUser('layar-bendahara', [{ peran: 'bendahara' }]),
    createAccount(id.SOS),
  ])
  await receive(staff, treasurer, {
    nilai: 5_000_000, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], id_kategori: master.category['masuk/Infaq transfer'],
  })
})
async function advance(keperluan) {
  const { id: row } = await call(staff, 'simpan_pengajuan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'uang_muka', keperluan, tanggal_dibutuhkan: '2026-12-01', tanggal_selesai_kegiatan: '2027-12-01', id_divisi: id.SOS, id_jenis_dana: master.fund['Infaq rutin (GEBU)'] },
    rincian: [{ uraian: 'Paket', id_kategori: master.category['keluar/Sembako'], jumlah: 1, harga_satuan: 1_000_000 }],
  })
  await call(staff, 'ajukan_pengajuan', { id: row })
  await call(head, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await call(treasurer, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await call(treasurer, 'cairkan_pengajuan', { id: row, rekening: account.id, tanggal: '2000-01-01' }) // first in the queue
  return row
}
async function fillLpj(page, row, ...values) {
  await openAs(page, staff, `/pengajuan/detail?id=${row}`)
  await page.getByRole('link', { name: 'Isi LPJ' }).click()
  for (const [i, value] of values.entries()) {
    if (i) await page.getByRole('button', { name: 'Tambah nota' }).click()
    const note = page.getByRole('group', { name: `Nota ${i + 1}`, exact: true })
    await note.getByLabel('Uraian').fill(`Belanja ${i + 1}`)
    await note.getByLabel('Nilai').fill(value)
    await note.getByLabel('Kategori').selectOption('Sembako')
  }
}

test('FR-4.6 UT-15 fill the LPJ, return money, bendahara accepts it in the queue', async ({ page, browser }) => {
  const row = await advance('Santunan uji')
  await fillLpj(page, row, '450000', '250000')
  await expect(page.getByText('Sisa dikembalikan').locator('..')).toContainText('Rp300.000')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('foto nota')
  await page.getByLabel('Pilih berkas').setInputFiles('public/logo.png')
  await expect(page.getByRole('button', { name: 'Hapus berkas' })).toBeVisible()
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('LPJ diperiksa')).toBeVisible()

  const desk = await (await browser.newContext()).newPage()
  await openAs(desk, treasurer, '/antrean')
  await desk.getByRole('button', { name: /^LPJ/ }).click()
  const card = desk.getByRole('listitem').filter({ has: desk.locator(`a[href$="${row}"]`) })
  await expect(card.getByRole('button', { name: 'Buka nota 1' })).toBeVisible()
  await card.getByLabel('Sisa masuk ke').selectOption(account.id)
  await card.getByRole('button', { name: 'Terima' }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Selesai', { exact: true })).toBeVisible()
})

test('UT-16 more notes than money creates a draft that links back', async ({ page }) => {
  const row = await advance('Baksos uji')
  await fillLpj(page, row, '1250000')
  await expect(page.getByText('Kurang, dibuatkan pengajuan ganti').locator('..')).toContainText('Rp250.000')
  await page.getByLabel('Pilih berkas').setInputFiles('public/logo.png')
  await expect(page.getByRole('button', { name: 'Hapus berkas' })).toBeVisible() // the photo is made smaller first
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('LPJ diperiksa')).toBeVisible()
  const { data: lpj } = await setup.from('lpj').select('id').eq('id_pengajuan', row).single()
  await call(treasurer, 'putuskan_lpj', { id: lpj.id, hasil: 'setuju' })
  const { data: extra } = await setup.from('pengajuan').select('id').eq('id_lpj_asal', lpj.id).single()

  await page.goto(`/pengajuan/detail?id=${extra.id}`)
  await expect(page.getByText('Kekurangan Baksos uji')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Lihat LPJ asal' })).toBeVisible()
  await page.getByRole('link', { name: 'Ubah' }).click()
  await expect(page.getByLabel('Harga satuan')).toBeDisabled()
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page.getByText('Menunggu Kepala').first()).toBeVisible()
})
