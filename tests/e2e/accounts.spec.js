import { expect, test } from '@playwright/test'
import { call, createAccount, createUser, insertRow, loadMaster, loadUnits, receive } from '../db/helpers.js'
import { openAs } from './auth.js'

let id, master, staff, treasurer, chair
test.beforeAll(async () => {
  ;[id, master, staff, treasurer, chair] = await Promise.all([
    loadUnits(), loadMaster(), null, createUser('layar-bendahara', [{ peran: 'bendahara' }]), createUser('layar-ketua', [{ peran: 'ketua' }]),
  ])
  staff = await createUser('layar-staf', [{ peran: 'staf', id_divisi: id.SOS }])
})
const GEBU = 'Infaq rutin (GEBU)'
const income = (nilai, account, more) =>
  receive(staff, treasurer, { nilai, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: master.fund[GEBU], id_kategori: master.category['masuk/Infaq transfer'], ...more })
const as = async (browser, user, path) => {
  const page = await (await browser.newContext()).newPage()
  await openAs(page, user, path)
  return page
}

test('FR-5.1 FR-5.2 FR-5.3 FR-5.5 refill petty cash, count it, read the ledger', async ({ page }) => {
  const bank = await createAccount(id.SOS, null, 'bank')
  const petty = await insertRow('rekening', { nama: `Kas kecil ${crypto.randomUUID().slice(0, 8)}`, jenis: 'kas_kecil', id_divisi: id.SOS, pagu: 500_000 })
  await income(2_000_000, bank)
  await openAs(page, treasurer, '/rekening')
  await expect(page.getByText('Total yayasan')).toBeVisible()
  await page.getByRole('link', { name: petty.nama }).click()
  await page.getByRole('button', { name: 'Isi ulang Rp500.000' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Dari').selectOption(bank.id)
  await expect(dialog.getByLabel('Nilai')).toHaveValue('500.000')
  await dialog.getByRole('button', { name: 'Pindahkan' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: `Pindah dari ${bank.nama}` })).toContainText('+Rp500.000')

  await page.getByRole('button', { name: 'Hitung kas' }).click()
  await dialog.getByLabel('Uang yang ada').fill('490000')
  await expect(dialog.getByText('Kurang Rp10.000')).toBeVisible()
  await dialog.getByLabel('Masuk ke jenis dana').selectOption(GEBU)
  await dialog.getByLabel('Penjelasan').fill('Uang kembalian')
  await dialog.getByRole('button', { name: 'Simpan' }).click()
  await expect(dialog).toHaveCount(0)
  const count = page.getByRole('row').filter({ hasText: 'Selisih hitung kas' })
  await expect(count).toContainText('-Rp10.000')
  await expect(count).toContainText('Rp490.000')
})

test('FR-5.6 AK-5 propose an allocation, ketua approves, the other division sees its own side', async ({ page, browser }) => {
  const from = await createAccount(id.SOS)
  const to = await createAccount(id.PDK, id['PDK/TK'])
  await income(900_000, from)
  await openAs(page, treasurer, '/rekening')
  await page.getByRole('button', { name: 'Alokasi' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Jenis dana').selectOption(GEBU)
  await dialog.getByLabel('Dari', { exact: true }).selectOption(from.id)
  await dialog.getByLabel('Ke', { exact: true }).selectOption(to.id)
  await dialog.getByLabel('Nilai').fill('250000')
  const reason = `Alat belajar ${crypto.randomUUID().slice(0, 8)}`
  await dialog.getByLabel('Alasan').fill(reason)
  await dialog.getByRole('button', { name: 'Kirim ke Ketua' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ hasText: reason })).toContainText('Menunggu Ketua')

  const top = await as(browser, chair, '/antrean')
  await top.getByRole('button', { name: /^Alokasi/ }).click()
  const card = top.getByRole('listitem').filter({ hasText: reason })
  await expect(card.getByText('Dana tersedia')).toBeVisible()
  await card.getByRole('button', { name: 'Setuju' }).click()
  await expect(card).toHaveCount(0)

  const outsider = await as(browser, await createUser('layar-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]), `/rekening/detail?id=${to.id}`)
  await expect(outsider.getByRole('row').filter({ hasText: 'Alokasi dana masuk' })).toContainText('+Rp250.000')
  await outsider.goto(`/rekening/detail?id=${from.id}`)
  await expect(outsider.getByText('Data tidak ditemukan')).toBeVisible()
  await outsider.goto('/rekening')
  await expect(outsider.getByRole('link', { name: to.nama })).toBeVisible()
  await expect(outsider.getByText('Sosial Masyarakat')).toHaveCount(0)
})

test('FR-5.4 UT-25 import a statement, match, close the month, ketua opens it', async ({ page, browser }) => {
  const bank = await createAccount(id.SOS, null, 'bank')
  await income(1_000_000, bank, { tanggal: '2026-11-05' })
  await income(250_000, bank, { tanggal: '2026-11-10' })
  await income(250_000, bank, { tanggal: '2026-11-11' })
  await openAs(page, treasurer, `/rekening/rekonsiliasi?id=${bank.id}&bulan=2026-11`)
  await expect(page.getByText('November 2026')).toBeVisible()
  await page.getByRole('button', { name: 'Impor' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Berkas CSV atau Excel').setInputFiles({
    name: 'mutasi.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Tanggal;Keterangan;Debet;Kredit\n06/11/2026;Setoran;0;1.000.000,00\n11/11/2026;Transfer;0;250.000,00\n30/11/2026;Biaya;5.000,00;0\nSaldo akhir;;;\n'),
  })
  await expect(dialog.getByText('3 siap diimpor, 1 dilewati')).toBeVisible()
  await dialog.getByRole('button', { name: 'Impor 3 baris' }).click()
  await expect(page.getByText('3 baris masuk, 1 cocok')).toBeVisible()
  const line = (text) => page.getByRole('listitem').filter({ hasText: text })
  await expect(line('Setoran').getByText('Cocok', { exact: true })).toBeVisible()
  await line('Transfer').getByRole('button', { name: 'Pilih' }).click()
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await dialog.getByRole('listitem').first().getByRole('button').click()
  await expect(line('Transfer').getByText('Cocok', { exact: true })).toBeVisible()
  await line('Biaya').getByRole('button', { name: 'Abaikan' }).click()
  await expect(line('Biaya').getByText('Diabaikan')).toBeVisible()
  await page.getByRole('button', { name: /^Belum di bank/ }).click()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)

  await page.getByLabel('Saldo akhir di bank').fill('1495000')
  await expect(page.getByText('Selisih Rp5.000')).toBeVisible()
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText('Tersimpan')).toBeVisible()
  await page.getByLabel('Saldo akhir di bank').fill('1500000')
  await page.getByRole('button', { name: 'Sahkan' }).click()
  await expect(page.getByText('Disahkan', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Impor' })).toHaveCount(0)

  const top = await as(browser, chair, `/rekening/rekonsiliasi?id=${bank.id}&bulan=2026-11`)
  await top.getByRole('button', { name: 'Buka' }).click()
  await top.getByLabel('Alasan').fill('Biaya bank belum dicatat')
  await top.getByRole('dialog').getByRole('button', { name: 'Buka' }).click()
  await expect(top.getByText('Disahkan', { exact: true })).toHaveCount(0)
  await expect(top.getByText('Cocok', { exact: true }).first()).toBeVisible()
  await call(treasurer, 'pindah_kas', { data: { id_rekening_asal: bank.id, id_rekening_tujuan: (await createAccount(id.SOS)).id, nilai: 1, tanggal: '2026-11-20' } })
})
