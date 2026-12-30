import { expect, test } from '@playwright/test'
import writeExcel from 'write-excel-file/node'
import { createUser, loadUnits } from '../db/helpers.js'
import { openAs } from './auth.js'

const code = () => crypto.randomUUID().slice(0, 8)

test('FR-2.1 FR-2.3 AK-7 bendahara manages and imports master data', async ({ page }) => {
  await openAs(page, await createUser('layar-bendahara', [{ peran: 'bendahara' }]), '/master')
  const category = `Kategori ${code()}`
  await page.getByRole('button', { name: 'Tambah' }).click()
  await page.getByLabel('Nama').fill(category)
  await page.getByLabel('Arah').selectOption('Uang masuk')
  await page.getByLabel('Akun').selectOption('4101 Infaq dan sedekah')
  await page.getByRole('button', { name: 'Simpan' }).click()
  await page.getByLabel('Cari kategori').fill(category)
  await expect(page.getByRole('row').filter({ hasText: category })).toContainText('Infaq dan sedekah')

  await page.getByRole('button', { name: 'Penerima', exact: true }).click()
  await page.getByRole('button', { name: 'Impor' }).click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh templat' }).click()])
  expect(download.suggestedFilename()).toBe('templat-penerima.xlsx')

  const shop = `Toko ${code()}`
  const data = [['Nama', 'Jenis', 'Bank', 'Nomor rekening'], [shop, 'vendor', 'Bank Uji', '0099887766'], ['Tanpa jenis', 'lain', '', '']]
  await page.getByLabel('Berkas Excel').setInputFiles({ name: 'data.xlsx', mimeType: 'application/octet-stream', buffer: await writeExcel(data).toBuffer() })
  await expect(page.getByText('1 siap disimpan, 1 salah')).toBeVisible()
  await expect(page.getByText('Baris 3: Jenis harus vendor atau perorangan')).toBeVisible()
  await page.getByRole('button', { name: 'Simpan 1 baris' }).click()
  await page.getByLabel('Cari penerima').fill(shop)
  await expect(page.getByRole('row').filter({ hasText: shop })).toContainText('···· 7766')
  await expect(page.getByText('0099887766')).toHaveCount(0)

  await page.getByRole('button', { name: 'Rekening', exact: true }).click()
  await page.getByRole('button', { name: 'Tambah' }).click()
  await page.getByLabel('Nama').fill(`Kas kecil ${code()}`)
  await page.getByLabel('Jenis').selectOption('Kas kecil')
  await page.getByLabel('Milik').selectOption('Pendidikan, TK')
  await page.getByLabel('Pagu').pressSequentially('1500000')
  await expect(page.getByLabel('Pagu')).toHaveValue('1.500.000')
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('FR-2.2 ketua sees and saves Batas Ketua', async ({ page }) => {
  await openAs(page, await createUser('layar-ketua', [{ peran: 'ketua' }]), '/master')
  await expect(page.getByText('Rp2.000.000')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Kategori' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText('Tersimpan.')).toBeVisible()
})

test('FR-2.4 AK-2 kepala sets a committee, others do not see the program', async ({ page, browser }) => {
  const id = await loadUnits()
  const member = await createUser(`panitia-${code()}`)
  const name = `Program ${code()}`
  await openAs(page, await createUser('layar-kepala', [{ peran: 'kepala', id_divisi: id.DKM }]), '/program')
  await page.getByRole('button', { name: 'Tambah program' }).click()
  await page.getByLabel('Nama program').fill(name)
  await page.getByLabel('Selesai').fill('2027-12-31')
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()

  await page.getByRole('button', { name: 'Atur panitia' }).click()
  const { data } = await member.db.from('pengguna').select('nama').single()
  await page.getByLabel('Cari nama').fill(data.nama)
  await page.getByRole('checkbox', { name: data.nama }).check()
  await page.getByRole('button', { name: 'Simpan 1 panitia' }).click()
  await expect(page.getByRole('main').getByText(data.nama)).toBeVisible()
  const url = page.url()

  for (const [user, visible] of [[member, true], [await createUser('kepala-lain', [{ peran: 'kepala', id_divisi: id.SOS }]), false]]) {
    const other = await (await browser.newContext()).newPage()
    await openAs(other, user, new URL(url).pathname + new URL(url).search)
    if (visible) await expect(other.getByTestId('active-scope')).toHaveText(name)
    await expect(visible ? other.getByRole('heading', { name }) : other.getByText('Data tidak ditemukan')).toBeVisible()
    await other.context().close()
  }

  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Tutup' }).click()
  await expect(page.getByText('Ditutup')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ubah' })).toHaveCount(0)
})
