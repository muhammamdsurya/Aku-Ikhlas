// Profile and form choices for offline use (PW-3): names only, no money. Gone when the session ends (PW-5).
const PREFIX = 'cache:'

export const store = (name, value) => localStorage.setItem(PREFIX + name, JSON.stringify(value))
export const recall = (name) => JSON.parse(localStorage.getItem(PREFIX + name))

/** Runs `load` and keeps its answer. Without internet, returns the kept one. */
export async function remember(name, load) {
  const saved = recall(name)
  if (saved && !navigator.onLine) return saved
  try {
    const value = await load()
    store(name, value)
    return value
  } catch (error) {
    if (saved && error.offline) return saved
    throw error
  }
}

export const forget = () =>
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => localStorage.removeItem(key))
