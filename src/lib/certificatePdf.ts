import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import {
  buildCertificateRecord,
  encodeCertificateToken,
  hoursPhrase,
  niceDate,
  periodLabel,
  verifyUrl,
  type CertificateInput,
  type CertificateRecord,
} from './certificate'
import { CERT_FONT, embedCertificateFonts } from './certificateFonts'

const INK: [number, number, number] = [17, 17, 17]
const PAPER: [number, number, number] = [247, 245, 239]
const SUN: [number, number, number] = [255, 212, 0]
const WHITE: [number, number, number] = [255, 255, 255]
const MUTED: [number, number, number] = [74, 74, 74]

export interface TextBlock {
  text: string
  x: number
  y: number
  maxWidth: number
  fontSize: number
  width: number
}

export interface CertificatePdf {
  doc: jsPDF
  record: CertificateRecord
  token: string
  url: string
  blocks: TextBlock[]
  pageWidth: number
  pageHeight: number
}

export async function makeCertificatePdf(input: CertificateInput): Promise<CertificatePdf> {
  const record = buildCertificateRecord(input)
  const token = await encodeCertificateToken(record)
  const url = verifyUrl(record, token)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  await embedCertificateFonts(doc)
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const blocks: TextBlock[] = []
  const ctx: DrawCtx = { doc, record, url, pageWidth, pageHeight, blocks }

  paintBackground(ctx)
  drawFrame(ctx)
  if (record.demo) drawWatermark(ctx)
  drawLetterhead(ctx)
  drawTitleAndName(ctx)
  drawStatement(ctx)
  drawDetailsGrid(ctx)
  drawSubjects(ctx)
  drawSignatures(ctx)
  await drawFooter(ctx)

  return { doc, record, token, url, blocks, pageWidth, pageHeight }
}

interface DrawCtx {
  doc: jsPDF
  record: CertificateRecord
  url: string
  pageWidth: number
  pageHeight: number
  blocks: TextBlock[]
}

function font(ctx: DrawCtx, style: 'normal' | 'medium' | 'bold' | 'extrabold', size: number, color: [number, number, number] = INK) {
  ctx.doc.setFont(CERT_FONT, style)
  ctx.doc.setFontSize(size)
  ctx.doc.setTextColor(...color)
}

function write(
  ctx: DrawCtx,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  align: 'left' | 'center' | 'right' = 'left',
): TextBlock {
  const width = ctx.doc.getTextWidth(text)
  ctx.doc.text(text, x, y, { align, maxWidth: maxWidth + 1 })
  const block = { text, x, y, maxWidth, fontSize: ctx.doc.getFontSize(), width }
  ctx.blocks.push(block)
  return block
}

function fitSize(ctx: DrawCtx, text: string, maxWidth: number, maxSize: number, minSize: number): number {
  let size = maxSize
  ctx.doc.setFontSize(size)
  while (size > minSize && ctx.doc.getTextWidth(text) > maxWidth) {
    size -= 0.4
    ctx.doc.setFontSize(size)
  }
  return size
}

function wrapped(ctx: DrawCtx, text: string, maxWidth: number): string[] {
  return ctx.doc.splitTextToSize(text, maxWidth) as string[]
}

function writeWrapped(
  ctx: DrawCtx,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  align: 'left' | 'center' | 'right' = 'left',
): number {
  const lines = wrapped(ctx, text, maxWidth)
  let yy = y
  for (const line of lines) {
    write(ctx, line, x, yy, maxWidth, align)
    yy += lineHeight
  }
  return yy
}

function paintBackground(ctx: DrawCtx) {
  const { doc, pageWidth, pageHeight } = ctx
  doc.setFillColor(...PAPER)
  doc.rect(0, 0, pageWidth, pageHeight, 'F')
}

