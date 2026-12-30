import { useSearchParams } from 'next/navigation'

const NONE = '00000000-0000-0000-0000-000000000000'

/** ?id= as a valid uuid. Anything else matches no row, so the page says "Data tidak ditemukan" (AK-2). */
export function useIdParam() {
  const id = useSearchParams().get('id') ?? ''
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : NONE
}
