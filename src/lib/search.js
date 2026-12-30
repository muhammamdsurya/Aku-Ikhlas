/** PostgREST `or` filter for a text search. Characters with a meaning in the filter become wildcards. */
export function searchFilter(text, columns) {
  const pattern = `%${text.trim().replace(/[^\p{L}\p{N} .-]/gu, '_')}%`
  return columns.map((c) => `${c}.ilike."${pattern}"`).join(',')
}
