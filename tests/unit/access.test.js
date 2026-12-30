import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isCurrent, resolveScopes } from '../../src/lib/access.js'

const umu = { id: 'umu', nama: 'Sekretariat & Umum' }
const pdk = { id: 'pdk', nama: 'Pendidikan' }
const dkm = { id: 'dkm', nama: 'DKM' }
const scopes = (...a) => resolveScopes(a, umu).map((s) => [s.label, s.roles.join()])

test('FR-1.6 8.3 division choices and role priority', () => {
  assert.deepEqual(scopes({ peran: 'staf', divisi: pdk, unit: { nama: 'TK' } }), [['Pendidikan, TK', 'staf']])
  assert.deepEqual(
    scopes({ peran: 'staf', divisi: pdk, unit: { nama: 'TK' } }, { peran: 'staf', divisi: pdk, unit: { nama: 'SD' } }),
    [['Pendidikan', 'staf']],
  )
  assert.deepEqual(scopes({ peran: 'sekretaris' }, { peran: 'staf', divisi: dkm }), [
    ['Sekretariat & Umum', 'sekretaris'],
    ['DKM', 'staf'],
  ])
  assert.deepEqual(scopes({ peran: 'kepala', divisi: dkm }, { peran: 'bendahara' }), [
    ['Semua divisi', 'bendahara'],
    ['DKM', 'bendahara,kepala'],
  ])
  assert.deepEqual(scopes({ peran: 'admin' }, { peran: 'staf', divisi: dkm }), [['DKM', 'staf,admin']])
  assert.deepEqual(scopes({ peran: 'admin' }), [['Admin sistem', 'admin']])
  const program = { id: 'k', nama: 'Kurban', id_divisi: 'dkm', id_unit: null }
  assert.deepEqual(scopes({ peran: 'panitia', program }, { peran: 'panitia', program: null }), [['Kurban', 'panitia']])
  assert.deepEqual(scopes(), [])
})

test('AK-9 assignment dates are inclusive', () => {
  const a = { mulai: '2026-01-10', berakhir: '2026-01-20' }
  assert.deepEqual(['2026-01-09', '2026-01-10', '2026-01-20', '2026-01-21'].map((d) => isCurrent(a, d)), [false, true, true, false])
})
