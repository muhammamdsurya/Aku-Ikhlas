import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { createAccount, createProgram, createUser, insertRow, loadMaster, loadUnits, setup, sql } from './helpers.js'

const TABLES = [
  'penerimaan', 'hitung_kotak_infaq', 'pengajuan', 'rincian_pengajuan', 'persetujuan', 'lpj', 'rincian_lpj', 'pemindahan_kas',
  'alokasi_dana', 'hitung_kas', 'mutasi_kas', 'mutasi_dana', 'mutasi_bank_impor', 'rekonsiliasi', 'lampiran',
]
const ROLES = ['staf', 'kepala', 'sekretaris', 'bendahara', 'ketua', 'pengawas', 'pembina', 'admin']
let id, fund, category, users, tk, sd, kurban, ramadhan, committee

/** One row in every transaction table for this owner. Returns { table: [ids] }. */
async function fill({ divisi, unit = null, program = null, by }) {
  const owner = { id_divisi: divisi, id_unit: unit, id_program: program }
  const account = await createAccount(divisi, unit)
  const spare = await createAccount(divisi, unit)
  const money = { id_jenis_dana: fund['Infaq per event'] }
  const receipt = await insertRow('penerimaan', {
    ...owner, ...money, id_klien: crypto.randomUUID(), jenis: 'uang', tanggal: '2026-03-01', nilai: 1000, cara_bayar: 'tunai',
    id_kategori: category['masuk/Infaq kegiatan'], id_rekening: account.id, nama_donatur: 'Donatur Uji', dibuat_oleh: by,
  })
  const request = await insertRow('pengajuan', {
    ...owner, ...money, id_klien: crypto.randomUUID(), jenis: 'uang_muka', keperluan: 'Uji', tanggal_dibutuhkan: '2026-03-01',
    tanggal_selesai_kegiatan: '2026-03-02', nilai: 500, id_pemohon: by,
  })
  const lpj = await insertRow('lpj', { id_pengajuan: request.id, total_nota: 500, sisa_dikembalikan: 0 })
  const item = { urutan: 1, uraian: 'Uji', id_kategori: category['keluar/Konsumsi'] }
  const cash = await insertRow('mutasi_kas', { tanggal: '2026-03-01', id_rekening: account.id, id_divisi: divisi, id_unit: unit, nilai: 1000, sumber: 'penerimaan', id_sumber: receipt.id })
  const rows = {
    penerimaan: receipt,
    pengajuan: request,
    lpj,
    mutasi_kas: cash,
    hitung_kotak_infaq: await insertRow('hitung_kotak_infaq', { id_penerimaan: receipt.id, pecahan: { 1000: 1 } }),
    rincian_pengajuan: await insertRow('rincian_pengajuan', { ...item, id_pengajuan: request.id, jumlah: 1, harga_satuan: 500, nilai: 500 }),
    persetujuan: await insertRow('persetujuan', { id_pengajuan: request.id, tahap: 'kepala', hasil: 'setuju', id_pengguna: by }),
    rincian_lpj: await insertRow('rincian_lpj', { ...item, id_lpj: lpj.id, tanggal: '2026-03-01', nilai: 500 }),
    pemindahan_kas: await insertRow('pemindahan_kas', { tanggal: '2026-03-01', id_rekening_asal: account.id, id_rekening_tujuan: spare.id, nilai: 1 }),
    alokasi_dana: await insertRow('alokasi_dana', { ...money, id_rekening_asal: account.id, id_rekening_tujuan: spare.id, nilai: 1, alasan: 'Uji' }),
    hitung_kas: await insertRow('hitung_kas', { id_rekening: account.id, tanggal: '2026-03-01', saldo_catatan: 1000, saldo_fisik: 1000 }),
    mutasi_dana: await insertRow('mutasi_dana', { ...owner, ...money, tanggal: '2026-03-01', nilai: 1000, sumber: 'penerimaan', id_sumber: receipt.id, id_kategori: category['masuk/Infaq kegiatan'] }),
    mutasi_bank_impor: await insertRow('mutasi_bank_impor', { id_rekening: account.id, tanggal: '2026-03-01', nilai: 1000 }),
    rekonsiliasi: await insertRow('rekonsiliasi', { id_rekening: account.id, bulan: '2026-03-01', saldo_bank: 1000, saldo_catatan: 1000 }),
    lampiran: await insertRow('lampiran', { ...owner, sumber: 'penerimaan', id_sumber: receipt.id, jalur_file: `penerimaan/${receipt.id}/${crypto.randomUUID()}.jpg`, nama_file: 'Bukti 1', tipe: 'image/jpeg', ukuran: 10, dibuat_oleh: by }),
  }
  return { ...Object.fromEntries(Object.entries(rows).map(([t, r]) => [t, r.id])), account: account.id }
}
/** Tables of `rows` this user can read. */
async function readable(user, rows) {
  const seen = await Promise.all(
    TABLES.map(async (t) => {
      const { data, error } = await user.db.from(t).select('id').eq('id', rows[t])
      assert.equal(error, null, t)
      return data.length ? t : null
    }),
  )
  return seen.filter(Boolean)
}

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  const scoped = { staf: { id_divisi: id.SOS }, kepala: { id_divisi: id.PDK } }
  const list = await Promise.all([
    ...ROLES.map((peran) => createUser(`t-${peran}`, [{ peran, ...scoped[peran] }])),
    createUser('t-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]),
    createUser('t-tanpa-otp', [{ peran: 'bendahara' }], { otp: false }),
  ])
  users = Object.fromEntries([...ROLES, 'staf_tk', 'tanpa_otp'].map((r, i) => [r, list[i]]))
  const [a, b] = await Promise.all([createProgram(id.SOS), createProgram(id.SOS)])
  committee = await createUser('t-panitia', [{ peran: 'panitia', id_program: a.id }])
  const by = users.staf_tk.id
  ;[tk, sd, kurban, ramadhan] = await Promise.all([
    fill({ divisi: id.PDK, unit: id['PDK/TK'], by }),
    fill({ divisi: id.PDK, unit: id['PDK/SD'], by }),
    fill({ divisi: id.SOS, program: a.id, by }),
    fill({ divisi: id.SOS, program: b.id, by }),
  ])
  kurban.program = a.id
})

