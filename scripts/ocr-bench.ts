/**
 * Measures OCR word accuracy on the test photos, with the same clean-up the app uses.
 * Run: npm run ocr:bench   (PREPARE=0 to see how the raw photo does without the clean-up)
 * Prints, for each photo: word accuracy, the tilt it fixed, time, and the quiz blanks made from the text.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createWorker } from 'tesseract.js'
import { grayToPng, readPhotoInNode } from '../tests/helpers/ocrNode'
import { wordAccuracy } from '../src/lib/wordAccuracy'
import { makeQuiz } from '../src/quiz/makeQuiz'

const dir = 'tests/fixtures/photos'
const photos = process.argv.slice(2).length ? process.argv.slice(2) : [
  'phone-leaf-good-light', 'phone-leaf-tilt-shadow', 'phone-soil-dim-blurry', 'phone-soil-sideways-exif', 'real-paperback-page', 'real-paperback-full',
]
const prepare = process.env.PREPARE !== '0'
const worker = await createWorker('eng', 1, { langPath: 'public/ocr/lang', gzip: true, cachePath: '/tmp/tess-cache' })
await worker.setParameters({ tessedit_pageseg_mode: '3' as never, user_defined_dpi: '300' })
mkdirSync('/tmp/ocr-bench', { recursive: true })
for (const name of photos) {
  const started = Date.now()
  const result = await readPhotoInNode(worker, join(dir, `${name}.jpg`), { prepare })
  writeFileSync(`/tmp/ocr-bench/${name}.png`, grayToPng(result.prepared))
  writeFileSync(`/tmp/ocr-bench/${name}.txt`, result.text)
  const truth = readFileSync(join(dir, name.startsWith('real-') ? 'real-paperback.txt' : `${name}.txt`), 'utf8')
  const accuracy = wordAccuracy(truth, result.text)
  const quiz = makeQuiz(result.text)
  console.log(`${name} | ${prepare ? 'cleaned' : 'raw photo'} | tilt fixed ${result.skew}° | word accuracy ${(accuracy.recall * 100).toFixed(1)}% (${accuracy.truthWords} words), precision ${(accuracy.precision * 100).toFixed(1)}% | ${((Date.now() - started) / 1000).toFixed(1)} s | blanks: ${quiz.questions.map((q) => q.answer).join(', ')}`)
}
await worker.terminate()
