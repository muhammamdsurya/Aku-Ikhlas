/** [[key, rows], ...]. Object.groupBy is missing on iPhones before iOS 17.4. */
export function groupBy(rows, key) {
  const groups = new Map()
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row])
  return [...groups]
}
