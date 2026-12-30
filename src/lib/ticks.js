/** Four to six round numbers that enclose min and max. */
export function niceTicks(min, max) {
  const rough = (max - min) / 4 || 1
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((n) => n * power).find((s) => s >= rough)
  const first = Math.floor(min / step)
  return Array.from({ length: Math.max(Math.ceil(max / step) - first, 1) + 1 }, (_, i) => (first + i) * step)
}
