/**
 * Reads the words in a photo inside the browser with Tesseract.js (free and open source).
 * The photo stays in memory on this device. It is never uploaded or saved.
 * The OCR files are served from this site (/ocr), not from a third-party CDN.
 */
export type OcrStage = 'loading' | 'reading'

async function prepareImage(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file)
  const longest = Math.max(bitmap.width, bitmap.height)
  const scale = longest > 2200 ? 2200 / longest : longest < 900 ? 900 / longest : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot read photos.')
  context.filter = 'grayscale(1) contrast(1.2)'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

export async function readPhoto(file: File, onProgress: (stage: OcrStage, progress: number) => void): Promise<string> {
  onProgress('loading', 0)
  const [{ createWorker }, canvas] = await Promise.all([import('tesseract.js'), prepareImage(file)])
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
    const { data } = await worker.recognize(canvas)
    return data.text
  } finally {
    await worker.terminate()
    canvas.width = 0
    canvas.height = 0
  }
}
