/** Code for a new division, from its name: 'Humas' to 'HUM'. A code in use gets another letter, then a number. */
export function divisionCode(name, taken) {
  if (!name.trim()) return ''
  const letters = name.normalize('NFD').toUpperCase().replace(/^\s*(DIVISI|BIDANG)\s+(?=\S)/, '').replace(/[^A-Z]/g, '')
  const base = letters.slice(0, 3) || 'DIV'
  const next = [...letters.slice(3)].map((letter) => base.slice(0, 2) + letter)
  const numbered = Array.from({ length: 98 }, (_, i) => base + (i + 2))
  return [base, ...next, ...numbered].find((code) => !taken.includes(code)) ?? ''
}
