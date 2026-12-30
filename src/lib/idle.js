// FR-1.7: sign out after 30 idle minutes. Kept in localStorage so tabs share it and it survives a restart.
const KEY = 'last_activity'
const LIMIT = 30 * 60 * 1000

export const touch = () => localStorage.setItem(KEY, Date.now())

export function isIdle() {
  const last = Number(localStorage.getItem(KEY))
  return last > 0 && Date.now() - last > LIMIT
}
