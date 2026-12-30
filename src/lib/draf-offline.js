import { useEffect, useState } from 'react'
import { saveReceipt } from './receipts'
import { saveRequest } from './requests'

// Drafts made without internet (PW-3): { id (id_klien), owner, kind, data, items?, files, saved }.
const STORE = 'draf'
const CHANGED = 'drafts-changed'
const SAVE = { penerimaan: saveReceipt, pengajuan: saveRequest }

const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(STORE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

async function run(mode, action) {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      const request = action(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
    if (mode === 'readwrite') window.dispatchEvent(new Event(CHANGED))
  }
}

/** Drafts are locked to the user who made them (PW-5). */
export const listDrafts = async (owner) => (await run('readonly', (s) => s.getAll())).filter((d) => d.owner === owner).sort((a, b) => a.saved - b.saved)
export const getDraft = async (id, owner) => (await listDrafts(owner)).find((d) => d.id === id)
export const removeDraft = (id) => run('readwrite', (s) => s.delete(id))
export const removeDrafts = async (owner) => {
  for (const { id } of await listDrafts(owner)) await removeDraft(id)
}

async function keep(draft) {
  try {
    await run('readwrite', (s) => s.put({ ...draft, saved: Date.now() }))
    navigator.storage?.persist?.() // asks the browser not to clean it up
  } catch {
    throw new Error('Draf gagal disimpan di HP ini. Jangan tutup halaman, coba lagi saat online.')
  }
}

/** Saves to the server. Without internet the draft stays on this phone and the answer is null.
    id_klien makes a second try safe (UG-10). ponytail: a photo may arrive twice if the answer to its upload got lost. */
export async function sendDraft(draft, send = true) {
  try {
    if (!navigator.onLine) throw Object.assign(new Error('offline'), { offline: true })
    const saved = await SAVE[draft.kind](draft, send)
    await removeDraft(draft.id).catch(() => {})
    return saved
  } catch (error) {
    if (!error.offline) throw error
    await keep(draft)
    return null
  }
}

export function useDrafts(owner) {
  const [drafts, setDrafts] = useState([])
  useEffect(() => {
    let live = true
    const load = () => listDrafts(owner).then((list) => live && setDrafts(list), () => {})
    load()
    window.addEventListener(CHANGED, load)
    return () => {
      live = false
      window.removeEventListener(CHANGED, load)
    }
  }, [owner])
  return drafts
}
