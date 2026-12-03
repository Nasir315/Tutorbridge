/** Runs the app's photo clean-up and Tesseract in Node, for tests and the OCR benchmark. */
import { readFileSync } from 'node:fs'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'
import type { Worker } from 'tesseract.js'
import { prepareForOcr, readExifOrientation, resizeGray, targetSize, toGray, type Gray } from '../../src/lib/imagePrep'
import { cleanOcrPage, type OcrParagraph } from '../../src/lib/ocrText'
import { zipf } from '../../src/quiz/frequency'

/** Turns the pixels the way the EXIF tag says, like a browser does. */
export function applyOrientation(img: Gray, orientation: number): Gray {
  if (orientation === 3) return { ...img, data: img.data.slice().reverse() }
  if (orientation !== 6 && orientation !== 8) return img
  const out = new Uint8ClampedArray(img.data.length)
  const { width: w, height: h } = img
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const nx = orientation === 6 ? h - 1 - y : y
      const ny = orientation === 6 ? x : w - 1 - x
      out[ny * h + nx] = img.data[y * w + x]
    }
  }
  return { data: out, width: h, height: w }
}

export function grayToPng(img: Gray): Buffer {
  const png = new PNG({ width: img.width, height: img.height })
  for (let i = 0; i < img.data.length; i += 1) {
    png.data[i * 4] = png.data[i * 4 + 1] = png.data[i * 4 + 2] = img.data[i]
    png.data[i * 4 + 3] = 255
  }
  return PNG.sync.write(png)
}

export function loadPhoto(path: string): Gray {
  const bytes = readFileSync(path)
  const raw = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 1024 })
  const gray = applyOrientation(toGray(raw.data, raw.width, raw.height), readExifOrientation(new Uint8Array(bytes)))
  const size = targetSize(gray.width, gray.height)
  return resizeGray(gray, size.width, size.height)
}

export async function readPhotoInNode(worker: Worker, path: string, options: { prepare?: boolean } = {}): Promise<{ text: string; rawText: string; skew: number; prepared: Gray }> {
  const gray = loadPhoto(path)
  const prepared = options.prepare === false ? { image: gray, skew: 0 } : prepareForOcr(gray)
  const { data } = await worker.recognize(grayToPng(prepared.image), {}, { blocks: true, text: true })
  const paragraphs: OcrParagraph[] = (data.blocks ?? []).flatMap((block) => block.paragraphs.map((p) => ({ lines: p.lines.map((l) => ({ text: l.text, confidence: l.confidence, words: l.words.map((w) => ({ text: w.text, confidence: w.confidence })) })) })))
  return { text: cleanOcrPage(paragraphs, zipf) || data.text, rawText: data.text, skew: prepared.skew, prepared: prepared.image }
}
