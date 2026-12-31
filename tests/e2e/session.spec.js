import { expect, test } from '@playwright/test'
import { createUser, loadUnits, mailedCode } from '../db/helpers.js'
import { fillLogin, openAs } from './auth.js'

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('FR-1.1 staff signs in without OTP, pages need a session', async ({ page }) => {
  const id = await loadUnits()
  const user = await createUser('masuk-staf', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }])
  await page.goto('/pengguna')
  await expect(page).toHaveURL('/masuk')
  expect(await overflow(page)).toBe(0)

  await fillLogin(page, { ...user, password: 'salah-sekali' })
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Email atau kata sandi salah.')
  await fillLogin(page, user)
  await expect(page.getByTestId('active-scope')).toHaveText('Pendidikan, TK')
  await expect(page.getByRole('heading', { level: 1, name: 'Beranda' })).toBeVisible()
  await expect(page.getByRole('banner').getByText('masuk-staf')).toBeVisible()
  await expect(page.getByTestId('active-role')).toHaveText('Staf')

  await page.goto('/pengguna') // AK-2
  await expect(page.getByText('Data tidak ditemukan')).toBeVisible()
})

test('FR-1.2 PW-5 OTP on a new device, none on the same device after sign-out', async ({ page }) => {
  const user = await createUser('masuk-ketua', [{ peran: 'ketua' }], { otp: false })
  await page.goto('/masuk')
  await fillLogin(page, user)
  await expect(page).toHaveURL('/masuk/otp')
  await expect(page.getByRole('button', { name: /Kirim ulang \(/ })).toBeVisible()
  expect(await overflow(page)).toBe(0)
  const code = await mailedCode(user.email)
  await page.getByLabel('Kode 6 angka').fill(code === '111111' ? '222222' : '111111')
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Kode salah. Periksa lagi.')
  await page.getByLabel('Kode 6 angka').fill(code)
  await expect(page.getByTestId('active-scope')).toHaveText('Semua divisi')

  await page.goto('/profil')
  await page.getByRole('button', { name: 'Keluar' }).click()
  await expect(page).toHaveURL('/masuk')
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['device_token'])

  await fillLogin(page, user)
  await expect(page.getByTestId('active-scope')).toHaveText('Semua divisi')
})

test('FR-1.7 signs out after 30 idle minutes, not before', async ({ page }) => {
  const id = await loadUnits()
  await page.clock.install()
  await openAs(page, await createUser('diam', [{ peran: 'staf', id_divisi: id.DKM }]))
  await expect(page.getByTestId('active-scope')).toBeVisible()
  await page.clock.fastForward('29:00')
  await page.mouse.click(180, 400) // activity restarts the clock
  await page.clock.fastForward('29:00')
  await expect(page.getByTestId('active-scope')).toBeVisible()
  await page.clock.fastForward('02:00')
  await expect(page).toHaveURL('/masuk')
  await expect(page.getByText('Anda keluar otomatis setelah 30 menit.')).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('auth-token')))).toEqual([])
})

test('FR-1.6 8.3 switching division switches the menu, other roles are in Lainnya', async ({ page }) => {
  const id = await loadUnits()
  await openAs(page, await createUser('dua-divisi', [
    { peran: 'staf', id_divisi: id.DKM }, { peran: 'kepala', id_divisi: id.SOS }, { peran: 'admin' },
  ]))
  const nav = page.getByRole('navigation', { name: 'Menu utama' })
  await page.getByLabel('Divisi aktif').selectOption('Keagamaan (DKM)')
  await expect(nav).toContainText('Uang masuk')
  await page.getByLabel('Divisi aktif').selectOption('Sosial Masyarakat (Sosmas)')
  await expect(nav).toContainText('Persetujuan')
  await page.goto('/lainnya')
  await expect(page.getByLabel('Divisi aktif')).toHaveValue(id.SOS)
  await expect(page.getByRole('main').getByRole('link', { name: 'Pengguna' })).toBeVisible()
})

test('FR-1.1 forgotten password is reset with an emailed code', async ({ page }) => {
  const id = await loadUnits()
  const user = await createUser('lupa', [{ peran: 'staf', id_divisi: id.EKO }])
  await page.goto('/lupa-sandi')
  await page.getByLabel('Email').fill(user.email)
  await page.getByRole('button', { name: 'Kirim kode' }).click()
  await expect(page.getByLabel('Kode dari email')).toBeVisible()
  await page.getByLabel('Kode dari email').fill('12345678') // the hosted service may send up to 10 digits
  await expect(page.getByLabel('Kode dari email')).toHaveValue('12345678')
  expect(await page.getByLabel('Kode dari email').evaluate((input) => input.checkValidity())).toBe(true)
  await page.getByLabel('Kode dari email').fill(await mailedCode(user.email))
  await page.getByLabel('Kata sandi baru', { exact: true }).fill(crypto.randomUUID())
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByTestId('active-scope')).toHaveText('Ekonomi')
})

