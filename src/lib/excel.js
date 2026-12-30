// Loaded on demand, most pages never need Excel.

/** First sheet as rows of cells. */
export async function readSheet(file) {
  const { readSheet } = await import('read-excel-file/browser')
  return readSheet(file)
}

/** Sheets: [{ sheet, data, columns }]. Cells are values or { value, ...style }. */
export async function saveExcel(fileName, sheets) {
  const { default: write } = await import('write-excel-file/browser')
  await write(sheets).toFile(fileName)
}

export const headerRow = (names) => names.map((value) => ({ value, fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: '#0F766E' }))