function drawFrame(ctx: DrawCtx) {
  const { doc, pageWidth, pageHeight } = ctx
  const left = 9
  const top = 8
  const width = pageWidth - 18
  const height = pageHeight - 16
  const shadow = 3.2

  // Hard shadow, then the cream panel — the TutorBridge box motif.
  doc.setFillColor(...INK)
  doc.rect(left + shadow, top + shadow, width, height, 'F')
  doc.setFillColor(255, 252, 245)
  doc.setDrawColor(...INK)
  doc.setLineWidth(1.15)
  doc.rect(left, top, width, height, 'FD')

  // Double inner rule with a yellow band between the two black lines.
  const inner = 3.2
  doc.setLineWidth(0.45)
  doc.rect(left + inner, top + inner, width - inner * 2, height - inner * 2, 'S')
  doc.setDrawColor(...SUN)
  doc.setLineWidth(1.15)
  doc.rect(left + inner + 1.15, top + inner + 1.15, width - (inner + 1.15) * 2, height - (inner + 1.15) * 2, 'S')
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.3)
  doc.rect(left + inner + 2.4, top + inner + 2.4, width - (inner + 2.4) * 2, height - (inner + 2.4) * 2, 'S')

  // Corner ornaments on the innermost rule.
  const c = left + inner + 2.4
  const cy = top + inner + 2.4
  const cw = width - (inner + 2.4) * 2
  const ch = height - (inner + 2.4) * 2
  for (const [ox, oy, dx, dy] of [
    [c, cy, 1, 1],
    [c + cw, cy, -1, 1],
    [c, cy + ch, 1, -1],
    [c + cw, cy + ch, -1, -1],
  ] as const) {
    drawCorner(doc, ox, oy, dx, dy)
  }
}

function drawCorner(doc: jsPDF, x: number, y: number, dx: number, dy: number) {
  const arm = 7
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.7)
  doc.line(x, y + dy * arm, x, y)
  doc.line(x, y, x + dx * arm, y)
  doc.setLineWidth(0.25)
  const o = 1.15
  doc.line(x + dx * o, y + dy * o + dy * arm, x + dx * o, y + dy * o)
  doc.line(x + dx * o, y + dy * o, x + dx * o + dx * arm, y + dy * o)
}

function drawWatermark(ctx: DrawCtx) {
  const { doc, pageWidth, pageHeight } = ctx
  font(ctx, 'extrabold', 42, [186, 184, 176])
  doc.text('DEMO CERTIFICATE', pageWidth / 2, pageHeight / 2 + 6, { align: 'center', angle: 22 })
}

function drawLogo(ctx: DrawCtx, x: number, y: number, size: number) {
  const { doc } = ctx
  const radius = 1.8
  doc.setFillColor(...INK)
  doc.roundedRect(x + 1.1, y + 1.1, size, size, radius, radius, 'F')
  doc.setFillColor(...SUN)
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.55)
  doc.roundedRect(x, y, size, size, radius, radius, 'FD')
  font(ctx, 'extrabold', size * 1.35, INK)
  doc.text('TB', x + size / 2, y + size / 2 + size * 0.28, { align: 'center' })
}

function drawSeal(ctx: DrawCtx, cx: number, cy: number, radius: number) {
  const { doc } = ctx
  // A notary-style scalloped seal, drawn with vectors only — no arc text,
  // which is hard to place reliably in jsPDF.
  const scallops = 22
  const scallopR = 1.55
  const ring = radius - 1.15

  doc.setFillColor(...INK)
  doc.circle(cx + 0.65, cy + 0.65, radius, 'F')

  doc.setFillColor(...SUN)
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.35)
  doc.circle(cx, cy, ring, 'FD')
  for (let i = 0; i < scallops; i++) {
    const angle = (Math.PI * 2 * i) / scallops - Math.PI / 2
    doc.setFillColor(...SUN)
    doc.setDrawColor(...INK)
    doc.circle(cx + Math.cos(angle) * ring, cy + Math.sin(angle) * ring, scallopR, 'FD')
  }

  doc.setFillColor(...INK)
  doc.circle(cx, cy, radius - 3.55, 'F')
  doc.setFillColor(...SUN)
  doc.circle(cx, cy, radius - 4.15, 'F')
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.45)
  doc.circle(cx, cy, radius - 7.1, 'S')
  doc.setLineWidth(0.2)
  doc.circle(cx, cy, radius - 7.7, 'S')

  font(ctx, 'extrabold', 9.2, INK)
  doc.text('TB', cx, cy + 2.3, { align: 'center' })
}

