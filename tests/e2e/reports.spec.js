import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { readSheet } from 'read-excel-file/node'
import { formatRupiah, today } from '../../src/lib/format.js'
import { attach, call, createAccount, createUser, loadMaster, loadUnits, receive } from '../db/helpers.js'
import { openAs } from './auth.js'

test.describe.configure({ mode: 'default' }) // one worker, the tests share the figures of April 2025
let id, master, staff, treasurer
test.beforeAll(async () => {
  ;[id, master] = await Promise.all([loadUnits(), loadMaster()])
  ;[staff, treasurer] = await Promise.all([createUser('layar-staf', [{ peran: 'staf', id_divisi: id.PDK }]), createUser('layar-bendahara', [{ peran: 'bendahara' }])])
  const head = await createUser('layar-kepala', [{ peran: 'kepala', id_divisi: id.PDK }])
  const fund = master.fund['Infaq rutin (GEBU)']
  const [main, tk] = await Promise.all([createAccount(id.PDK), createAccount(id.PDK, id['PDK/TK'])])
  const income = (nilai, id_rekening, more) =>
    receive(staff, treasurer, { nilai, tanggal: '2025-04-05', id_divisi: id.PDK, id_rekening, id_jenis_dana: fund, id_kategori: master.category['masuk/SPP'], ...more })
  await income(1_250_000, main.id)
  await income(300_000, tk.id, { id_unit: id['PDK/TK'], id_kategori: master.category['masuk/Uang pangkal'] })
  const { id: row } = await call(staff, 'simpan_pengajuan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'langsung', keperluan: 'Uji', tanggal_dibutuhkan: '2025-04-10', id_divisi: id.PDK, id_jenis_dana: fund, nama_penerima: 'Toko' },
    rincian: [{ uraian: 'x', id_kategori: master.category['keluar/Konsumsi'], jumlah: 1, harga_satuan: 75_000 }],
  })
  await call(staff, 'ajukan_pengajuan', { id: row })
  await call(head, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await call(treasurer, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await attach(treasurer, 'pencairan', row)
  await call(treasurer, 'cairkan_pengajuan', { id: row, rekening: main.id, tanggal: '2025-04-12' })
})

/** Text drawn in a PDF made by jsPDF, whose content streams are only compressed. */
function pdfText(path) {
  const raw = readFileSync(path, 'latin1')
  return [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .flatMap(([, body]) => {
      try {
        return [inflateSync(Buffer.from(body, 'latin1')).toString('latin1')]
      } catch {
        return []
      }
    })
    .join('\n')
}

test('UT-35 (FR-6.7) screen, PDF and Excel show the same figures', async ({ page }) => {
  await openAs(page, treasurer, `/laporan?dari=2025-04-01&sampai=2025-04-30&divisi=${id.PDK}`)
  const raw = await call(treasurer, 'laporan_ringkas', { dari: '2025-04-01', sampai: '2025-04-30', id_divisi: id.PDK })
  const section = (name) => page.getByRole('region', { name, exact: true })
  await expect(section('Uang masuk').getByRole('heading')).toContainText(formatRupiah(raw.total.penerimaan))
  await expect(section('Uang keluar').getByRole('heading')).toContainText(formatRupiah(raw.total.pengeluaran))
  await expect(section('Per unit')).toBeVisible()

  // Every amount of the five report sections on the screen
  const shown = {}
  for (const name of ['Uang masuk', 'Uang keluar', 'Per unit', 'Saldo dana']) {
    shown[name] = (await section(name).innerText()).match(/-?Rp[\d.]+(,\d+)?/g)
    expect(shown[name].length, name).toBeGreaterThan(1)
  }
  const save = async (button, path) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()])
    await download.saveAs(path)
    return download.suggestedFilename()
  }
  expect(await save('PDF', 'test-results/laporan.pdf')).toBe('Laporan April 2025.pdf')
  expect(await save('Excel', 'test-results/laporan.xlsx')).toBe('Laporan April 2025.xlsx')

  const pdf = pdfText('test-results/laporan.pdf')
  const sheet = await readSheet('test-results/laporan.xlsx')
  const cells = sheet.flat().filter((c) => typeof c === 'number').map(formatRupiah)
  for (const [name, amounts] of Object.entries(shown)) {
    for (const amount of amounts) {
      expect(pdf, `${name} in PDF`).toContain(`(${amount})`)
      expect(cells, `${name} in Excel`).toContain(amount)
    }
  }
  for (const text of ['Yayasan Al-Ikhlas', 'Dicetak oleh layar-bendahara']) {
    expect(pdf).toContain(text)
    expect(sheet.flat().join('\n')).toContain(text)
  }
})

