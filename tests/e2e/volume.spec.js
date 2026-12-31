import { expect, test } from '@playwright/test'
import { createAccount, createUser, loadMaster, loadUnits, sql } from '../db/helpers.js'
import { openAs } from './auth.js'

// Adds 100,000 rows that stay, so only on request: $env:VOLUME=1; npx playwright test volume. Then reset the database.
test.skip(!process.env.VOLUME)

test('NF-1 lists open within 2 seconds with 100,000 transactions', async ({ page, browser }) => {
  test.setTimeout(600_000)
  const [id, master] = await Promise.all([loadUnits(), loadMaster()])
  const staff = await createUser('volume-staf', [{ peran: 'staf', id_divisi: id.SOS }])
  const treasurer = await createUser('volume-bendahara', [{ peran: 'bendahara' }])
  const accounts = await Promise.all(['DKM', 'PDK', 'SOS', 'EKO'].map((d) => createAccount(id[d])))
  const [divisions, books] = [accounts.map((a) => a.id_divisi), accounts.map((a) => a.id)].map((list) => `'{${list}}'::uuid[]`)
  sql(`begin;
    set local session_replication_role = replica;
    create temp table t on commit drop as
      select gen_random_uuid() as id, n, 1 + n % 4 as i, date '2026-12-30' - (n % 1500) as tanggal, 1000 * (1 + n % 900) as nilai from generate_series(1, 100000) n;
    insert into penerimaan (id, id_klien, jenis, tanggal, id_divisi, id_jenis_dana, id_kategori, id_rekening, nilai, cara_bayar, nama_donatur, status, nomor_kwitansi, dibuat_oleh, dibuat_pada)
      select id, id, 'uang', tanggal, (${divisions})[i], '${master.fund['Infaq rutin (GEBU)']}', '${master.category['masuk/Infaq transfer']}', (${books})[i], nilai, 'tunai', 'Donatur ' || n, 'terverifikasi', 'VOL/' || n, '${staff.id}', tanggal + time '10:00' from t;
    insert into mutasi_kas (tanggal, id_rekening, id_divisi, nilai, sumber, id_sumber, dibuat_pada)
      select tanggal, (${books})[i], (${divisions})[i], nilai, 'penerimaan', id, tanggal + time '10:00' from t;
    insert into mutasi_dana (tanggal, id_divisi, id_jenis_dana, id_kategori, nilai, sumber, id_sumber)
      select tanggal, (${divisions})[i], '${master.fund['Infaq rutin (GEBU)']}', '${master.category['masuk/Infaq transfer']}', nilai, 'penerimaan', id from t;
    insert into pengajuan (id_klien, jenis, keperluan, tanggal_dibutuhkan, id_divisi, id_jenis_dana, nama_penerima, nilai, status, id_pemohon, dibuat_pada)
      select id, 'langsung', 'Volume ' || n, tanggal, (${divisions})[i], '${master.fund['Infaq rutin (GEBU)']}', 'Toko', nilai, 'disetujui', '${staff.id}', tanggal + time '10:00' from t;
    commit;`)
  sql('analyze')

  const times = {}
  const measure = async (page, name, path, row) => {
    await page.goto(path) // fills the caches, like a phone that used the app before
    await expect(row(page)).toBeVisible({ timeout: 60_000 })
    const start = Date.now()
    await page.goto(path)
    await expect(row(page)).toBeVisible({ timeout: 60_000 })
    times[name] = Date.now() - start
  }
  const row = (page) => page.getByRole('row').nth(5)
  const other = await browser.newPage()
  await openAs(page, staff)
  await openAs(other, treasurer)
  for (const [who, p] of [['staf', page], ['bendahara', other]]) {
    await measure(p, `${who} uang masuk`, '/penerimaan', row)
    await measure(p, `${who} pengajuan`, '/pengajuan', row)
    await measure(p, `${who} buku kas`, `/rekening/detail?id=${accounts[2].id}`, row)
    await measure(p, `${who} beranda`, '/', (page) => page.getByText('Saldo rekening').first())
    await measure(p, `${who} laporan`, '/laporan', (page) => page.getByText('Infaq rutin (GEBU)').first())
  }
  await measure(other, 'bendahara akuntansi', '/akuntansi', (page) => page.getByRole('row').nth(5))
  await measure(other, 'bendahara buku besar', '/akuntansi?lihat=buku', (page) => page.getByRole('button', { name: /^Kas tunai/ }))
  await measure(other, 'bendahara jurnal', '/akuntansi?lihat=jurnal', (page) => page.getByRole('listitem').filter({ hasText: 'Infaq transfer' }).first())
  console.log(times)
  for (const [name, ms] of Object.entries(times)) expect(ms, name).toBeLessThan(2000)
})
