import { useEffect, useState } from 'react'

const OFFLINE = { error: new Error('offline') }

/** Runs a Supabase query. Neither data nor error means loading. Offline it fails at once and runs again when the
    internet is back, unless `offline` says the query can answer by itself. */
export function useQuery(query, deps = [], { offline = false } = {}) {
  const [state, setState] = useState({})
  const [run, setRun] = useState(0)
  useEffect(() => {
    let live = true
    const answer = navigator.onLine || offline ? query() : Promise.resolve(OFFLINE)
    answer.then(({ data, error }) => live && setState(error ? { error } : { data }))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, ...deps])
  const failed = !!state.error
  useEffect(() => {
    if (!failed) return
    const again = () => setRun((n) => n + 1)
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [failed])
  return { ...state, reload: () => setRun((n) => n + 1) }
}