function contentBox(ctx: DrawCtx) {
  return { left: 22, right: ctx.pageWidth - 22, top: 18, bottom: ctx.pageHeight - 18, width: ctx.pageWidth - 44 }
}

function drawLetterhead(ctx: DrawCtx) {
  const { doc, record, pageWidth } = ctx
  const box = contentBox(ctx)

  // Slim yellow letterhead bar.
  const barTop = 16.6
  const barHeight = 22
  doc.setFillColor(...SUN)
  doc.rect(15.7, barTop, pageWidth - 31.4, barHeight, 'F')
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.45)
  doc.line(15.7, barTop + barHeight, pageWidth - 15.7, barTop + barHeight)

  drawLogo(ctx, box.left, barTop + 3.4, 15)
  font(ctx, 'extrabold', 16, INK)
  write(ctx, 'TutorBridge', box.left + 18.2, barTop + 10.6, 120)
  font(ctx, 'medium', 8, INK)
  write(ctx, 'College mentors  ·  Government-school students  ·  Classes 6–10', box.left + 18.2, barTop + 16.6, 130)

  if (record.demo) {
    // A clear, high-contrast chip so a demo copy cannot be mistaken for a real one.
    const label = 'DEMO CERTIFICATE'
    font(ctx, 'extrabold', 7.2, INK)
    const w = doc.getTextWidth(label) + 6
    const x = pageWidth - 58 - w
    const y = barTop + 8.2
    doc.setFillColor(...WHITE)
    doc.setDrawColor(...INK)
    doc.setLineWidth(0.45)
    doc.roundedRect(x, y, w, 6, 1, 1, 'FD')
    write(ctx, label, x + w / 2, y + 4.15, w, 'center')
  }

  drawSeal(ctx, pageWidth - 38, barTop + 11.2, 13.6)
}

function drawTitleAndName(ctx: DrawCtx) {
  const { doc, record, pageWidth } = ctx
  const box = contentBox(ctx)
  const cx = pageWidth / 2

  font(ctx, 'extrabold', 18, INK)
  write(ctx, 'CERTIFICATE OF MENTORING', cx, 50, box.width - 8, 'center')

  // Short yellow underscore under the title.
  const ruleW = 42
  doc.setFillColor(...SUN)
  doc.rect(cx - ruleW / 2, 52.6, ruleW, 1.7, 'F')
  doc.setFillColor(...INK)
  doc.rect(cx - ruleW / 2, 54.3, ruleW, 0.35, 'F')

  font(ctx, 'medium', 10.5, MUTED)
  write(ctx, 'This is to certify that', cx, 62.4, box.width, 'center')

  font(ctx, 'extrabold', 32, INK)
  const nameSize = fitSize(ctx, record.mentorName, box.width - 16, 32, 16)
  font(ctx, 'extrabold', nameSize, INK)
  const nameLines = wrapped(ctx, record.mentorName, box.width - 16)
  let y = 74
  const lineGap = nameSize * 0.42
  for (const line of nameLines.slice(0, 2)) {
    write(ctx, line, cx, y, box.width - 16, 'center')
    y += lineGap
  }

  // Gold underline under the name, sized to the longest line.
  const underline = Math.min(
    box.width - 40,
    Math.max(64, ...nameLines.slice(0, 2).map((line) => doc.getTextWidth(line))) + 8,
  )
  y -= lineGap
  y += 3.2
  doc.setFillColor(...SUN)
  doc.rect(cx - underline / 2, y, underline, 1.5, 'F')
  y += 7.2

  if (record.college) {
    font(ctx, 'medium', 11, INK)
    const collegeLine = `of ${record.college}`
    const cSize = fitSize(ctx, collegeLine, box.width - 20, 11, 8)
    font(ctx, 'medium', cSize, INK)
    const lines = wrapped(ctx, collegeLine, box.width - 20)
    for (const line of lines.slice(0, 2)) {
      write(ctx, line, cx, y, box.width - 20, 'center')
      y += cSize * 0.48
    }
  }
}

