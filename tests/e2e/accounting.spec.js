import { expect, test } from '@playwright/test'
import { readSheet } from 'read-excel-file/node'
import { formatRupiah } from '../../src/lib/format.js'
import { call, createAccount, createUser, loadMaster, loadUnits, receive } from '../db/helpers.js'
import { openAs } from './auth.js'

const YEAR = 2010 // no other test uses it
const PERIOD = `dari=${YEAR}-01-01&sampai=${YEAR}-12-31`
let id, treasurer
test.beforeAll(async () => {
  const [units, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  id = units
  treasurer = await createUser('buku-bendahara', [{ peran: 'bendahara' }])
  const staff = await createUser('buku-staf', [{ peran: 'staf', id_divisi: id.SAR }])
  const account = await createAccount(id.SAR)
  await receive(staff, treasurer, { nilai: 2_000_000, tanggal: `${YEAR}-03-05`, id_divisi: id.SAR, id_rekening: account.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'] })
})
const card = (page, name) => page.getByRole('region', { name, exact: true })
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('Modul 10: adjusting journal, statements, ledger, PDF and Excel', async ({ page }) => {
  await openAs(page, treasurer, `/akuntansi?${PERIOD}&divisi=${id.SAR}&lihat=jurnal`)
  await page.getByRole('button', { name: 'Jurnal penyesuaian' }).click()
  const form = page.getByRole('dialog')
  await form.getByRole('button', { name: 'Penyusutan' }).click()
  await form.getByLabel('Tanggal').fill(`${YEAR}-12-31`)
  const note = `Susut ${crypto.randomUUID().slice(0, 6)}`
  await form.getByLabel('Keterangan').fill(note)
  await form.getByLabel('Nilai').first().fill('125000')
  await form.getByLabel('Nilai').last().fill('100000')
  await expect(form.getByRole('status')).toHaveText('Debit dan kredit selisih Rp25.000')
  await expect(form.getByRole('button', { name: 'Simpan' })).toBeDisabled()
  await form.getByLabel('Nilai').last().fill('125000')
  expect(await overflow(page)).toBe(0)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form).toBeHidden()
  await expect(page.getByRole('listitem').filter({ hasText: note })).toContainText('Akumulasi penyusutan')

  await page.getByRole('button', { name: 'Laporan', exact: true }).click()
  const position = card(page, 'Laporan posisi keuangan')
  const row = (name) => position.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
  const total = await row('Total aset').getByRole('cell').first().innerText()
  await expect(row('Total liabilitas dan aset neto').getByRole('cell').first()).toHaveText(total)
  for (const name of ['Laporan penghasilan komprehensif', 'Laporan perubahan aset neto', 'Laporan arus kas']) await expect(card(page, name)).toBeVisible()
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
  expect(await overflow(page)).toBe(0)

  const save = async (button) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button, exact: true }).click()])
    return file
  }
  expect((await save('PDF')).suggestedFilename()).toBe(`Laporan keuangan ${YEAR}.pdf`)
  const cells = (await readSheet(await (await save('Excel')).path())).flat()
  expect(cells.filter((c) => typeof c === 'number').map(formatRupiah)).toContain(total)
  expect(cells).toEqual(expect.arrayContaining(['Laporan arus kas', 'Neraca saldo, kredit bertanda minus', 'Catatan']))

  await page.getByRole('button', { name: 'Buku besar' }).click()
  await page.getByRole('button', { name: /^Kas tunai/ }).click()
  await expect(page.getByRole('heading', { name: '1101 Kas tunai' })).toBeVisible()
  await page.getByRole('link', { name: /Infaq transfer/ }).first().click()
  await expect(page).toHaveURL(/\/penerimaan\/detail\?id=/)
  await page.goBack()
  await page.getByRole('button', { name: 'Kembali ke buku besar' }).click()
  await expect(page.getByRole('button', { name: /^Kas tunai/ })).toBeVisible()
})

test('Modul 10: Bendahara closes a year, Ketua opens it, Pembina reads totals only', async ({ page, browser }) => {
  const old = 2004 // earlier than every date of the tests above
  const { fund, category } = await loadMaster()
  const account = await createAccount(id.SAR)
  await receive(await createUser('buku-staf', [{ peran: 'staf', id_divisi: id.SAR }]), treasurer, {
    nilai: 1000, tanggal: `${old}-03-05`, id_divisi: id.SAR, id_rekening: account.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'],
  })
  const path = `/akuntansi?dari=${old}-01-01&sampai=${old}-12-31`
  const chair = await createUser('buku-ketua', [{ peran: 'ketua' }])
  try {
    await openAs(page, treasurer, path)
    await page.getByRole('button', { name: 'Tutup buku' }).click()
    await page.getByRole('dialog').getByRole('button', { name: `Tutup buku ${old}` }).click()
    await expect(card(page, 'Tutup buku')).toContainText('Ditutup')

    const other = await (await browser.newContext()).newPage()
    await openAs(other, chair, path)
    await other.getByRole('button', { name: 'Buka lagi' }).click()
    await other.getByLabel('Alasan').fill('Uji')
    await other.getByRole('dialog').getByRole('button', { name: 'Buka lagi' }).click()
    await expect(card(other, 'Tutup buku')).toContainText('Belum ditutup')
    await other.context().close()
  } finally {
    await call(chair, 'buka_buku', { tahun: old, alasan: 'Uji' }).catch(() => {}) // already open when the test passed
  }

  const reader = await (await browser.newContext()).newPage()
  await openAs(reader, await createUser('buku-pembina', [{ peran: 'pembina' }]), path)
  await expect(card(reader, 'Laporan posisi keuangan')).toBeVisible()
  await expect(reader.getByRole('button', { name: 'Jurnal' })).toHaveCount(0)
  await reader.context().close()
})
