import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { makeQuiz } from '../../src/quiz/makeQuiz'
import { readCertificateQr } from '../helpers/readCertificateQr'
import { wordAccuracy } from '../../src/lib/wordAccuracy'

const SHOTS = process.env.SHOTS_DIR ?? '/workspace/tutorbridge-shots'
mkdirSync(SHOTS, { recursive: true })

async function shot(page: Page, name: string, project: string) {
  await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, fullPage: true })
}

test('landing, real photo OCR, quiz, feedback, results and mentor view', async ({ page }, info) => {
  const p = info.project.name
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('College mentors help school students')
  await expect(page.getByText('Built by A Mohammad Nasir ©')).toBeVisible()
  await shot(page, '01-landing', p)

  await page.getByRole('link', { name: 'Try the demo' }).first().click()
  await expect(page.getByRole('heading', { name: 'Try TutorBridge' })).toBeVisible()
  await shot(page, '02-demo-home', p)
  await page.getByRole('link', { name: /Start as a student/ }).click()
  await expect(page.getByRole('heading', { name: 'Add a page from your textbook' })).toBeVisible()
  await shot(page, '03-add-page', p)

  // Real OCR through the same browser path a student uses. No network calls leave this site.
  const outside: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    if (!['127.0.0.1', 'localhost', new URL(page.url()).hostname].includes(url.hostname)) outside.push(request.url())
  })
  await page.getByTestId('photo-input').setInputFiles('tests/fixtures/textbook-page.png')
  const textbox = page.getByLabel('Text from your page')
  await expect(textbox).toBeVisible({ timeout: 120_000 })
  const text = await textbox.inputValue()
  for (const word of ['heart', 'ventricles', 'stethoscope', 'arteries']) expect(text.toLowerCase()).toContain(word)
  await shot(page, '04-check-words', p)

  const quiz = makeQuiz(text)
  console.log(`[${p}] OCR quiz:\n` + quiz.questions.map((q) => `${q.before}[${q.answer}]${q.after} | ${q.choices.join(', ')}`).join('\n'))
  expect(quiz.questions.length).toBeGreaterThanOrEqual(4)
  await page.getByRole('button', { name: 'Make my quiz' }).click()

  const total = quiz.questions.length
  for (const [index, question] of quiz.questions.entries()) {
    await expect(page.getByText(`Question ${index + 1} of ${total}`)).toBeVisible()
    const answerBox = page.getByLabel('Your answer')
    if (index === 0) {
      await answerBox.fill(question.answer.toLowerCase())
      await shot(page, '05-question', p)
      await page.getByRole('button', { name: 'Check' }).click()
      await expect(page.getByText('✓ Correct')).toBeVisible()
      await expect(page.getByText('Evidence from the passage')).toBeVisible()
      await expect(page.locator('mark')).toHaveText(question.answer)
      await shot(page, '06-feedback-correct', p)
    } else if (index === 1) {
      await answerBox.fill('banana')
      await page.getByRole('button', { name: 'Check' }).click()
      await expect(page.getByRole('group', { name: 'Choices' }).getByRole('button')).toHaveCount(question.choices.length)
      await shot(page, '07-choices', p)
      await page.getByRole('group', { name: 'Choices' }).getByRole('button', { name: question.choices.find((c) => c.toLowerCase() === question.answer.toLowerCase())!, exact: true }).click()
      await expect(page.getByText('✓ Correct')).toBeVisible()
    } else if (index === 2) {
      await page.getByRole('button', { name: "I'm not sure" }).click()
      await page.getByRole('button', { name: 'Show me the answer' }).click()
      await expect(page.getByText('✗ Not this time')).toBeVisible()
      await shot(page, '08-feedback-missed', p)
    } else if (index === 3 && question.answer.length >= 5 && !/^\d+$/.test(question.answer)) {
      const word = question.answer.toLowerCase()
      await answerBox.fill(word.slice(0, 2) + word.slice(3))
      await page.getByRole('button', { name: 'Check' }).click()
      await expect(page.getByText(/So close!/)).toBeVisible()
    } else {
      await answerBox.fill(question.answer.toUpperCase())
      await page.getByRole('button', { name: 'Check' }).click()
      await expect(page.getByText('✓ Correct')).toBeVisible()
    }
    await page.getByRole('button', { name: index + 1 === total ? 'See my score' : 'Next question' }).click()
  }
  await expect(page.getByRole('heading', { name: `${total - 1} of ${total} correct` })).toBeVisible()
  await shot(page, '09-results', p)
  expect(outside).toEqual([])

  await page.getByRole('link', { name: 'Open the mentor view' }).click()
  page.on('dialog', (dialog) => dialog.accept())
  await expect(page.getByRole('heading', { name: 'Scores and missed words' })).toBeVisible()
  await expect(page.getByText(quiz.questions[2].answer.toLowerCase(), { exact: true }).filter({ visible: true }).first()).toBeVisible()
  await shot(page, '10-mentor-students', p)

  await page.getByRole('tab', { name: 'Sessions & hours' }).click()
  await page.getByLabel('What did you work on?').fill('Heart and blood words')
  await page.getByRole('button', { name: 'Save session' }).click()
  await expect(page.getByText('Heart and blood words')).toBeVisible()
  await expect(page.getByText('3 h 0 min').or(page.getByText('3 h 0'))).toHaveCount(0)
  await shot(page, '11-mentor-sessions', p)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download certificate (PDF)' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.pdf$/)
  const pdfPath = `${SHOTS}/${p}-certificate.pdf`
  await file.saveAs(pdfPath)
  const verifyUrl = readCertificateQr(pdfPath, `${SHOTS}/${p}-cert-qr`)
  expect(verifyUrl).toContain('/verify/')
  await page.goto(verifyUrl)
  await expect(page.getByRole('heading', { name: 'Read a TutorBridge certificate' })).toBeVisible()
  await expect(page.getByText('This is a demo certificate, made in the TutorBridge demo.')).toBeVisible()
  await expect(page.getByText('Certificate of Mentoring')).toBeVisible()
  await shot(page, '12-verify-certificate', p)
})

