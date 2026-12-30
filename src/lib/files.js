import { rpc } from './rpc'
import { supabase } from './supabase'

const LIMIT = 2 * 1024 * 1024
const GOAL = 300 * 1024 // PRD 4.4
export const bucket = () => supabase.storage.from('bukti')

/** Shrinks a photo on the phone. PDF files stay as they are. */
export async function prepareFile(file) {
  if (file.type === 'application/pdf') {
    if (file.size > LIMIT) throw new Error('PDF terlalu besar. Maksimal 2 MB.')
    return file
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Gunakan foto JPG, PNG, atau PDF.')
  })
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff' // see-through PNG
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  let blob
  for (const quality of [0.8, 0.6, 0.4]) {
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob.size <= GOAL) break
  }
  return blob
}

const sent = new WeakMap() // a retry skips files that already arrived

export const uploadFiles = (source, id, files) =>
  Promise.all(
    files.map(async (file) => {
      if (sent.get(file) === id) return
      const path = await rpc('daftarkan_lampiran', { sumber: source, id_sumber: id, tipe: file.type, ukuran: file.size })
      const { error } = await bucket().upload(path, file, { contentType: file.type })
      if (error) throw Object.assign(new Error('Foto gagal dikirim. Coba lagi.'), { offline: !navigator.onLine })
      sent.set(file, id)
    }),
  )

/** Every document leaves the app through here, so exports are on record (FR-7.2). */
export async function shareFile(file) {
  await logExport(file.name)
  if (navigator.canShare?.({ files: [file] })) {
    return navigator.share({ files: [file], title: file.name }).catch((e) => {
      if (e.name !== 'AbortError') downloadFile(file)
    })
  }
  downloadFile(file)
}

export const logExport = (name) => rpc('catat_kejadian', { tindakan: 'ekspor', rincian: { berkas: name } })

export function downloadFile(file) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