function drawStatement(ctx: DrawCtx) {
  const { pageWidth } = ctx
  const box = contentBox(ctx)
  const text =
    'volunteered as a mentor to Class 6–10 government-school students through TutorBridge, a college-to-school mentoring programme.'
  font(ctx, 'normal', 10.2, INK)
  const lines = wrapped(ctx, text, Math.min(210, box.width - 10))
  // Sit the statement in a stable band under the name, above the grid.
  let y = 96.5
  if (ctx.record.college && ctx.record.college.length > 42) y = 99
  for (const line of lines) {
    write(ctx, line, pageWidth / 2, y, Math.min(210, box.width - 10), 'center')
    y += 5
  }
}

function drawDetailsGrid(ctx: DrawCtx) {
  const { doc, record } = ctx
  const box = contentBox(ctx)
  const gap = 3.2
  const cols = 3
  const width = (box.width - gap * (cols - 1)) / cols
  const height = 17
  const top = 107
  const cells: { label: string; value: string; note?: string; highlight?: boolean }[] = [
    { label: 'Total hours', value: hoursPhrase(record.totalMinutes), highlight: true },
    { label: 'Verified live classes', value: hoursPhrase(record.verifiedMinutes), note: 'From live classes in the app' },
    { label: 'Logged by mentor', value: hoursPhrase(record.loggedMinutes), note: 'Self-reported, marked separately' },
    { label: 'Sessions', value: String(record.sessionCount) },
    { label: 'Students', value: String(record.studentCount) },
    { label: 'Date range', value: periodLabel(record) },
  ]

  cells.forEach((cell, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = box.left + col * (width + gap)
    const y = top + row * (height + gap)
    doc.setFillColor(...INK)
    doc.roundedRect(x + 1.15, y + 1.15, width, height, 1.4, 1.4, 'F')
    doc.setFillColor(...(cell.highlight ? SUN : WHITE))
    doc.setDrawColor(...INK)
    doc.setLineWidth(0.45)
    doc.roundedRect(x, y, width, height, 1.4, 1.4, 'FD')

    font(ctx, 'bold', 6.6, MUTED)
    write(ctx, cell.label.toUpperCase(), x + 3.2, y + 5.2, width - 6.4)

    font(ctx, 'extrabold', 13, INK)
    const valueSize = fitSize(ctx, cell.value, width - 6.4, 13, 8)
    font(ctx, 'extrabold', valueSize, INK)
    const valueLines = wrapped(ctx, cell.value, width - 6.4)
    let vy = y + (cell.note || valueLines.length > 1 ? 11.2 : 13.4)
    if (valueLines.length > 1) vy = y + 10.4
    for (const line of valueLines.slice(0, 2)) {
      write(ctx, line, x + 3.2, vy, width - 6.4)
      vy += valueSize * 0.42
    }
  })
}

function drawSubjects(ctx: DrawCtx) {
  const { record } = ctx
  const box = contentBox(ctx)
  const y = 151.2
  const subjects = record.subjects.length ? record.subjects.join('  ·  ') : 'No subjects listed'
  font(ctx, 'bold', 7.2, MUTED)
  write(ctx, 'SUBJECTS', box.left, y, 28)
  font(ctx, 'medium', 9, INK)
  const size = fitSize(ctx, subjects, box.width - 32, 9, 7)
  font(ctx, 'medium', size, INK)
  const lines = wrapped(ctx, subjects, box.width - 32)
  write(ctx, lines[0], box.left + 26, y, box.width - 32)
  if (lines.length > 1) {
    const rest = lines.slice(1).join(' ')
    const clipped = rest.length > 140 ? `${rest.slice(0, 137).trim()}…` : rest
    const more = fitSize(ctx, clipped, box.width, 8, 6.5)
    font(ctx, 'medium', more, INK)
    write(ctx, clipped, box.left, y + 4.4, box.width)
  }
}

