const TEAL = [19, 78, 74]
const GRAY = [75, 85, 99]
const RED = [185, 28, 28]

async function logo() {
  const image = await createImageBitmap(await (await fetch('/lambang.png')).blob(), { resizeWidth: 160, resizeHeight: 160, resizeQuality: 'high' })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 160
  canvas.getContext('2d').drawImage(image, 0, 0)
  return canvas.toDataURL('image/png')
}

/** Document with the foundation header. Returns the document and the height below the header. */
export async function newPdf({ title, side, ...options }) {
  const [{ jsPDF }, image] = await Promise.all([import('jspdf'), logo()])
  const doc = new jsPDF({ unit: 'mm', compress: true, ...options })
  const width = doc.internal.pageSize.getWidth()
  doc.setFillColor(...TEAL).rect(0, 0, width, 26, 'F')
  doc.addImage(image, 'PNG', 10, 5, 16, 16)
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(14).text('Yayasan Al-Ikhlas', 30, 12)
  doc.setFont('helvetica', 'normal').setFontSize(11).text(title, 30, 18.5)
  if (side) doc.setFont('helvetica', 'bold').text(side, width - 10, 15, { align: 'right' })
  doc.setTextColor(31, 41, 55).setFont('helvetica', 'normal')
  return { doc, width, top: 36 }
}

/** Label and value lines. Returns the height below them. */
export function pdfLines(doc, items, y, width) {
  doc.setFontSize(11)
  for (const [label, value] of items) {
    if (!value) continue
    const lines = doc.splitTextToSize(String(value), width - 62)
    doc.setTextColor(...GRAY).setFont('helvetica', 'normal').text(label, 10, y)
    doc.setTextColor(31, 41, 55).setFont('helvetica', 'bold').text(lines, 52, y)
    y += 7 + (lines.length - 1) * 5
  }
  return y
}

export function pdfAmount(doc, text, y, width) {
  doc.setFillColor(204, 251, 241).roundedRect(10, y, width - 20, 14, 2, 2, 'F')
  doc.setTextColor(...TEAL).setFont('helvetica', 'bold').setFontSize(16).text(text, 15, y + 9.3)
  return y + 22
}

export function pdfStamp(doc, text) {
  const { width, height } = { width: doc.internal.pageSize.getWidth(), height: doc.internal.pageSize.getHeight() }
  doc.saveGraphicsState()
  doc.setGState(new doc.GState({ opacity: 0.35 }))
  doc.setTextColor(...RED).setFont('helvetica', 'bold').setFontSize(90).text(text, width / 2, height / 2 + 30, { align: 'center', angle: 20 })
  doc.restoreGraphicsState()
}

/** Printed by and page number on every page (FR-6.7). */
export function pdfFooter(doc, text) {
  const { width, height } = { width: doc.internal.pageSize.getWidth(), height: doc.internal.pageSize.getHeight() }
  const pages = doc.getNumberOfPages()
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GRAY)
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    doc.text(text, 10, height - 8)
    doc.text(`${page} / ${pages}`, width - 10, height - 8, { align: 'right' })
  }
}

export function pdfHeading(doc, text, y) {
  doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...TEAL).text(text, 10, y + 2)
  return y + 3
}

export const pdfFile = (doc, name) => new File([doc.output('blob')], name, { type: 'application/pdf' })

/** Table in the house style. `right` lists the columns with amounts, `strong` the bold rows. Returns the height below it. */
export async function pdfTable(doc, y, { head, body, foot, right = [], strong = [] }) {
  const { default: autoTable } = await import('jspdf-autotable')
  const align = (cells) => cells.map((content, i) => ({ content: content ?? '', styles: right.includes(i) ? { halign: 'right' } : {} }))
  autoTable(doc, {
    startY: y + 2,
    margin: { left: 10, right: 10, bottom: 16 },
    rowPageBreak: 'avoid',
    head: [align(head)],
    body: body.map(align),
    foot: foot && [align(foot)],
    showFoot: 'lastPage',
    styles: { font: 'helvetica', fontSize: 9.5, cellPadding: 2.2, textColor: [31, 41, 55] },
    headStyles: { fillColor: TEAL, textColor: 255 },
    footStyles: { fillColor: [204, 251, 241], textColor: TEAL },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    didParseCell: ({ section, row, cell }) => {
      if (section === 'body' && strong.includes(row.index)) cell.styles.fontStyle = 'bold'
    },
  })
  return doc.lastAutoTable.finalY + 6
}
