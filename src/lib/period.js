import { addMonths, formatMonth, monthEnd } from './format.js'

export const yearRange = (iso) => [`${iso.slice(0, 4)}-01-01`, `${iso.slice(0, 4)}-12-31`]
export const monthRange = (iso) => [`${iso.slice(0, 7)}-01`, monthEnd(iso)]

/** Whole 'month', whole 'year', or 'custom'. */
export function periodKind({ from, to }) {
  const is = (range) => range.join() === [from, to].join()
  return is(yearRange(from)) ? 'year' : is(monthRange(from)) ? 'month' : 'custom'
}

/** The year before a year, else the month before. */
export const previousRange = (filter) =>
  periodKind(filter) === 'year' ? yearRange(addMonths(filter.from, -12)) : monthRange(addMonths(`${filter.from.slice(0, 7)}-01`, -1))

/** For file names: 'April 2025', '2025' or '2025-04-01 2025-04-20' */
export const periodName = (filter) =>
  ({ month: formatMonth(filter.from), year: filter.from.slice(0, 4), custom: `${filter.from} ${filter.to}` })[periodKind(filter)]
