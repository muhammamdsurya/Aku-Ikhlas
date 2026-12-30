import { uploadFiles } from './files'
import { rpc } from './rpc'

/** Saves the draft with its items and files, then sends it. Safe to repeat (UG-10). */
export async function saveRequest({ data, items, files }, send) {
  const saved = await rpc('simpan_pengajuan', { data, rincian: items })
  if (!['draf', 'dikembalikan'].includes(saved.status)) return saved
  await uploadFiles('pengajuan', saved.id, files)
  if (send) await rpc('ajukan_pengajuan', { id: saved.id })
  return saved
}