const CORE_ONLY = ['pemindahan_kas', 'alokasi_dana']
const divisionTables = TABLES.filter((t) => !CORE_ONLY.includes(t))

test('UT-01 (AK-2) other divisions get zero rows by id, in every table', async () => {
  assert.deepEqual(await readable(users.staf, sd), [])
  assert.deepEqual(await readable(users.sekretaris, sd), [])
  assert.deepEqual(await readable(users.kepala, kurban), [])
  assert.deepEqual(await readable(users.staf, kurban), divisionTables)
  assert.deepEqual(await readable(users.kepala, sd), divisionTables)
})

test('UT-02 (AK-5) staff of TK sees nothing of SD', async () => {
  assert.deepEqual(await readable(users.staf_tk, sd), [])
  assert.deepEqual(await readable(users.staf_tk, tk), divisionTables)
  for (const [table, column] of [['rekening', 'id_unit'], ['mutasi_kas', 'id_unit'], ['lampiran', 'id_unit']]) {
    const { data } = await users.staf_tk.db.from(table).select(column)
    assert.ok(data.length > 0 && data.every((r) => r[column] === id['PDK/TK']), table)
  }
})

test('UT-04 (AK-4) bendahara without OTP gets zero rows', async () => {
  for (const rows of [tk, sd, kurban]) assert.deepEqual(await readable(users.tanpa_otp, rows), [])
  assert.match((await users.tanpa_otp.db.rpc('laporan_ringkas', { dari: '2026-01-01', sampai: '2026-12-31' })).error.message, /masuk kembali/)
})