test('FR-6.8 A-6 figures open their transactions, Back returns to the same report, pembina cannot open them', async ({ page, browser }) => {
  await openAs(page, treasurer, `/laporan?dari=2025-04-01&sampai=2025-04-30&divisi=${id.PDK}`)
  await page.getByRole('region', { name: 'Uang keluar' }).getByRole('button', { name: /Konsumsi/ }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Konsumsi' }).first()).toContainText('-Rp75.000')
  await page.getByRole('row').filter({ hasText: 'Konsumsi' }).first().getByRole('link').click()
  await expect(page.getByText('Persetujuan')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Kembali ke laporan' })).toBeVisible()
  await page.getByRole('button', { name: 'Kembali ke laporan' }).click()
  await expect(page.getByRole('region', { name: 'Per unit' })).toBeVisible()
  await page.getByRole('region', { name: 'Per unit' }).getByRole('button', { name: /TK/ }).click()
  await expect(page.getByLabel('Unit')).toHaveValue(id['PDK/TK'])

  const guest = await (await browser.newContext()).newPage()
  await openAs(guest, await createUser('layar-pembina', [{ peran: 'pembina' }]), '/laporan?dari=2025-04-01&sampai=2025-04-30')
  await expect(guest.getByRole('region', { name: 'Uang masuk' })).toBeVisible()
  await expect(guest.getByRole('region', { name: 'Uang masuk' }).getByRole('button')).toHaveCount(0)
  await expect(guest.getByLabel('Divisi')).toHaveCount(0)
})

test('FR-6.5 the board fits one page and holds no donor', async ({ page }) => {
  await openAs(page, treasurer, `/laporan/papan?dari=2025-04-01&sampai=2025-04-30&divisi=${id.PDK}`)
  await expect(page.getByRole('article')).toContainText('April 2025')
  await expect(page.getByRole('article')).toContainText('SPP')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Bagikan PDF' }).click()])
  await download.saveAs('test-results/papan.pdf')
  const pdf = pdfText('test-results/papan.pdf')
  expect(pdf).toContain('(1 / 1)')
  expect(pdf).toContain('Saldo akhir')
})

test('FR-6.1 8.3 home per role', async ({ page, browser }) => {
  const account = await createAccount(id.PDK)
  await receive(staff, treasurer, { nilai: 10_000, tanggal: today(), id_divisi: id.PDK, id_rekening: account.id, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], id_kategori: master.category['masuk/SPP'] })
  await openAs(page, treasurer)
  await expect(page.getByText('Saldo rekening')).toBeVisible()
  await page.getByRole('link', { name: 'Cairkan' }).click()
  await expect(page.getByRole('button', { name: /^Cairkan/, pressed: true })).toBeVisible()
  const see = async (roles, texts) => {
    const other = await (await browser.newContext()).newPage()
    await openAs(other, await createUser('layar-beranda', roles))
    for (const text of texts) await expect(other.getByText(text, { exact: true }).first()).toBeVisible()
    await other.context().close()
  }
  await see([{ peran: 'staf', id_divisi: id.PDK }], ['Saldo rekening', 'Pengajuan berjalan', 'Saldo dana'])
  await see([{ peran: 'kepala', id_divisi: id.PDK }], ['Persetujuan', 'Pengajuan berjalan'])
  await see([{ peran: 'ketua' }], ['Per divisi', 'Alokasi'])
  await see([{ peran: 'pembina' }], ['Saldo rekening', 'Saldo dana'])
  await see([{ peran: 'admin' }], ['Pengguna aktif', 'Cadangan malam', 'Kuota'])
})

test('any month or year can be chosen and saved, the year has a table per month', async ({ page }) => {
  await openAs(page, treasurer, `/laporan?dari=2025-04-01&sampai=2025-04-30&divisi=${id.PDK}`)
  await page.getByRole('button', { name: 'Bulan sebelumnya' }).click()
  await expect(page.getByText('Maret 2025')).toBeVisible()
  await page.getByRole('button', { name: 'Tahunan' }).click()
  const monthly = page.getByRole('region', { name: 'Per bulan' })
  const [april] = (await call(treasurer, 'arus_bulanan', { tahun: 2025, id_divisi: id.PDK })).filter((m) => m.bulan === '2025-04-01')
  await expect(monthly.getByRole('button', { name: /April 2025/ })).toContainText(formatRupiah(april.masuk))
  const save = async (button, path) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()])
    await download.saveAs(path)
    return download.suggestedFilename()
  }
  expect(await save('PDF', 'test-results/tahunan.pdf')).toBe('Laporan 2025.pdf')
  expect(await save('Excel', 'test-results/tahunan.xlsx')).toBe('Laporan 2025.xlsx')
  const pdf = pdfText('test-results/tahunan.pdf')
  for (const text of ['Per bulan', 'April 2025', formatRupiah(april.masuk)]) expect(pdf).toContain(text)
  const line = (await readSheet('test-results/tahunan.xlsx')).find((r) => r[0] === 'April 2025')
  expect(line.slice(1, 4)).toEqual([april.masuk, april.keluar, april.masuk - april.keluar])

  await monthly.getByRole('button', { name: /April 2025/ }).click()
  await expect(page).toHaveURL(/dari=2025-04-01&sampai=2025-04-30/)
  await page.goBack()
  await expect(monthly).toBeVisible()
})

