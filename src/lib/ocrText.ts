/**
 * Turns raw OCR lines into clean page text: drops junk, page numbers and figure captions,
 * joins words split across lines with a hyphen, and joins lines back into paragraphs.
 */
export interface OcrLine {
  text: string
  /** Tesseract's confidence, 0 to 100. */
  confidence: number
}

export interface OcrParagraph {
  lines: OcrLine[]
}

const CAPTION = /^(fig(ure)?|table|activity|source|photo|image|map)\.?\s*\d/i
const PAGE_HEADER = /^(chapter|unit|lesson)\s+\d+\b.{0,40}$/i

function tidy(line: string): string {
  return line
    .replace(/[\u2018\u2019\u201B\u2032`´]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/[|]/g, 'I')
    .replace(/[_~^*#<>{}[\]\\=+@]/g, ' ')
    // Stray marks at the start of a line, such as a bullet or a speck of dust read as "." or "-".
    .replace(/^[\s.,:;'"•·«»-]+(?=[A-Za-z0-9"'])/u, (match) => (match.includes('"') ? '"' : match.includes("'") ? "'" : ''))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Is this line worth keeping? Junk lines are mostly symbols, or the OCR was not sure about them. */
export function isGoodLine(line: OcrLine): boolean {
  const text = tidy(line.text)
  const letters = (text.match(/[A-Za-z]/g) ?? []).length
  if (/^\d{1,4}$/.test(text)) return false // a page number
  if (letters < 2) return false
  if (CAPTION.test(text)) return false
  const visible = text.replace(/\s/g, '').length
  if (letters / visible < 0.6) return false
  // Real words: most words should be two or more letters.
  const words = text.split(' ')
  const realWords = words.filter((word) => /[A-Za-z]{2,}|^(a|I|A)$/.test(word)).length
  if (realWords / words.length < 0.6) return false
  if (line.confidence < 40) return false
  if (line.confidence < 60 && letters < 12) return false
  return true
}

/** Joins kept lines into paragraphs, fixing "contradic-" + "tion" into "contradiction". */
export function cleanOcrPage(paragraphs: OcrParagraph[]): string {
  const out: string[] = []
  for (const paragraph of paragraphs) {
    const lines = paragraph.lines.filter(isGoodLine).map((line) => tidy(line.text))
    if (!lines.length) continue
    // A short header like "Chapter 1 Nutrition in Plants" on its own is not part of the lesson.
    if (lines.length === 1 && PAGE_HEADER.test(lines[0])) continue
    let text = ''
    for (const line of lines) {
      if (!text) text = line
      else if (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(line)) text = text.slice(0, -1) + line
      else text += ` ${line}`
    }
    out.push(text)
  }
  return out.join('\n\n')
}
