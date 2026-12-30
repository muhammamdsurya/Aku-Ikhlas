'use client'
import Image from 'next/image'
import { useEffect, useMemo, useState } from 'react'
import { Camera, FileText, ImagePlus, X } from 'lucide-react'
import { prepareFile } from '@/lib/files'
import { Notice } from './form'

const option =
  'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-tombol border border-dashed border-utama bg-white px-3 text-sm font-semibold text-utama transition-colors hover:bg-utama-muda/40 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-aksen'

/** Photos and PDF, shrunk before they are kept. The camera opens directly on phones (UI-5). */
export default function PhotoInput({ label, files, onChange }) {
  const [state, setState] = useState({})
  async function add(event) {
    const chosen = [...event.target.files]
    event.target.value = ''
    setState({ busy: true })
    try {
      onChange([...files, ...(await Promise.all(chosen.map(prepareFile)))])
      setState({})
    } catch (e) {
      setState({ error: e.message })
    }
  }
  return (
    <fieldset className="grid gap-2" aria-busy={state.busy}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        <label className={option}>
          <Camera className="size-5" aria-hidden="true" />
          Kamera
          <input type="file" accept="image/*" capture="environment" onChange={add} className="sr-only" />
        </label>
        <label className={option}>
          <ImagePlus className="size-5" aria-hidden="true" />
          Pilih berkas
          <input type="file" accept="image/*,application/pdf" multiple onChange={add} className="sr-only" />
        </label>
      </div>
      <Notice>{state.error}</Notice>
      {files.length > 0 && (
        <ul className="grid grid-cols-4 gap-3 sm:grid-cols-6">
          {files.map((file, i) => (
            <Preview key={i} file={file} onRemove={() => onChange(files.filter((f) => f !== file))} />
          ))}
        </ul>
      )}
    </fieldset>
  )
}

function Preview({ file, onRemove }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <li className="relative aspect-square">
      <span className="relative grid size-full place-items-center overflow-hidden rounded-tombol bg-gray-100">
        {file.type === 'application/pdf' ? <FileText className="size-7 text-utama" aria-label="PDF" /> : <Image src={url} alt="" fill className="object-cover" />}
      </span>
      <button type="button" onClick={onRemove} aria-label="Hapus berkas" className="absolute -top-3 -right-3 grid size-12 place-items-center">
        <span className="grid size-7 place-items-center rounded-full bg-teks text-white shadow">
          <X className="size-4" aria-hidden="true" />
        </span>
      </button>
    </li>
  )
}