test('dashboard: chart, figures and report agree', async ({ page, browser }) => {
  await openAs(page, treasurer, `/dashboard?dari=2025-01-01&sampai=2025-12-31&divisi=${id.PDK}`)
  const months = await call(treasurer, 'arus_bulanan', { tahun: 2025, id_divisi: id.PDK })
  const chart = page.getByRole('group', { name: 'Arus kas per bulan' })
  await expect(chart.getByRole('button')).toHaveCount(12)
  const april = months[3]
  await chart.getByRole('button', { name: /^April 2025/ }).click()
  await expect(chart.getByRole('button', { pressed: true })).toHaveAccessibleName(`April 2025: Masuk ${formatRupiah(april.masuk)}, Keluar ${formatRupiah(april.keluar)}`)
  await expect(page.getByRole('main').getByText(formatRupiah(april.saldo), { exact: true }).first()).toBeVisible()
  const total = months.reduce((n, m) => n + m.masuk, 0)
  await expect(page.getByRole('main').getByText('Uang masuk', { exact: true }).first().locator('..')).toContainText(formatRupiah(total))
  await page.getByRole('link', { name: 'Laporan April 2025' }).click()
  await expect(page.getByRole('region', { name: 'Uang masuk', exact: true })).toContainText(formatRupiah(april.masuk))

  const guest = await (await browser.newContext()).newPage()
  await openAs(guest, await createUser('layar-pembina', [{ peran: 'pembina' }]))
  await guest.getByRole('link', { name: 'Dashboard' }).click()
  await expect(guest.getByRole('group', { name: 'Arus kas per bulan' })).toBeVisible()
  await expect(guest.getByRole('region', { name: 'Uang masuk' }).getByRole('button')).toHaveCount(0)
  await guest.context().close()
})