test('UT-05 (3.2) the committee sees its program only, and nothing after it closes', async () => {
  const own = divisionTables.filter((t) => !['mutasi_kas', 'hitung_kas', 'mutasi_bank_impor', 'rekonsiliasi'].includes(t))
  assert.deepEqual(await readable(committee, kurban), own)
  assert.deepEqual(await readable(committee, ramadhan), [])

  const head = await createUser('t-kepala-sos', [{ peran: 'kepala', id_divisi: id.SOS }])
  const close = (user) => user.db.rpc('tutup_program', { id: kurban.program })
  assert.match((await close(users.kepala)).error.message, /tidak ditemukan/)
  assert.match((await close(committee)).error.message, /tidak berwenang/)
  assert.match((await close(head)).error.message, /sisa dana/)
  await insertRow('mutasi_dana', { tanggal: '2026-03-02', id_divisi: id.SOS, id_program: kurban.program, id_jenis_dana: fund['Infaq per event'], nilai: -1000, sumber: 'pengajuan', id_sumber: kurban.pengajuan })
  const cairkan = { id_rekening_asal: kurban.account, dicairkan_pada: '2026-03-01', nomor_bukti: `UJI/${crypto.randomUUID()}` }
  assert.equal((await setup.from('pengajuan').update({ status: 'dicairkan', ...cairkan }).eq('id', kurban.pengajuan)).error, null)
  assert.match((await close(head)).error.message, /uang muka/)
  await setup.from('pengajuan').update({ status: 'selesai' }).eq('id', kurban.pengajuan)
  assert.equal((await close(head)).error, null)
  assert.deepEqual(await readable(committee, kurban), [])
})

test('UT-07 (3.2, A-6) pembina gets combined figures and no rows', async () => {
  for (const rows of [tk, sd, kurban]) assert.deepEqual(await readable(users.pembina, rows), [])
  const { data, error } = await users.pembina.db.rpc('laporan_ringkas', { dari: '2026-03-01', sampai: '2026-03-31' })
  assert.equal(error, null)
  assert.ok(data.gabungan && data.total.penerimaan >= 4000)
  assert.ok(data.rincian.length && data.rincian.every((r) => r.divisi === null && r.unit === null))
  assert.ok(data.dana.every((r) => r.divisi === null && r.program === null))
  const own = (await users.pembina.db.rpc('laporan_ringkas', { dari: '2026-03-01', sampai: '2026-03-31', id_divisi: id.SOS })).data
  assert.deepEqual([own.rincian, own.dana, own.kas], [[], [], null])
  assert.match((await users.admin.db.rpc('laporan_ringkas', { dari: '2026-03-01', sampai: '2026-03-31' })).error.message, /tidak berwenang/)
})

test('AK-3 the report stays inside the scope of the caller', async () => {
  const report = async (user, more) => (await user.db.rpc('laporan_ringkas', { dari: '2026-01-01', sampai: '2026-12-31', ...more })).data
  const own = await report(users.staf_tk)
  assert.ok(own.rincian.length && own.rincian.every((r) => r.unit === 'TK'))
  const peek = await report(users.staf_tk, { id_divisi: id.PDK, id_unit: id['PDK/SD'] })
  assert.deepEqual([peek.rincian, peek.dana, peek.kas.saldo_akhir], [[], [], 0])
  assert.ok((await report(users.ketua)).rincian.some((r) => r.unit === 'SD'))
})

test('UT-08 (AR-4) nobody writes to transactions, ledger, approvals, numbers or audit', async () => {
  const closed = [...TABLES, 'nomor_urut', 'jejak_audit', 'notifikasi', 'pengaturan', 'program', 'penugasan']
  for (const user of [...Object.values(users), committee]) {
    await Promise.all(
      closed.map(async (table) => {
        const column = table === 'nomor_urut' ? 'jenis' : 'id'
        const write = user.db.from(table)
        for (const attempt of [write.insert({}), write.update({ dibuat_oleh: user.id }).not(column, 'is', null), write.delete().not(column, 'is', null)]) {
          assert.equal((await attempt).error?.code, '42501', table)
        }
      }),
    )
  }
  for (const table of ['mutasi_kas', 'mutasi_dana', 'jejak_audit']) {
    assert.equal((await setup.from(table).delete().not('id', 'is', null)).error?.code, '42501', `secret key ${table}`)
  }
})

