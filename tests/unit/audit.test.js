import assert from 'node:assert/strict'
import { test } from 'node:test'
import { auditChanges } from '../../src/lib/audit.js'

test('FR-7.3 shows changed fields only, with names instead of ids', () => {
  const user = crypto.randomUUID()
  assert.deepEqual(
    auditChanges(
      { nilai_lama: { id: 'x', nilai: 1000, status: 'draf', alasan: null, id_pemohon: null }, nilai_baru: { id: 'x', nilai: 1000, status: 'ditolak', alasan: '', id_pemohon: user } },
      { [user]: 'Umar' },
    ),
    [['status', 'draf', 'ditolak'], ['pemohon', null, 'Umar']],
  )
  assert.deepEqual(auditChanges({ nilai_lama: null, nilai_baru: { aktif: false, isi: { a: 1 } } }), [['aktif', null, 'tidak'], ['isi', null, '{"a":1}']])
  assert.deepEqual(auditChanges({ nilai_lama: null, nilai_baru: null }), [])
})
