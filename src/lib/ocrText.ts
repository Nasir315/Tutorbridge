/**
 * Turns raw OCR lines into clean page text: drops junk, page numbers and figure captions,
 * joins words split across lines with a hyphen, and joins lines back into paragraphs.
 */
export interface OcrWord {
  text: string
  confidence: number
}

export interface OcrLine {
  text: string
  /** Tesseract's confidence, 0 to 100. */
  confidence: number
  /** The line's words with their own confidence, when known. */
  words?: OcrWord[]
}

export interface OcrParagraph {
  lines: OcrLine[]
}

/** How common a word is (Zipf, about 7 for "the", 2.6 for unknown words). Passed in so the word list loads only when needed. */
export type ZipfLookup = (word: string) => number

const NUMBER = /^[(]?[-+]?\d+([.,:/]\d+)*(%|°[CF]?)?[)]?$/
const FORMULA = /^[A-Z][A-Za-z]?\d{0,2}([A-Z][a-z]?\d{0,2}){0,3}$/
const UNITS = new Set(['cm', 'mm', 'km', 'kg', 'mg', 'ml', 'ph', 'dna', 'rna', 'atp', 'co2', 'h2o', 'o2', 'nacl', 'ad', 'bc', 'bce', 'am', 'pm', 'mr', 'mrs', 'dr', 'st', 'no'])

/** Could this word be a smudge, a speck, or letters from the next page rather than a real word? */
function suspect(word: OcrWord, zipf: ZipfLookup): boolean {
  const core = word.text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
  if (!core) return !/^[-–—]$/.test(word.text)
  if (/\d/.test(core)) return word.confidence < 70 || !(NUMBER.test(core) || FORMULA.test(core))
  if (/^(a|A|I)$/.test(core)) return false
  const lower = core.toLowerCase()
  if (UNITS.has(lower)) return false
  const contraction = lower.match(/^([a-z]+)'(t|s|re|ll|ve|d|m)$/)
  const common = Math.max(zipf(lower), contraction ? zipf(contraction[1]) : 0, zipf(lower.replace(/'/g, '')))
  if (/[^A-Za-z'’-]/.test(core)) return true
  if (core.length <= 3) return common < 4 || (common < 5 && word.confidence < 85)
  // Longer words: only doubtful when Tesseract was unsure too. Rare lesson words like "photosynthesis" stay.
  if (core.length <= 5) return (common < 3 && word.confidence < 80) || (common < 4.5 && word.confidence < 45)
  return common < 3.5 && word.confidence < 45
}

/**
 * Drops words that are probably not part of the page: groups of doubtful words (often letters from
 * the facing page at the edge of a photo), and doubtful words Tesseract itself was unsure about.
 * Rare but clear words, such as "chlorophyll", stay.
 */
export function dropJunkWords(line: OcrLine, zipf: ZipfLookup): OcrLine {
  const words = line.words
  if (!words?.length) return line
  const flags = words.map((word) => suspect(word, zipf))
  const kept = words.filter((word, i) => !flags[i] || (word.confidence >= 85 && !flags[i - 1] && !flags[i + 1]))
  if (kept.length === words.length) return line
  return { ...line, text: kept.map((word) => word.text).join(' '), confidence: kept.length ? kept.reduce((sum, word) => sum + word.confidence, 0) / kept.length : 0 }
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
export function cleanOcrPage(paragraphs: OcrParagraph[], zipf?: ZipfLookup): string {
  const out: string[] = []
  for (const paragraph of paragraphs) {
    const lines = paragraph.lines.map((line) => (zipf ? dropJunkWords(line, zipf) : line)).filter(isGoodLine).map((line) => tidy(line.text))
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