test('FR-1.1 a mail function that starts slowly is tried once more', async ({ page }) => {
  const answers = [
    { status: 422, json: { code: 422, error_code: 'hook_timeout', msg: 'Failed to reach hook within maximum time of 5.000000 seconds' } },
    { status: 200, json: {} },
  ]
  await page.route('**/auth/v1/recover*', (route) => (route.request().method() === 'POST' ? route.fulfill(answers.shift()) : route.fallback()))
  await page.goto('/lupa-sandi')
  await page.getByLabel('Email').fill('lambat@uji.test')
  await page.getByRole('button', { name: 'Kirim kode' }).click()
  await expect(page.getByLabel('Kode dari email')).toBeVisible()
  expect(answers).toEqual([])
})

test('FR-1.3 FR-1.5 admin adds, assigns and deactivates a user', async ({ page }) => {
  const name = `Baru ${crypto.randomUUID().slice(0, 8)}`
  await openAs(page, await createUser('kelola-pengguna', [{ peran: 'admin' }]), '/pengguna')
  await page.getByRole('button', { name: 'Tambah' }).click()
  await page.getByLabel('Nama').fill(name)
  await page.getByLabel('Email').fill(`${name.replace(' ', '.').toLowerCase()}@uji.test`)
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText('Tersimpan. Minta pengguna')).toBeVisible()

  await page.getByRole('button', { name: 'Tambah penugasan' }).click()
  const form = page.getByRole('dialog', { name: 'Tambah penugasan' })
  await form.getByLabel('Divisi').selectOption('Pendidikan')
  await form.getByLabel('Unit').selectOption('TK')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form).toBeHidden()
  const detail = page.getByRole('dialog', { name })
  await expect(detail.getByRole('button', { name: 'Staf · Pendidikan, TK' })).toBeVisible()

  await detail.getByLabel('Akun aktif').uncheck()
  await detail.getByRole('button', { name: 'Simpan' }).click()
  await expect(detail.getByText('Tersimpan.')).toBeVisible()
  await detail.getByRole('button', { name: 'Tutup' }).click()
  await page.getByLabel('Cari pengguna').fill(name)
  await expect(page.getByRole('table').getByText('Nonaktif')).toBeVisible()
  expect(await overflow(page)).toBe(0)
})

test('FR-1.4 admin adds and removes a division, a used one can only be deactivated', async ({ page }) => {
  const code = `U${crypto.randomUUID().slice(0, 4).toUpperCase()}`
  page.on('dialog', (d) => d.accept())
  await openAs(page, await createUser('kelola-divisi', [{ peran: 'admin' }]), '/divisi')
  await page.getByRole('button', { name: 'Tambah divisi' }).click()
  await page.getByLabel('Nama').fill(`Divisi ${code}`)
  await page.getByRole('button', { name: 'Simpan' }).click()
  await page.getByRole('button', { name: `Divisi ${code} Ubah divisi` }).click()
  await page.getByRole('button', { name: 'Hapus' }).click()
  await expect(page.getByRole('main').getByText(`Divisi ${code}`)).toHaveCount(0)

  await page.getByRole('button', { name: /Pendidikan Ubah divisi/ }).click()
  await page.getByRole('button', { name: 'Hapus' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Sudah dipakai, jadi tidak bisa dihapus. Nonaktifkan saja.')
})

test('FR-1.4 a new division gets its code from the name, renaming keeps it', async ({ page }) => {
  const name = `Zulu ${crypto.randomUUID().slice(0, 8)}`
  await openAs(page, await createUser('kelola-divisi', [{ peran: 'admin' }]), '/divisi')
  await page.getByRole('button', { name: 'Tambah divisi' }).click()
  await page.getByLabel('Nama').fill(name)
  const code = await page.getByLabel('Kode otomatis').inputValue()
  expect(code).toMatch(/^ZU[A-Z]\d*$/)
  await page.getByRole('button', { name: 'Simpan' }).click()
  await page.getByRole('button', { name: new RegExp(name) }).first().click()
  await page.getByLabel('Nama').fill(`${name} baru`)
  await expect(page.getByLabel('Kode otomatis')).toHaveValue(code)
  await page.getByRole('button', { name: 'Simpan' }).click()
  const card = page.getByRole('button', { name: new RegExp(`${name} baru`) }).first()
  await expect(card).toContainText(code)
  page.on('dialog', (dialog) => dialog.accept())
  await card.click()
  await page.getByRole('button', { name: 'Hapus' }).click()
  await expect(page.getByText(`${name} baru`)).toHaveCount(0)
})