test('sample page works and login page has only student and mentor', async ({ page }, info) => {
  await page.goto('/demo/student')
  await page.getByRole('button', { name: /How Plants Make Food/ }).click()
  await page.getByRole('button', { name: 'Make my quiz' }).click()
  await expect(page.getByText('Question 1 of 5')).toBeVisible()
  await page.goto('/login')
  await expect(page.getByRole('tab')).toHaveCount(2)
  await expect(page.getByText(/parent|guardian/i)).toHaveCount(0)
  await shot(page, '12-login', info.project.name)
})

test('in the browser: a sideways phone photo and a real photo of a printed page are read well', async ({ page }, info) => {
  test.setTimeout(300_000)
  for (const [name, minimum] of [['phone-soil-sideways-exif', 0.95], ['real-paperback-full', 0.85]] as const) {
    await page.goto('/demo/student')
    await page.getByTestId('photo-input').setInputFiles(`tests/fixtures/photos/${name}.jpg`)
    const textbox = page.getByLabel('Text from your page')
    await expect(textbox).toBeVisible({ timeout: 150_000 })
    const read = await textbox.inputValue()
    const { recall, precision } = wordAccuracy(readFileSync(`tests/fixtures/photos/${name.startsWith('real') ? 'real-paperback' : name}.txt`, 'utf8'), read)
    console.log(`[${info.project.name}] ${name}: ${(recall * 100).toFixed(1)}% of words read, ${(precision * 100).toFixed(1)}% of read words right`)
    writeFileSync(`${SHOTS}/${info.project.name}-ocr-${name}.txt`, read)
    expect(recall).toBeGreaterThanOrEqual(minimum)
    expect(precision).toBeGreaterThanOrEqual(0.85)
    await shot(page, `13-ocr-${name}`, info.project.name)
  }
})