function drawSignatures(ctx: DrawCtx) {
  const { doc, record } = ctx
  const box = contentBox(ctx)
  const y = 159
  const colW = 78
  const leftX = box.left
  const rightX = box.left + 92

  doc.setDrawColor(...INK)
  doc.setLineWidth(0.4)
  doc.line(leftX, y, leftX + colW, y)
  doc.line(rightX, y, rightX + colW, y)

  font(ctx, 'extrabold', 8.5, INK)
  const mentorSize = fitSize(ctx, record.mentorName, colW, 8.5, 6.5)
  font(ctx, 'extrabold', mentorSize, INK)
  const mentorLines = wrapped(ctx, record.mentorName, colW)
  write(ctx, mentorLines[0], leftX, y + 5.4, colW)
  font(ctx, 'medium', 7.5, MUTED)
  write(ctx, 'Mentor', leftX, y + 10.2, colW)

  font(ctx, 'medium', 7.5, MUTED)
  write(ctx, 'Sign by hand', rightX, y + 5.4, colW)
  font(ctx, 'bold', 7.5, INK)
  write(ctx, 'School teacher / Coordinator', rightX, y + 10.2, colW)
}

async function drawFooter(ctx: DrawCtx) {
  const { doc, record, url, pageWidth } = ctx
  const box = contentBox(ctx)
  const qrSize = 17
  const qrX = box.right - qrSize
  const qrY = 174.2
  const textWidth = box.width - qrSize - 8

  doc.setDrawColor(...INK)
  doc.setLineWidth(0.3)
  doc.line(box.left, 172.6, qrX - 4.5, 172.6)

  const png = await QRCode.toDataURL(url, {
    margin: 0,
    width: 320,
    errorCorrectionLevel: 'M',
    color: { dark: '#111111', light: '#fffdf5' },
  })
  doc.setFillColor(...WHITE)
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.35)
  doc.rect(qrX - 1.1, qrY - 1.1, qrSize + 2.2, qrSize + 2.2, 'FD')
  doc.addImage(png, 'PNG', qrX, qrY, qrSize, qrSize)

  font(ctx, 'bold', 6.6, MUTED)
  write(ctx, 'ISSUED', box.left, 176.4, 40)
  font(ctx, 'extrabold', 8.8, INK)
  write(ctx, niceDate(record.issuedOn), box.left, 180.8, 70)

  font(ctx, 'bold', 6.6, MUTED)
  write(ctx, 'CERTIFICATE ID', box.left + 70, 176.4, 50)
  font(ctx, 'extrabold', 8.8, INK)
  write(ctx, record.shortId, box.left + 70, 180.8, 80)

  font(ctx, 'medium', 6.5, MUTED)
  const verifyLine = `Scan the QR code, or open ${record.origin}/verify/${record.shortId}`
  writeWrapped(ctx, verifyLine, box.left, 185.2, textWidth, 3.4)
  font(ctx, 'medium', 6.2, MUTED)
  const disclaimer =
    'The link shows what was printed on this page. Certificates are made in the browser, so this is a record, not an official check. Self-reported hours are marked separately. This is a record of time, not a grade or an official award.'
  writeWrapped(ctx, disclaimer, box.left, 189.2, textWidth, 3.3)

  font(ctx, 'bold', 6.4, INK)
  write(ctx, 'Built by A Mohammad Nasir ©', pageWidth / 2, 194.6, 90, 'center')
}
