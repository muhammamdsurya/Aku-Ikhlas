'use client'
import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function PasswordInput({ className = '', ...props }) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <div className="relative">
      <input type={visible ? 'text' : 'password'} className={`${className} pr-12`} {...props} />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
        className="absolute inset-y-0 right-0 grid size-12 place-items-center rounded-tombol text-gray-600"
      >
        <Icon className="size-5" aria-hidden="true" />
      </button>
    </div>
  )
}