test('NF-2 attachments: registered path, owner scope, type and size', async () => {
  const jpg = new Blob([new Uint8Array([255, 216, 255, 1])], { type: 'image/jpeg' })
  const files = (user) => user.db.storage.from('bukti')
  const register = (user, more) => user.db.rpc('daftarkan_lampiran', { sumber: 'penerimaan', id_sumber: tk.penerimaan, tipe: 'image/jpeg', ukuran: 4, ...more })

  assert.match((await register(users.staf)).error.message, /tidak ditemukan/)
  assert.match((await register(users.bendahara)).error.message, /tidak ditemukan/)
  assert.match((await register(users.pengawas)).error.message, /tidak berwenang/)
  assert.match((await register(users.staf_tk, { ukuran: 3_000_000 })).error.message, /2 MB/)
  assert.match((await register(users.staf_tk, { tipe: 'text/html' })).error.message, /JPG/)
  const { data: path } = await register(users.staf_tk)
  assert.match(path, new RegExp(`^penerimaan/${tk.penerimaan}/[0-9a-f-]{36}\\.jpg$`))

  assert.ok((await files(users.staf).upload(path, jpg)).error, 'another user cannot upload to it')
  assert.ok((await files(users.staf_tk).upload(`penerimaan/${tk.penerimaan}/${crypto.randomUUID()}.jpg`, jpg)).error, 'unregistered path')
  assert.equal((await files(users.staf_tk).upload(path, jpg)).error, null)
  assert.ok((await files(users.staf_tk).upload(path, jpg, { upsert: true })).error, 'files never change')
  assert.equal((await files(users.staf_tk).remove([path])).data?.length ?? 0, 0)

  for (const user of [users.staf_tk, users.kepala, users.bendahara, users.pengawas]) {
    assert.equal((await files(user).createSignedUrl(path, 60)).error, null)
  }
  for (const user of [users.staf, users.pembina, users.admin, users.tanpa_otp, committee]) {
    assert.ok((await files(user).createSignedUrl(path, 60)).error)
  }
  const big = new Blob([new Uint8Array(2_200_000)], { type: 'image/jpeg' })
  const { data: bigPath } = await register(users.staf_tk)
  assert.ok((await files(users.staf_tk).upload(bigPath, big)).error)
  await setup.from('penerimaan').update({ status: 'menunggu_verifikasi' }).eq('id', tk.penerimaan)
  assert.match((await register(users.staf_tk)).error.message, /tidak bisa diubah/)
})

test('AK-4 every policy and every callable function checks the session', () => {
  assert.equal(
    sql(`select coalesce(string_agg(tablename || '.' || policyname, ', '), '') from pg_policies where schemaname in ('public', 'storage')
      and not coalesce(qual, with_check) like '%sesi_sah%'`),
    '',
  )
  assert.equal(
    sql(`select string_agg(proname, ', ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace
      and has_function_privilege('authenticated', oid, 'execute') and prosrc !~ 'wajib_peran|sesi_sah'`),
    // Helpers used inside policies, which only return facts about the caller, and the one function open to anon (6.4).
    'catat_gagal_masuk, divisi_dipimpin, divisi_penuh, hari_ini, lihat_semua, program_panitia, punya_peran, sesi_sah, tenggat_lpj, unit_terbatas',
  )
  assert.equal(
    sql(`select coalesce(string_agg(proname, ', '), '') from pg_proc where pronamespace = 'public'::regnamespace
      and prosecdef and not coalesce(proconfig::text like '%search_path=%', false)`),
    '',
  )
})
