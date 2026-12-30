import { useEffect, useState } from 'react'

/** Runs a Supabase query. Neither data nor error means loading. */
export function useQuery(query, deps = []) {
  const [state, setState] = useState({})
  const [run, setRun] = useState(0)
  useEffect(() => {
    let live = true
    query().then(({ data, error }) => live && setState(error ? { error } : { data }))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, ...deps])
  return { ...state, reload: () => setRun((n) => n + 1) }
}
