import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createWorker, type Worker } from 'tesseract.js'
import { estimateSkew, readExifOrientation, rotateGray, targetSize, type Gray } from '../src/lib/imagePrep'
import { cleanOcrPage, dropJunkWords, isGoodLine } from '../src/lib/ocrText'
import { zipf } from '../src/quiz/frequency'
import { wordAccuracy } from '../src/lib/wordAccuracy'
import { makeQuiz } from '../src/quiz/makeQuiz'
import { readPhotoInNode } from './helpers/ocrNode'

const photos = 'tests/fixtures/photos'

describe('photo clean-up', () => {
  it('picks a good size for phone photos and small images', () => {
    expect(targetSize(3024, 4032)).toEqual({ width: 1800, height: 2400 })
    expect(targetSize(600, 800).height).toBe(1600)
  })

  it('reads the EXIF orientation a phone writes', () => {
    expect(readExifOrientation(new Uint8Array(readFileSync(join(photos, 'phone-soil-sideways-exif.jpg'))))).toBe(6)
    expect(readExifOrientation(new Uint8Array(readFileSync(join(photos, 'phone-leaf-good-light.jpg'))))).toBe(1)
  })

  it('finds and fixes a tilted page', () => {
    // Lines of "ink" on white paper, then tilted by 4 degrees.
    const width = 600
    const height = 400
    const data = new Uint8ClampedArray(width * height).fill(255)
    for (let row = 40; row < 360; row += 24) for (let y = row; y < row + 8; y += 1) for (let x = 60; x < 540; x += 1) if (x % 9 !== 0) data[y * width + x] = 20
    const page: Gray = { data, width, height }
    const tilted = rotateGray(page, -4)
    const skew = estimateSkew(tilted)
    expect(Math.abs(skew - 4)).toBeLessThanOrEqual(0.6)
    expect(Math.abs(estimateSkew(rotateGray(tilted, skew)))).toBeLessThanOrEqual(0.6)
  })
})

describe('OCR text clean-up', () => {
  it('drops page numbers, captions and junk, and joins broken words', () => {
    const text = cleanOcrPage([
      { lines: [{ text: 'Chapter 1 Nutrition in Plants', confidence: 90 }] },
      { lines: [{ text: 'Anxious brown eyes looked for a sign of contradic-', confidence: 91 }, { text: 'tion, and found none.', confidence: 90 }] },
      { lines: [{ text: 'Fig. 1.1 A green leaf', confidence: 88 }] },
      { lines: [{ text: '~ |; ., =', confidence: 30 }] },
      { lines: [{ text: '104', confidence: 95 }] },
    ])
    expect(text).toBe('Anxious brown eyes looked for a sign of contradiction, and found none.')
  })

  it('keeps real lines and drops unsure ones', () => {
    expect(isGoodLine({ text: 'Green plants make their own food.', confidence: 92 })).toBe(true)
    expect(isGoodLine({ text: 'ae Rae ee', confidence: 35 })).toBe(false)
  })
})

describe('OCR word clean-up', () => {
  const line = (...words: [string, number][]) => {
    const list = words.map(([text, confidence]) => ({ text, confidence }))
    return { text: list.map((w) => w.text).join(' '), confidence: 80, words: list }
  }
  it('drops letters from the facing page and specks, but keeps the real words', () => {
    const junk = line(['ow', 87], ['t', 88], ['Ss', 75], ['ity', 44], ['high.', 64], ['They', 96], ['all', 96], ['grinned.', 95])
    expect(dropJunkWords(junk, zipf).text).toBe('high. They all grinned.')
    const middle = line(['attitude,', 91], ['Sar', 95], ['Sled', 11], ['¢', 65], ['ne', 50], ['Lance.', 90])
    expect(dropJunkWords(middle, zipf).text).toBe('attitude, Lance.')
  })
  it('keeps rare lesson words, numbers, units and formulas', () => {
    const lesson = line(['This', 95], ['process', 94], ['is', 96], ['called', 95], ['photosynthesis.', 70])
    expect(dropJunkWords(lesson, zipf).text).toBe(lesson.text)
    const facts = line(['Water', 95], ['boils', 93], ['at', 96], ['100', 90], ['°C', 88], ['and', 96], ['CO2', 86], ['is', 96], ['a', 92], ['gas', 91], ['in', 96], ['1947.', 92])
    expect(dropJunkWords(facts, zipf).text).toBe(facts.text)
    const units = line(['It', 95], ['is', 96], ['5', 91], ['cm', 90], ['long', 95], ['and', 96], ['the', 96], ['ant', 89], ['ran.', 90])
    expect(dropJunkWords(units, zipf).text).toBe(units.text)
  })
})

describe('OCR on phone photos (Tesseract, as in the app)', () => {
  let worker: Worker
  beforeAll(async () => {
    worker = await createWorker('eng', 1, { langPath: 'public/ocr/lang', gzip: true, cachePath: '/tmp/tess-cache' })
    await worker.setParameters({ tessedit_pageseg_mode: '3' as never, user_defined_dpi: '300' })
  }, 60_000)
  afterAll(async () => {
    await worker?.terminate()
  })

  const cases: [string, string, number][] = [
    ['phone-leaf-tilt-shadow', 'phone-leaf-tilt-shadow.txt', 0.95],
    ['phone-soil-dim-blurry', 'phone-soil-dim-blurry.txt', 0.95],
    ['phone-soil-sideways-exif', 'phone-soil-sideways-exif.txt', 0.95],
    ['real-paperback-page', 'real-paperback.txt', 0.9],
  ]
  for (const [photo, truthFile, minimum] of cases) {
    it(`reads ${photo} with at least ${minimum * 100}% word accuracy`, async () => {
      const result = await readPhotoInNode(worker, join(photos, `${photo}.jpg`))
      const accuracy = wordAccuracy(readFileSync(join(photos, truthFile), 'utf8'), result.text)
      expect(accuracy.recall).toBeGreaterThanOrEqual(minimum)
      if (photo.startsWith('phone-')) {
        const answers = makeQuiz(result.text).questions.map((q) => q.answer.toLowerCase())
        expect(answers.length).toBeGreaterThanOrEqual(4)
        const good = ['photosynthesis', 'chlorophyll', 'stomata', 'glucose', 'oxygen', 'plants', 'soil', 'weathering', 'topsoil', 'humus', 'erosion', 'winds', 'cotton', 'roots', 'leaves', 'minerals', 'starch', 'trees', 'rocks']
        expect(answers.filter((answer) => good.includes(answer)).length).toBeGreaterThanOrEqual(4)
      }
    }, 60_000)
  }
})
