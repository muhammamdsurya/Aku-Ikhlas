import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { today } from '../../src/lib/format.js'
import { call, createAccount, createUser, loadMaster, loadUnits, receive, setup } from '../db/helpers.js'
import { openAs } from './auth.js'

test('UT-34 (AR-1, AR-5) the build holds no secret key', () => {
  const secrets = readFileSync('supabase/.env', 'utf8').matchAll(/^(?!APP_URL)\w+=(.+)$/gm)
  const forbidden = [setup.supabaseKey, ...[...secrets].map((m) => m[1].trim())]
  const files = readdirSync('out', { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  expect(files.length).toBeGreaterThan(100)
  expect(forbidden.length).toBeGreaterThan(3)
  for (const file of files) {
    const text = readFileSync(join(file.parentPath, file.name), 'latin1')
    // supabase-js itself holds the bare prefix, to tell the key types apart
    expect(text, file.name).not.toMatch(/sb_secret_(?!")/)
    for (const word of forbidden) expect(text.includes(word), `secret in ${file.name}`).toBe(false)
  }
})

test('UT-34 (AR-1) the hosting domain sees no financial data, only requests for files', async ({ page }) => {
  const [id, master] = await Promise.all([loadUnits(), loadMaster()])
  const [staff, treasurer, account] = await Promise.all([
    createUser('hosting-staf', [{ peran: 'staf', id_divisi: id.EKO }]),
    createUser('hosting-bendahara', [{ peran: 'bendahara' }]),
    createAccount(id.EKO),
  ])
  const base = { id_divisi: id.EKO, id_rekening: account.id, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], id_kategori: master.category['masuk/Infaq transfer'], tanggal: today() }
  const receipt = await receive(staff, treasurer, { ...base, nilai: 7_654_321, nama_donatur: 'Donatur Hosting', no_hp_donatur: '081299998888' })

  const seen = []
  const bodies = []
  const errors = []
  page.on('request', (r) => new URL(r.url()).port === '3100' && seen.push(r))
  page.on('response', (r) => new URL(r.url()).port === '3100' && bodies.push(r.text().catch(() => ''))) // gone after a page change
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await openAs(page, staff)
  await page.goto('/penerimaan')
  await page.getByLabel('Cari uang masuk').fill('Donatur Hosting')
  await page.getByRole('link', { name: 'Infaq transfer' }).first().click()
  await expect(page).toHaveURL(`/penerimaan/detail?id=${receipt}`)
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Bagikan kwitansi' }).click()
  await file
  await page.goto('/penerimaan/baru')
  await page.getByLabel('Nilai').fill('8123456') // the same amount would look like a duplicate
  await page.getByLabel('Jenis dana').selectOption('Infaq rutin (GEBU)')
  await page.getByLabel('Kategori').selectOption('Infaq transfer')
  await page.getByLabel('Masuk ke').selectOption(account.id)
  await page.getByLabel('Donatur (opsional)').fill('Donatur Hosting')
  await page.getByRole('button', { name: 'Kirim' }).click()
  await expect(page).toHaveURL(/\/penerimaan\/detail\?id=/)
  await page.goto('/laporan')
  await expect(page.getByText('Infaq rutin (GEBU)').first()).toBeVisible()

  const secret = /7654321|7\.654\.321|8123456|8\.123\.456|Donatur|0812|hosting-staf|eyJ/i
  expect(seen.length).toBeGreaterThan(20)
  for (const request of seen) {
    expect([request.method(), request.postData()]).toEqual(['GET', null])
    expect(decodeURIComponent(request.url()) + JSON.stringify(await request.allHeaders())).not.toMatch(secret)
  }
  const answers = (await Promise.all(bodies)).filter(Boolean)
  expect(answers.length).toBeGreaterThan(20)
  for (const text of answers) expect(text).not.toMatch(/7654321|7\.654\.321|8123456|Donatur Hosting|081299998888/)
  // Headers of vercel.json, and nothing in the app that they block
  const headers = await seen[0].response().then((r) => r.allHeaders())
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(errors.filter((text) => /content security/i.test(text))).toEqual([])
  await call(staff, 'catat_kejadian', { tindakan: 'masuk' }) // the session is still valid
})
