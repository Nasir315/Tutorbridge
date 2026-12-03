/** Turns pasted or OCR text into clean sentences and word tokens. */

const ABBREVIATIONS = /(?:\b(mr|mrs|ms|dr|st|no|fig|vs|etc|e\.g|i\.e|approx|km|cm|mm|kg)|(?:^|\s)[A-Z])\.$/i

export interface Token {
  text: string
  start: number
  end: number
}

/** Fixes common OCR and copy-paste mess, keeping headings apart from body text. */
export function cleanText(raw: string): string {
  const normalised = raw
    .replace(/\r/g, '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, ' - ')
    .replace(/([A-Za-z])-\n\s*([a-z])/g, '$1$2')
    .replace(/[|_~^`<>{}[\]\\*#@=+]/g, ' ')
    .replace(/[ \t]+/g, ' ')

  const parts: string[] = []
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length) parts.push(paragraph.join(' '))
    paragraph = []
  }
  for (const rawLine of normalised.split('\n')) {
    const line = rawLine.trim()
    if (!line) {
      flush()
      continue
    }
    const words = line.split(' ').length
    const isHeading = words <= 6 && !/[.!?,;:]$/.test(line) && paragraph.length === 0
    if (isHeading) {
      parts.push(`${line}.`)
      continue
    }
    paragraph.push(line)
  }
  flush()
  return parts.join('\n').trim()
}

/** Splits text into sentences without breaking on abbreviations or decimals. */
export function splitSentences(text: string): string[] {
  const pieces = text.match(/[^.!?\n]+(?:[.!?]+["')\]]*|\n|$)/g) ?? []
  const merged: string[] = []
  for (const raw of pieces) {
    const piece = raw.replace(/\n/g, ' ')
    const last = merged[merged.length - 1]
    if (last !== undefined && (ABBREVIATIONS.test(last.trim()) || (/\d\.$/.test(last.trim()) && /^\d/.test(piece)))) {
      merged[merged.length - 1] = last + piece
    } else {
      merged.push(piece)
    }
  }
  return merged.map((sentence) => sentence.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** Words and numbers with their positions inside the sentence. */
export function tokenize(sentence: string): Token[] {
  const tokens: Token[] = []
  const pattern = /\d+(?:[.,]\d+)*|[A-Za-z][A-Za-z'-]*[A-Za-z]|[A-Za-z]/g
  for (const match of sentence.matchAll(pattern)) {
    tokens.push({ text: match[0], start: match.index ?? 0, end: (match.index ?? 0) + match[0].length })
  }
  return tokens
}

/** A sentence is worth a question only if it reads like real prose. */
export function isUsableSentence(sentence: string): boolean {
  const words = tokenize(sentence)
  if (words.length < 5 || words.length > 40) return false
  // Real sentences have small words like "is" or "the". Headings such as "Chapter 6 Science Class 7" do not.
  if (words.filter((word) => /^[a-z]/.test(word.text)).length < 2) return false
  const letters = sentence.replace(/[^A-Za-z]/g, '').length
  const visible = sentence.replace(/\s/g, '').length
  if (visible === 0 || letters / visible < 0.75) return false
  const realWords = words.filter((word) => /^[A-Za-z]{2,}(?:['’-][A-Za-z]+)*$/.test(word.text) || /^[aAI]$/.test(word.text) || /^\d/.test(word.text)).length
  return realWords / words.length > 0.8
}
