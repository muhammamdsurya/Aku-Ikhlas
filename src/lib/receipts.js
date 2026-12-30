import { uploadFiles } from './files'
import { rpc } from './rpc'

/** Saves the draft with its photos, then sends it unless it looks like a duplicate (FR-3.5). Safe to repeat (UG-10). */
export async function saveReceipt({ data, files }, send) {
  const saved = await rpc('simpan_penerimaan', { data })
  if (saved.status !== 'draf') return saved
  await uploadFiles('penerimaan', saved.id, files)
  if (send && !saved.dugaan_ganda) await rpc('ajukan_penerimaan', { id: saved.id })
  return saved
}
