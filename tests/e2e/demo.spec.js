import { expect, test } from '@playwright/test'
import { ROUTES, canOpen } from '../../src/lib/menu.js'
import { mailedCode, setup, signIn } from '../db/helpers.js'
import { fillLogin, openAs } from './auth.js'

// The whole story on the data of supabase/demo.sql, every step on screen, only on request:
// reset the database, run demo.sql with demo@uji.test, then $env:DEMO='<sandi_demo>'; npx playwright test demo
test.skip(!process.env.DEMO)

const email = (account) => `demo+${account}@uji.test`
const PROOF = 'public/logo.png'
const ROLES = {
  'staf.sosmas': 'staf', 'panitia.kurban': 'panitia', 'kepala.sosmas': 'kepala', sekretaris: 'sekretaris',
  bendahara: 'bendahara', ketua: 'ketua', pengawas: 'pengawas', pembina: 'pembina', admin: 'admin',
}
const shot = (page, name) => page.screenshot({ path: `test-results/demo/${name}.png`, fullPage: true })

/** Collects what a user would never see but a developer should. */
function watch(page, problems) {
  // Playwright blocks the service worker, so its registration is undefined here
  page.on('pageerror', (e) => e.message.includes("reading 'waiting'") || problems.push(`${page.url()} ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && problems.push(`${page.url()} ${m.text()}`))
}

test('story: receipt, request, payout, LPJ, journal, closing the year', async ({ browser }) => {
  test.setTimeout(400_000)
  const problems = []
  const enter = async (account) => {
    const page = await (await browser.newContext()).newPage()
    watch(page, problems)
    await page.addInitScript(() => delete Navigator.prototype.canShare)
    await page.goto('/masuk')
    await fillLogin(page, { email: email(account), password: process.env.DEMO })
    const role = page.getByTestId('active-role')
    const code = page.getByLabel('Kode 6 angka')
    await expect(role.or(code)).toBeVisible()
    if (await code.isVisible()) {
      const [sent, failed] = [page.getByRole('button', { name: /Kirim ulang \(/ }), page.getByText('Gagal. Coba lagi.')]
      await expect(sent.or(failed)).toBeVisible({ timeout: 40_000 })
      if (await failed.isVisible()) await page.getByRole('button', { name: 'Kirim ulang' }).click() // a cold function on a busy machine
      await expect(sent).toBeVisible({ timeout: 40_000 })
      await code.fill(await mailedCode(email(account)))
    }
    await expect(role).toBeVisible()
    return page
  }
  const inQueue = (page, row) => page.getByRole('listitem').filter({ has: page.locator(`a[href$="${row}"]`) })
  const attach = async (box) => {
    await box.getByLabel('Pilih berkas').setInputFiles(PROOF)
    await expect(box.getByRole('button', { name: 'Hapus berkas' })).toBeVisible()
  }
  const idOf = async (page) => {
    await expect(page).toHaveURL(/detail\?id=/)
    return new URL(page.url()).searchParams.get('id')
  }
  const pick = async (select, text) => select.selectOption({ label: await select.locator('option', { hasText: text }).innerText() })
  const report = async (row, notes, left) => {
    await staff.goto(`/pengajuan/detail?id=${row}`)
    await staff.getByRole('link', { name: 'Isi LPJ' }).click()
    for (const [i, [text, value, category]] of notes.entries()) {
      if (i) await staff.getByRole('button', { name: 'Tambah nota' }).click()
      const note = staff.getByRole('group', { name: `Nota ${i + 1}`, exact: true })
      await note.getByLabel('Uraian').fill(text)
      await note.getByLabel('Nilai').fill(value)
      await note.getByLabel('Kategori').selectOption(category)
    }
    if (left) await expect(staff.getByText('Sisa dikembalikan').locator('..')).toContainText(left)
    await attach(staff)
    await staff.getByRole('button', { name: 'Kirim' }).click()
    await expect(staff.getByText('LPJ diperiksa')).toBeVisible()
    await desk.goto('/antrean')
    await desk.getByRole('button', { name: /^LPJ/ }).click()
    const card = inQueue(desk, row)
    if (left) await pick(card.getByLabel('Sisa masuk ke'), 'Bank SOS')
    await card.getByRole('button', { name: 'Terima' }).click()
    await expect(card).toHaveCount(0)
  }
  const number = (text) => Number(text.replace(/[^\d,-]/g, '').replace(',', '.'))

  const staff = await enter('staf.sosmas')
  const desk = await enter('bendahara')
  const position = async (year) => {
    await desk.goto(`/akuntansi?dari=${year}-01-01&sampai=${year}-12-31`)
    const table = desk.getByRole('region', { name: 'Laporan posisi keuangan', exact: true })
    await expect(table).toBeVisible()
    const value = async (name) => {
      const row = table.getByRole('row').filter({ has: desk.getByRole('rowheader', { name, exact: true }) })
      return (await row.count()) ? number(await row.getByRole('cell').first().innerText()) : 0
    }
    const [bank, advances, assets, both] = [await value('Bank'), await value('Uang muka kegiatan'), await value('Total aset'), await value('Total liabilitas dan aset neto')]
    expect(both).toBe(assets)
    return { bank, advances, assets }
  }
  let start = await position(2027)

  await test.step('staff records a transfer, bendahara verifies it', async () => {
    await staff.goto('/penerimaan/baru')
    await staff.getByLabel('Nilai').fill('5000000')
    await staff.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
    await staff.getByLabel('Kategori').selectOption('Infaq transfer')
    await staff.getByText('Transfer', { exact: true }).click()
    await staff.getByLabel('Masuk ke').selectOption('Bank SOS')
    await attach(staff)
    await staff.getByRole('button', { name: 'Kirim' }).click()
    await expect(staff.getByText('Menunggu verifikasi')).toBeVisible()
    const row = await idOf(staff)
    expect(await position(2027)).toEqual(start) // nothing counts before verification
    await desk.goto('/antrean')
    await inQueue(desk, row).getByRole('button', { name: 'Verifikasi' }).click()
    await expect(inQueue(desk, row)).toHaveCount(0)
    expect(await position(2027)).toEqual({ ...start, bank: start.bank + 5_000_000, assets: start.assets + 5_000_000 })
  })

  let request
  await test.step('an advance above Batas Ketua passes kepala, bendahara and ketua', async () => {
    await staff.goto('/pengajuan/baru')
    await staff.getByText('Uang muka', { exact: true }).click()
    await staff.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
    await staff.getByLabel('Keperluan').fill('Santunan yatim Januari')
    await staff.getByLabel('Kegiatan selesai').fill('2027-01-20')
    const item = staff.getByRole('group', { name: 'Rincian 1' })
    await item.getByLabel('Uraian').fill('Paket sembako')
    await item.getByLabel('Kategori').selectOption('Sembako')
    await item.getByLabel('Jumlah').fill('20')
    await item.getByLabel('Harga satuan').fill('150000')
    await staff.getByRole('button', { name: 'Kirim' }).click()
    const refused = staff.getByRole('main').getByRole('alert').filter({ hasText: 'LPJ terlambat' })
    await expect(refused.or(staff.getByText('Menunggu Kepala').first())).toBeVisible()
    if (await refused.isVisible()) {
      // demo.sql leaves one overdue LPJ, the new request waits as a draft
      await staff.goto('/pengajuan')
      await staff.getByLabel('Cari pengajuan').fill('Santunan yatim Januari')
      const draft = staff.getByRole('link', { name: 'Santunan yatim Januari' }).first()
      const href = await draft.getAttribute('href')
      const [late] = (await setup.from('pengajuan').select('id, nilai').eq('id_divisi', (await setup.from('pengajuan').select('id_divisi').eq('id', href.split('=')[1]).single()).data.id_divisi).eq('status', 'dicairkan').lt('tanggal_selesai_kegiatan', '2026-12-31')).data
      await report(late.id, [['Belanja kegiatan', String(late.nilai), 'Sembako']])
      start = { ...start, advances: start.advances - late.nilai, assets: start.assets - late.nilai }
      await staff.goto(href)
      await staff.getByRole('link', { name: 'Ubah' }).click()
      await expect(staff.getByRole('heading', { name: 'Ajukan dana' })).toBeVisible() // the detail page has its own Kirim
      await staff.getByRole('button', { name: 'Kirim' }).click()
    }
    await expect(staff.getByText('Menunggu Kepala').first()).toBeVisible()
    request = await idOf(staff)

    const head = await enter('kepala.sosmas')
    await head.goto('/antrean')
    await inQueue(head, request).getByRole('button', { name: 'Setuju' }).click()
    await expect(inQueue(head, request)).toHaveCount(0)
    await head.context().close()

    await desk.goto('/antrean')
    await desk.getByRole('button', { name: /^Periksa/ }).click()
    await inQueue(desk, request).getByRole('button', { name: 'Setuju' }).click()
    await expect(inQueue(desk, request)).toHaveCount(0)
    await expect(desk.getByRole('button', { name: /^Cairkan/ }).first()).toBeVisible()
    await desk.getByRole('button', { name: /^Cairkan/ }).first().click()
    await expect(inQueue(desk, request)).toHaveCount(0) // ketua first
  })

  const chair = await enter('ketua')
  await test.step('ketua approves, bendahara pays, the money waits as an advance', async () => {
    await chair.goto(`/pengajuan/detail?id=${request}`)
    await chair.getByRole('button', { name: 'Setuju' }).click()
    await expect(chair.getByText('Siap dicairkan')).toBeVisible()
    await desk.goto('/antrean')
    await desk.getByRole('button', { name: /^Cairkan/ }).first().click()
    await inQueue(desk, request).getByRole('button', { name: 'Cairkan' }).click()
    const dialog = desk.getByRole('dialog')
    await pick(dialog.getByLabel('Dari rekening'), 'Bank SOS')
    await attach(dialog)
    await dialog.getByRole('button', { name: 'Cairkan' }).click()
    await expect(dialog).toHaveCount(0)
    expect(await position(2027)).toEqual({ bank: start.bank + 2_000_000, advances: start.advances + 3_000_000, assets: start.assets + 5_000_000 })
  })

  await test.step('staff reports Rp2.400.000 spent, Rp600.000 comes back', async () => {
    await report(request, [['Beras dan minyak', '1900000', 'Sembako'], ['Ongkos kirim', '500000', 'Transportasi']], 'Rp600.000')
    expect(await position(2027)).toEqual({ bank: start.bank + 2_600_000, advances: start.advances, assets: start.assets + 2_600_000 })
  })
  await shot(desk, 'posisi-2027')

  await test.step('bendahara adds depreciation, downloads the year, then closes it', async () => {
    const before = await position(2026)
    await desk.goto('/akuntansi?dari=2026-01-01&sampai=2026-12-31&lihat=jurnal')
    await desk.getByRole('button', { name: 'Jurnal penyesuaian' }).click()
    const form = desk.getByRole('dialog')
    await form.getByRole('button', { name: 'Penyusutan' }).click()
    await form.getByLabel('Tanggal').fill('2026-12-31')
    await form.getByLabel('Keterangan').fill('Penyusutan kendaraan 2026')
    await pick(form.getByLabel('Divisi'), 'Umum')
    await form.getByLabel('Nilai').first().fill('250000')
    await form.getByLabel('Nilai').last().fill('250000')
    await form.getByRole('button', { name: 'Simpan' }).click()
    await expect(form).toBeHidden()
    expect(await position(2026)).toEqual({ ...before, assets: before.assets - 250_000 })
    for (const [button, file] of [['PDF', 'laporan-2026.pdf'], ['Excel', 'laporan-2026.xlsx']]) {
      const [download] = await Promise.all([desk.waitForEvent('download'), desk.getByRole('button', { name: button, exact: true }).click()])
      await download.saveAs(`test-results/demo/${file}`)
    }

    const close = desk.getByRole('dialog').getByRole('button', { name: 'Tutup buku 2026' })
    await desk.getByRole('button', { name: 'Tutup buku' }).click()
    await expect(desk.getByText('Verifikasi atau kembalikan uang masuk dulu.')).toBeVisible()
    await expect(close).toBeDisabled()
    await shot(desk, 'tutup-buku-tertahan')

    await desk.goto('/antrean')
    const verify = desk.getByRole('main').getByRole('listitem').getByRole('button', { name: 'Verifikasi', exact: true })
    await expect(verify.first()).toBeVisible()
    for (let left = await verify.count(); left; left--) {
      await verify.first().click()
      await expect(verify).toHaveCount(left - 1)
    }
    await position(2026)
    await desk.getByRole('button', { name: 'Tutup buku' }).click()
    await close.click()
    await expect(desk.getByRole('region', { name: 'Tutup buku' })).toContainText('Ditutup')
    await shot(desk, 'buku-2026-ditutup')
  })

  await test.step('a closed year refuses new money until ketua opens it', async () => {
    await staff.goto('/penerimaan/baru')
    await staff.getByLabel('Nilai').fill('10000')
    await staff.getByLabel('Tanggal').fill('2026-12-30')
    await staff.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
    await staff.getByLabel('Kategori').selectOption('Infaq transfer')
    await staff.getByLabel('Masuk ke').selectOption('Kas SOS')
    await attach(staff)
    await staff.getByRole('button', { name: 'Kirim' }).click()
    await expect(staff.getByText('Menunggu verifikasi').or(staff.getByRole('main').getByRole('alert')).first()).toBeVisible()
    if (await staff.getByText('Menunggu verifikasi').isVisible()) {
      const late = await idOf(staff)
      await desk.goto('/antrean')
      await inQueue(desk, late).getByRole('button', { name: 'Verifikasi' }).click()
      await expect(desk.getByText(/sudah ditutup/)).toBeVisible()
      await shot(desk, 'tahun-ditutup-menolak')
    } else await expect(staff.getByRole('main').getByRole('alert')).toContainText('ditutup')
    await chair.goto('/akuntansi?dari=2026-01-01&sampai=2026-12-31')
    await chair.getByRole('button', { name: 'Buka lagi' }).click()
    await chair.getByLabel('Alasan').fill('Uji alur lengkap')
    await chair.getByRole('dialog').getByRole('button', { name: 'Buka lagi' }).click()
    await expect(chair.getByRole('region', { name: 'Tutup buku' })).toContainText('Belum ditutup')
  })

  await test.step('pengawas sees every step on record, one entry per sign-in', async () => {
    const audit = await enter('pengawas')
    await audit.goto('/audit')
    await audit.getByLabel('Pengguna').selectOption('Bilal Hidayat')
    await audit.getByLabel('Data').selectOption({ label: 'Masuk dan ekspor' })
    const entries = audit.getByRole('main').getByRole('listitem')
    await expect(entries.filter({ hasText: 'Ekspor' })).toHaveCount(2)
    await expect(entries.filter({ hasText: 'Aplikasi' })).toHaveCount(1)
    await shot(audit, 'jejak-audit')
  })
  const refused = problems.filter((p) => p.includes('status of 400')) // the overdue LPJ and the closed year
  expect(refused).toHaveLength(2)
  expect(problems.filter((p) => !refused.includes(p))).toEqual([])
})

for (const [account, role] of Object.entries(ROLES)) {
  test(`every page of ${role} opens on phone and laptop, the others stay closed`, async ({ page }) => {
    test.setTimeout(150_000)
    const user = await signIn(email(account), process.env.DEMO)
    const { session_id } = JSON.parse(Buffer.from(user.session.access_token.split('.')[1], 'base64url'))
    await setup.from('sesi_lolos_otp').insert({ id_sesi: session_id, id_pengguna: user.session.user.id })
    const problems = []
    watch(page, problems)
    await openAs(page, user)
    await expect(page.getByTestId('active-role')).toBeVisible()
    for (const path of Object.keys(ROUTES).filter((p) => !/detail|lpj|rekonsiliasi/.test(p))) {
      await page.goto(path)
      if (!canOpen(path, [role])) {
        await expect(page.getByText('Data tidak ditemukan'), path).toBeVisible()
        continue
      }
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(ROUTES[path].title)
      for (const [width, height] of [[1280, 800], [360, 740]]) {
        await page.setViewportSize({ width, height })
        await expect(page.locator('[aria-busy="true"]'), path).toHaveCount(0)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} ${width}`).toBe(0)
      }
      if (await page.getByText('gagal dimuat').count()) problems.push(`${path} gagal dimuat`)
    }
    expect(problems).toEqual([])
  })
}
