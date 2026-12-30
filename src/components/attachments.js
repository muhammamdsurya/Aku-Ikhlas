'use client'
import Image from 'next/image'
import { useState } from 'react'
import { ExternalLink, FileText, ImageOff } from 'lucide-react'
import { bucket } from '@/lib/files'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import { Modal } from './form'

/** Files of one row. Links live 60 seconds (NF-2), so opening one asks for a new link. */
export default function Attachments({ source, id, title = 'Bukti', empty }) {
  const files = useQuery(async () => {
    const rows = await supabase.from('lampiran').select('id, jalur_file, tipe').eq('sumber', source).eq('id_sumber', id).order('dibuat_pada')
    if (rows.error || !rows.data.length) return rows
    const links = await bucket().createSignedUrls(rows.data.map((f) => f.jalur_file), 60)
    if (links.error) return links
    // A row without a link was registered but never uploaded
    return { data: rows.data.map((f, i) => ({ ...f, url: links.data[i].signedUrl })).filter((f) => f.url) }
  }, [source, id])
  const [open, setOpen] = useState(null)

  async function view(file) {
    setOpen(file)
    const { data } = await bucket().createSignedUrl(file.jalur_file, 60)
    if (data) setOpen({ ...file, url: data.signedUrl })
  }

  if (files.error) return <p className="text-sm font-medium text-bahaya">Bukti gagal dimuat</p>
  if (!files.data) return <div className="size-24 animate-pulse rounded-tombol bg-gray-200/70" />
  if (!files.data.length) {
    return empty ? (
      <p className="flex items-center gap-2 text-sm text-gray-600">
        <ImageOff className="size-5" aria-hidden="true" />
        {empty}
      </p>
    ) : null
  }
  return (
    <>
      <ul aria-label={title} className="flex flex-wrap gap-3">
        {files.data.map((f, i) => (
          <li key={f.id}>
            <button
              type="button"
              onClick={() => view(f)}
              aria-label={`Buka ${title.toLowerCase()} ${i + 1}`}
              className="relative grid size-24 place-items-center overflow-hidden rounded-tombol bg-gray-100 ring-1 ring-gray-200 transition duration-200 hover:ring-2 hover:ring-utama"
            >
              {f.tipe === 'application/pdf' ? <FileText className="size-9 text-utama" aria-hidden="true" /> : <Image src={f.url} alt="" fill className="object-cover" />}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Modal title={title} onClose={() => setOpen(null)}>
          {open.tipe === 'application/pdf' ? null : (
            <div className="relative h-[60dvh]">
              <Image src={open.url} alt={title} fill className="object-contain" />
            </div>
          )}
          <a href={open.url} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol bg-utama-muda px-5 font-semibold text-utama-gelap">
            <ExternalLink className="size-5" aria-hidden="true" />
            Buka berkas
          </a>
        </Modal>
      )}
    </>
  )
}
