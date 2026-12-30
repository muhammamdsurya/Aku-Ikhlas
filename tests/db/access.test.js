import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { createUser, loadUnits, setup, sql } from './helpers.js'

let id, admin, staff
before(async () => {
  id = await loadUnits()
  ;[admin, staff] = await Promise.all([
    createUser('admin', [{ peran: 'admin' }]),
    createUser('staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]),
  ])
})
const count = async (db, table) => {
  const { data, error } = await db.from(table).select('*')
  assert.equal(error, null)
  return data.length
}
const assign = (data) => admin.db.rpc('simpan_penugasan', { data })
const ownAssignment = async (user) =>
  (await setup.from('penugasan').select('id').eq('id_pengguna', user.id).limit(1).single()).data.id

test('UT-06 (3.2) admin cannot save an assignment for themselves', async () => {
  const attempts = [
    { id_pengguna: admin.id, peran: 'bendahara' },
    { id: await ownAssignment(admin), id_pengguna: staff.id, peran: 'ketua' },
    { id: await ownAssignment(staff), id_pengguna: admin.id, peran: 'ketua' },
  ]
  for (const data of attempts) assert.match((await assign(data)).error?.message ?? '', /penugasan sendiri/)

  const other = await assign({ id_pengguna: staff.id, peran: 'staf', id_divisi: id.SOS, berakhir: '2027-12-31' })
  assert.equal(other.error, null)
})

test('UT-09 (AK-1) every public table has RLS', () => {
  assert.equal(
    sql(`select coalesce(string_agg(relname, ', '), '') from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`),
    '',
  )
})

test('AR-2 only nama_pengguna skips security_invoker', () => {
  assert.equal(
    sql(`select string_agg(relname, ', ') from pg_class where relnamespace = 'public'::regnamespace
      and relkind = 'v' and not coalesce(reloptions::text ilike '%security_invoker=true%', false)`),
    'nama_pengguna',
  )
})

test('6.4 anon has no access to public functions and tables', () => {
  assert.equal(
    sql(`select coalesce(string_agg(proname, ', '), '') from pg_proc
      where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')`),
    'catat_gagal_masuk', // named in 6.4
  )
  assert.equal(
    sql(`select coalesce(string_agg(relname, ', '), '') from pg_class where relnamespace = 'public'::regnamespace
      and relkind in ('r', 'v') and has_table_privilege('anon', oid, 'select, insert, update, delete')`),
    '',
  )
})

test('3.5 staff sees only their own rows and cannot write access tables', async () => {
  assert.equal(await count(staff.db, 'pengguna'), 1)
  const { data } = await staff.db.from('penugasan').select('id_pengguna')
  assert.ok(data.length > 0 && data.every((p) => p.id_pengguna === staff.id))
  assert.ok((await count(staff.db, 'nama_pengguna')) >= 2)
  for (const table of ['kode_otp', 'perangkat_terverifikasi', 'sesi_lolos_otp']) {
    assert.equal((await staff.db.from(table).select('*')).error?.code, '42501', table)
  }
  const insert = await staff.db.from('penugasan').insert({ id_pengguna: staff.id, peran: 'ketua', mulai: '2026-01-01' })
  assert.equal(insert.error?.code, '42501')
  assert.equal((await staff.db.from('divisi').insert({ kode: 'XXX', nama: 'Uji' })).error?.code, '42501')
  assert.match((await staff.db.rpc('simpan_penugasan', { data: {} })).error.message, /tidak berwenang/)
})

test('AK-4 admin without OTP gets zero rows', async () => {
  const noOtp = await createUser('admin-tanpa-otp', [{ peran: 'admin' }], { otp: false })
  assert.equal(await count(noOtp.db, 'divisi'), 0)
  assert.match((await noOtp.db.rpc('simpan_penugasan', { data: {} })).error.message, /masuk kembali/)

})

test('UT-03 (AK-4) a deactivated user gets zero rows and every function refuses', async () => {
  const [leaver, exAdmin] = await Promise.all([
    createUser('staf-keluar', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('admin-keluar', [{ peran: 'admin' }]),
  ])
  const tables = ['divisi', 'unit', 'pengguna', 'penugasan', 'nama_pengguna']
  for (const t of tables) assert.ok((await count(leaver.db, t)) > 0, t)

  const off = await admin.db.from('pengguna').update({ aktif: false }).in('id', [leaver.id, exAdmin.id]).select('id')
  assert.equal(off.data.length, 2)
  for (const user of [leaver, exAdmin]) {
    for (const t of tables) assert.equal(await count(user.db, t), 0, t)
    assert.equal((await user.db.rpc('sesi_sah')).data, false)
    assert.match((await user.db.rpc('simpan_penugasan', { data: {} })).error.message, /masuk kembali/)
    assert.match((await user.db.rpc('cabut_perangkat', { id_pengguna: user.id })).error.message, /masuk kembali/)
  }
})

test('AK-9 assignments apply only between mulai and berakhir', async () => {
  const user = await createUser('kepala-sementara', [
    { peran: 'kepala', id_divisi: id.SOS, berakhir: '2026-01-31' },
    { peran: 'kepala', id_divisi: id.DKM, mulai: '2099-01-01' },
    { peran: 'kepala', id_divisi: id.SAR },
    { peran: 'sekretaris' },
    { peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/SD'] },
  ])
  assert.deepEqual((await user.db.rpc('divisi_penuh')).data.sort(), [id.SAR, id.UMU].sort())
  assert.deepEqual((await user.db.rpc('unit_terbatas')).data, [id['PDK/SD']])
})

test('5.1 role scope, unit ownership and dates are enforced', async () => {
  const save = async (data) => (await assign({ id_pengguna: staff.id, ...data })).error.message
  assert.match(await save({ peran: 'staf' }), /Cakupan/)
  assert.match(await save({ peran: 'staf', id_divisi: id.DKM, id_unit: id['PDK/TK'] }), /tidak cocok/)
  assert.match(await save({ peran: 'kepala', id_divisi: id.DKM, mulai: '2026-02-01', berakhir: '2026-01-01' }), /tanggal/)
})

test('FR-1.4 a division in use cannot be deleted', async () => {
  assert.equal((await admin.db.from('divisi').delete().eq('id', id.PDK)).error?.code, '23503')
})
