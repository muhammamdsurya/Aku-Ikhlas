import { useState } from 'react'

/** [{ busy, error }, run]. run(action) returns true when the action did not throw. */
export function useAction() {
  const [state, setState] = useState({ busy: false, error: '' })
  async function run(action) {
    setState({ busy: true, error: '' })
    try {
      await action()
      setState({ busy: false, error: '' })
      return true
    } catch (e) {
      setState({ busy: false, error: e.message })
      return false
    }
  }
  return [state, run]
}
