/**
 * Reads the words in a photo inside the browser with Tesseract.js (free and open source).
 * The photo stays in memory on this device. It is never uploaded or saved.
 * The OCR files are served from this site (/ocr), not from a third-party CDN.
 *
 * Steps: turn the photo upright (EXIF), resize to a good size, grey, even out light and shadows,
 * straighten the tilt, read it with Tesseract (automatic page layout), then drop junk lines,
 * page numbers and captions, and join broken lines and hyphenated words.
 */
import { prepareForOcr, targetSize, toGray, type Gray } from './imagePrep'
import { cleanOcrPage, type OcrParagraph } from './ocrText'

export type OcrStage = 'loading' | 'preparing' | 'reading'

export interface OcrResult {
  text: string
  /** Tesseract's average confidence for the page, 0 to 100. */
  confidence: number
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    // "from-image" turns the photo the way the phone meant it (EXIF orientation).
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  } catch {
    // Older browsers: an <img> also follows EXIF orientation when drawn.
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => undefined }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

function grayToCanvas(image: Gray): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot read photos.')
  const pixels = context.createImageData(image.width, image.height)
  for (let i = 0; i < image.data.length; i += 1) {
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = image.data[i]
    pixels.data[i * 4 + 3] = 255
  }
  context.putImageData(pixels, 0, 0)
  return canvas
}

/** Upright, resized, grey, evened-out and straightened page, ready for OCR. */
export async function preparePhoto(file: Blob): Promise<HTMLCanvasElement> {
  const decoded = await decode(file)
  const size = targetSize(decoded.width, decoded.height)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('This browser cannot read photos.')
  context.imageSmoothingQuality = 'high'
  context.drawImage(decoded.source, 0, 0, size.width, size.height)
  decoded.close()
  const rgba = context.getImageData(0, 0, size.width, size.height).data
  canvas.width = 0
  canvas.height = 0
  const { image } = prepareForOcr(toGray(rgba, size.width, size.height))
  return grayToCanvas(image)
}

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 30))

export async function readPhoto(file: File, onProgress: (stage: OcrStage, progress: number) => void): Promise<OcrResult> {
  onProgress('preparing', 0)
  await nextFrame()
  const canvas = await preparePhoto(file)
  onProgress('loading', 0)
  const { createWorker } = await import('tesseract.js')
  const base = new URL('/ocr/', window.location.href).href
  const worker = await createWorker('eng', 1, {
    workerPath: `${base}worker.min.js`,
    corePath: `${base}core`,
    langPath: `${base}lang`,
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress('reading', message.progress)
      else onProgress('loading', message.progress)
    },
  })
  try {
    // Page layout mode 3 (automatic) did best on our phone-photo tests; 300 dpi suits a full page at this size.
    await worker.setParameters({ tessedit_pageseg_mode: '3' as never, user_defined_dpi: '300' })
    const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true })
    const paragraphs: OcrParagraph[] = (data.blocks ?? []).flatMap((block) =>
      block.paragraphs.map((paragraph) => ({ lines: paragraph.lines.map((line) => ({ text: line.text, confidence: line.confidence, words: line.words.map((word) => ({ text: word.text, confidence: word.confidence })) })) })),
    )
    // The word list (also used to rank quiz words) helps tell real short words from specks.
    const { zipf } = await import('../quiz/frequency')
    const text = cleanOcrPage(paragraphs, zipf) || data.text
    return { text, confidence: data.confidence }
  } finally {
    await worker.terminate()
    canvas.width = 0
    canvas.height = 0
  }
}
