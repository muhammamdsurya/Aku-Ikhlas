import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { connectUser, createUser, loadUnits, mailedCode, setup, signIn } from './helpers.js'

let id, admin, staff
before(async () => {
  id = await loadUnits()
  ;[admin, staff] = await Promise.all([
    createUser('otp-admin', [{ peran: 'admin' }]),
    createUser('otp-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
  ])
})
const call = async (user, name, body = {}) => {
  const { data, error } = await user.db.functions.invoke(name, { body })
  return error ? { httpStatus: error.context?.status, ...(await error.context?.json?.()) } : data
}
const valid = async (user) => (await user.db.rpc('sesi_sah')).data
const wrong = (code) => (code === '111111' ? '222222' : '111111')

test('FR-1.2 new device needs a code, a verified device does not', async () => {
  const user = await createUser('otp-bendahara', [{ peran: 'bendahara' }], { otp: false })
  assert.equal(await valid(user), false)
  assert.equal((await call(user, 'verifikasi-otp', { token_perangkat: 'unknown' })).status, 'perlu_otp')
  assert.equal((await call(user, 'kirim-otp')).status, 'terkirim')

  const code = await mailedCode(user.email)
  const { data: stored } = await setup.from('kode_otp').select('hash_kode, dibuat_pada, kedaluwarsa').eq('id_pengguna', user.id).single()
  assert.ok(!stored.hash_kode.includes(code))
  assert.equal(new Date(stored.kedaluwarsa) - new Date(stored.dibuat_pada), 5 * 60_000)

  assert.equal((await call(user, 'verifikasi-otp', { kode: wrong(code) })).status, 'salah')
  const { data: audit } = await setup.from('jejak_audit').select('tindakan').eq('id_pengguna', user.id)
  assert.deepEqual(audit, [{ tindakan: 'otp_gagal' }])

  const passed = await call(user, 'verifikasi-otp', { kode: code })
  assert.equal(passed.status, 'lolos')
  assert.equal(await valid(user), true)

  const again = await signIn(user.email, user.password)
  assert.equal(await valid(again), false)
  assert.equal((await call(again, 'verifikasi-otp', { kode: code })).status, 'kedaluwarsa')
  assert.equal((await call(again, 'verifikasi-otp', { token_perangkat: passed.token_perangkat })).status, 'lolos')
  assert.equal(await valid(again), true)

  // cabut_perangkat ends both the session and the trusted device
  assert.match((await staff.db.rpc('cabut_perangkat', { id_pengguna: user.id })).error.message, /tidak berwenang/)
  assert.equal((await admin.db.rpc('cabut_perangkat', { id_pengguna: user.id })).error, null)
  assert.equal(await valid(again), false)
  assert.equal((await call(again, 'verifikasi-otp', { token_perangkat: passed.token_perangkat })).status, 'perlu_otp')
})

test('FR-1.2 five wrong attempts lock the code, three requests per 15 minutes', async () => {
  const user = await createUser('otp-ketua', [{ peran: 'ketua' }], { otp: false })
  await call(user, 'kirim-otp')
  const code = await mailedCode(user.email)
  const guesses = await Promise.all(Array.from({ length: 8 }, () => call(user, 'verifikasi-otp', { kode: wrong(code) })))
  assert.equal(guesses.filter((g) => g.status === 'salah').length, 5)
  assert.equal((await call(user, 'verifikasi-otp', { kode: code })).status, 'habis')

  const more = await Promise.all(Array.from({ length: 4 }, () => call(user, 'kirim-otp')))
  assert.equal(more.filter((m) => m.status === 'terkirim').length, 2)
  assert.equal(more.filter((m) => m.status === 'terlalu_sering').length, 2)
})

test('FR-1.2 staff needs no code, a disabled account gets none', async () => {
  assert.equal((await call(staff, 'kirim-otp')).status, 'lolos')
  const off = await createUser('otp-nonaktif', [{ peran: 'bendahara' }], { otp: false })
  await setup.from('pengguna').update({ aktif: false }).eq('id', off.id)
  assert.equal((await call(off, 'kirim-otp')).status, 'nonaktif')
  assert.equal((await call(off, 'verifikasi-otp', { kode: '123456' })).status, 'nonaktif')
})

test('FR-1.2 OTP functions are closed to users', async () => {
  for (const [name, args] of [
    ['buat_otp', { akun: staff.id, hash: 'x' }],
    ['cek_otp', { akun: staff.id, sesi: staff.id, hash: 'x', hash_perangkat: 'x' }],
    ['cek_perangkat', { akun: staff.id, sesi: staff.id, hash: 'x' }],
  ]) {
    assert.equal((await admin.db.rpc(name, args)).error?.code, '42501', name)
  }
  assert.ok((await admin.db.from('email_terkirim').select('*')).error)
  assert.equal((await admin.db.from('jejak_audit').select('*')).data.length, 0)
})

test('FR-1.3 only admin creates users, who set their own password with a code', async () => {
  const email = `baru.${crypto.randomUUID().slice(0, 8)}@uji.test`
  assert.equal((await call(staff, 'buat-pengguna', { nama: 'Baru', email })).httpStatus, 403)
  assert.match((await call(admin, 'buat-pengguna', { nama: '', email })).pesan, /Isi nama/)
  const { id: newId } = await call(admin, 'buat-pengguna', { nama: 'Pengguna Baru', email })
  assert.ok(newId)
  assert.match((await call(admin, 'buat-pengguna', { nama: 'Dobel', email })).pesan, /sudah terdaftar/)

  const db = connectUser()
  assert.equal((await db.auth.resetPasswordForEmail(email)).error, null)
  const token = await mailedCode(email)
  assert.equal((await db.auth.verifyOtp({ email, token, type: 'recovery' })).error, null)
  assert.equal((await db.auth.updateUser({ password: 'pendek' })).error?.code, 'weak_password')
  const password = crypto.randomUUID()
  assert.equal((await db.auth.updateUser({ password })).error, null)
  assert.equal(await valid(await signIn(email, password)), true)
})

test('FR-1.3 the public cannot sign up and the mail hook rejects unsigned calls', async () => {
  const db = connectUser()
  assert.ok((await db.auth.signUp({ email: 'asing@uji.test', password: crypto.randomUUID() })).error)
  assert.equal((await call({ db }, 'kirim-email-auth', { user: { email: 'x@uji.test' } })).httpStatus, 401)
})
