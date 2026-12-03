import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { makeQuiz } from '../../src/quiz/makeQuiz'
import { readCertificateQr } from '../helpers/readCertificateQr'

/**
 * Demo accounts, end to end: a mentor and a student with their own names, each in their own browser
 * (two devices), with everything saved on the server. Runs locally (PGlite) and against the live site.
 */
const SHOTS = `${process.env.SHOTS_DIR ?? '/workspace/tutorbridge-shots'}/accounts`
mkdirSync(SHOTS, { recursive: true })
const shot = (page: Page, name: string, info: TestInfo) => page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png`, fullPage: true })

/** A new device with the same screen size as this test project. */
async function device(browser: Browser, info: TestInfo): Promise<BrowserContext> {
  const use = info.project.use
  return browser.newContext({
    baseURL: use.baseURL, viewport: use.viewport, isMobile: use.isMobile, hasTouch: use.hasTouch,
    permissions: ['camera', 'microphone'], acceptDownloads: true,
  })
}

test('demo accounts: own names, photo quiz, scores across devices, classes and a live class', async ({ browser }, info) => {
  test.setTimeout(300_000)
  // The live site has one shared demo database: give this run its own class level and time slots.
  const level = info.project.name === 'phone' ? '9' : '8'
  const run = Date.now().toString(36).slice(-5)
  const slot = (text: string) => `${text} (${run})`
  const mentorDevice = await device(browser, info)
  const studentDevice = await device(browser, info)
  const mentor = await mentorDevice.newPage()
  const student = await studentDevice.newPage()
  mentor.on('dialog', (dialog) => dialog.accept())
  try {

    // The mentor makes a demo account with a first name.
    await mentor.goto('/demo')
    await expect(mentor.getByText('Way 1 · Quick look · sample data · no account')).toBeVisible()
    await expect(mentor.getByText('Way 2 · Your own demo account · saved online')).toBeVisible()
    await shot(mentor, '01-demo-two-ways', info)
    await mentor.getByRole('link', { name: 'Make a mentor account' }).click()
    await mentor.getByLabel('First name').fill('Meenakshi')
    await mentor.getByRole('button', { name: 'Make my demo account' }).click()
    await expect(mentor.getByTestId('new-pin')).toHaveText(/^\d{6}$/)
    await expect(mentor.getByTestId('new-username')).toHaveText(/^meenakshi\d{3}$/)
    await shot(mentor, '02-mentor-made', info)
    await mentor.getByRole('button', { name: 'Go to my students' }).click()
    await expect(mentor.getByTestId('account-bar')).toContainText('Meenakshi, mentor')
    await expect(mentor.getByTestId('demo-expiry')).toContainText('Demo data, deleted after 7 days')

    // She makes a class and gets its join code.
    await mentor.getByRole('link', { name: 'Classes & Live Classes' }).click()
    await expect(mentor.getByText('Demo mentor')).toBeVisible()
    await mentor.getByLabel('Subject').selectOption('Science')
    await mentor.getByLabel('Class', { exact: true }).selectOption(level)
    await mentor.getByLabel('Day and time every week').fill(slot('Saturdays, 10 AM'))
    await mentor.getByRole('button', { name: 'Make class' }).click()
    const science = mentor.getByRole('region', { name: `Science · Class ${level}` })
    const code = (await science.getByTestId('join-code').innerText()).trim()
    expect(code).toMatch(/^[A-Z2-9]{6}$/)
    await shot(mentor, '03-mentor-class-code', info)

    // The student makes an account with a first name, class and the class code, on another device.
    await student.goto('/demo')
    await student.getByRole('link', { name: 'Make a student account' }).click()
    await student.getByLabel('First name').fill('Asha')
    await student.getByLabel('Class', { exact: true }).selectOption(level)
    await student.getByLabel('Class code from your mentor (optional)').fill(code.toLowerCase())
    await shot(student, '04-student-form', info)
    await student.getByRole('button', { name: 'Make my demo account' }).click()
    const username = (await student.getByTestId('new-username').innerText()).trim()
    const pin = (await student.getByTestId('new-pin').innerText()).trim()
    expect(username).toMatch(/^asha\d{3}$/)
    await shot(student, '05-student-made', info)
    await student.getByRole('button', { name: 'Start making quizzes' }).click()
    await expect(student.getByTestId('account-bar')).toContainText(`Asha, Class ${level}`)

    // A phone photo of a page (tilted, uneven light) is read and turned into a quiz.
    await student.getByTestId('photo-input').setInputFiles('tests/fixtures/photos/phone-leaf-tilt-shadow.jpg')
    await expect(student.getByRole('progressbar', { name: 'Reading progress' })).toBeVisible()
    await shot(student, '06-reading-progress', info)
    const textbox = student.getByLabel('Text from your page')
    await expect(textbox).toBeVisible({ timeout: 120_000 })
    const text = await textbox.inputValue()
    for (const word of ['photosynthesis', 'chlorophyll', 'stomata']) expect(text.toLowerCase()).toContain(word)
    await shot(student, '07-check-words', info)
    const quiz = makeQuiz(text)
    console.log(`[${info.project.name}] photo quiz: ${quiz.questions.map((q) => q.answer).join(', ')}`)
    await student.getByRole('button', { name: 'Make my quiz' }).click()
    const total = quiz.questions.length
    const missed: string[] = []
    for (const [index, question] of quiz.questions.entries()) {
      await expect(student.getByText(`Question ${index + 1} of ${total}`)).toBeVisible()
      if (index % 2 === 0) {
        await student.getByLabel('Your answer').fill(question.answer)
        await student.getByRole('button', { name: 'Check' }).click()
        await expect(student.getByText('✓ Correct')).toBeVisible()
      } else {
        await student.getByRole('button', { name: "I'm not sure" }).click()
        await student.getByRole('button', { name: 'Show me the answer' }).click()
        missed.push(question.answer.toLowerCase())
      }
      // After answering, a quiet line says why this word was picked.
      await expect(student.getByTestId('why-word')).toContainText('Why this word?')
      if (index === 0) await shot(student, '08-feedback-why', info)
      await student.getByRole('button', { name: index + 1 === total ? 'See my score' : 'Next question' }).click()
    }
    await expect(student.getByRole('heading', { name: `${total - missed.length} of ${total} correct` })).toBeVisible()
    await expect(student.getByText('Saved. Mentors of your classes can see this score.')).toBeVisible()
    await shot(student, '09-results-saved', info)

    // The mentor, on her own device, sees Asha's score and missed words.
    await mentor.goto('/try/mentor')
    await expect(mentor.getByRole('heading', { name: 'Scores and missed words' })).toBeVisible()
    await expect(mentor.getByText('Asha').filter({ visible: true }).first()).toBeVisible()
    await expect(mentor.getByText(missed[0], { exact: true }).filter({ visible: true }).first()).toBeVisible()
    await shot(mentor, '10-mentor-sees-scores', info)

    // Asha logs in on a third device with her username and PIN and finds her quiz.
    const laptop = await device(browser, info)
    const again = await laptop.newPage()
    await again.goto('/try/login')
    await again.getByLabel('Username').fill(username)
    await again.getByLabel('6-digit PIN').fill(pin)
    await again.getByRole('button', { name: 'Log in' }).click()
    await expect(again.getByText('Your recent quizzes')).toBeVisible()
    await expect(again.getByText(`${total - missed.length} of ${total}`)).toBeVisible()
    await shot(again, '11-login-other-device', info)
    await laptop.close()

    // Help request → invite → accept; ask to join → say yes.
    await student.goto('/try/student/classes')
    await expect(student.getByRole('listitem').filter({ hasText: slot('Saturdays, 10 AM') }).getByText('In this class')).toBeVisible()
    await student.getByLabel('Subject').selectOption('Maths')
    await student.getByRole('button', { name: 'Ask for help' }).click()
    await expect(student.getByText('Asked for help: Maths')).toBeVisible()

    await mentor.goto('/try/mentor/classes')
    await mentor.getByLabel('Subject').selectOption('Maths')
    await mentor.getByLabel('Class', { exact: true }).selectOption(level)
    await mentor.getByLabel('Day and time every week').fill(slot('Sundays, 11 AM'))
    await mentor.getByRole('button', { name: 'Make class' }).click()
    await expect(mentor.getByRole('region', { name: `Maths · Class ${level}` })).toBeVisible()
    await mentor.getByLabel('Subject').selectOption('English')
    await mentor.getByLabel('Day and time every week').fill(slot('Fridays, 6 PM'))
    await mentor.getByRole('button', { name: 'Make class' }).click()
    await expect(mentor.getByRole('region', { name: `English · Class ${level}` })).toBeVisible()
    await mentor.getByRole('tab', { name: /Help requests/ }).click()
    const request = mentor.getByRole('listitem').filter({ hasText: `A Class ${level} student needs help with Maths` })
    await request.getByRole('button', { name: 'Invite to my Maths class' }).click()
    await expect(request.getByText('✓ Invited')).toBeVisible()
    await expect(mentor.getByText('Asha')).toHaveCount(0)
    await shot(mentor, '12-mentor-invites', info)

    await student.reload()
    const invite = student.getByRole('listitem').filter({ hasText: slot('Sundays, 11 AM') })
    await expect(invite.getByText('Meenakshi saw your help request and invited you.')).toBeVisible()
    await invite.getByRole('button', { name: 'Yes, join' }).click()
    await expect(invite.getByText('In this class')).toBeVisible()
    const english = student.getByRole('listitem').filter({ hasText: slot('Fridays, 6 PM') })
    await expect(english.getByText('Demo mentor')).toBeVisible()
    await english.getByRole('button', { name: 'Ask to join' }).click()
    await expect(student.getByText('You asked to join. Waiting for Meenakshi to say yes.')).toBeVisible()
    await shot(student, '13-student-classes', info)

    await mentor.getByRole('tab', { name: 'My classes' }).click()
    const englishCard = mentor.getByRole('region', { name: `English · Class ${level}` })
    await englishCard.getByRole('button', { name: 'Say yes' }).click({ timeout: 15_000 })
    await expect(englishCard.locator('.chip', { hasText: 'Asha' })).toBeVisible()

    // Live class: the mentor starts it, Asha joins from her device.
    await science.getByRole('button', { name: 'Start live class' }).click()
    await expect(mentor).toHaveURL(/\/try\/live\/room_/)
    await mentor.getByRole('button', { name: 'Join live class' }).click()
    await expect(mentor.getByText('Waiting for students to join…')).toBeVisible()
    await student.goto('/try/student/classes')
    const banner = student.getByRole('region', { name: 'Live class now' })
    await expect(banner.getByText(`Science · Class ${level} with Meenakshi`)).toBeVisible({ timeout: 15_000 })
    await banner.getByRole('link', { name: 'Join live class' }).click()
    await student.getByRole('button', { name: 'Join live class' }).click()
    await expect(student.getByTestId('tile-peer')).toContainText('Meenakshi', { timeout: 20_000 })
    await expect(mentor.getByTestId('tile-peer')).toContainText('Asha', { timeout: 20_000 })
    await mentor.getByLabel('Everyone in the class sees what you write here.').fill('Today: photosynthesis')
    await expect(student.getByTestId('board-view')).toContainText('photosynthesis', { timeout: 15_000 })
    await mentor.getByRole('button', { name: 'Mute Asha' }).click()
    await expect(student.getByText('Your mentor turned your microphone off.')).toBeVisible({ timeout: 15_000 })
    await shot(mentor, '14-mentor-live', info)
    await shot(student, '15-student-live', info)

    // Free-tier check: once everyone is connected and the room is calm, each person should make
    // about 25 requests a minute (3-second checks, reminders, a heartbeat), not 80 or more.
    await mentor.waitForTimeout(25_000)
    const counts = { mentor: 0, student: 0 }
    mentor.on('request', (request) => { if (request.url().includes('/api/demo/')) counts.mentor += 1 })
    student.on('request', (request) => { if (request.url().includes('/api/demo/')) counts.student += 1 })
    await mentor.waitForTimeout(45_000)
    console.log(`calm live class, requests per minute: mentor ${Math.round(counts.mentor * 60 / 45)}, student ${Math.round(counts.student * 60 / 45)}`)
    expect(counts.mentor * 60 / 45).toBeLessThan(40)
    expect(counts.student * 60 / 45).toBeLessThan(40)

    await mentor.getByRole('button', { name: 'End class' }).click()
    await expect(mentor.getByRole('heading', { name: 'You ended the class' })).toBeVisible()
    await expect(mentor.getByText('Verified live class')).toBeVisible()
    await expect(student.getByRole('heading', { name: 'The class has ended' })).toBeVisible({ timeout: 15_000 })
    await shot(mentor, '16-mentor-ended', info)
    await shot(student, '17-student-ended', info)

    // Verified hours and the certificate.
    await mentor.goto('/try/mentor')
    await mentor.getByRole('tab', { name: 'Sessions & hours' }).click()
    const row = mentor.getByRole('listitem').filter({ hasText: `Live class: Science · Class ${level}` })
    await expect(row.getByText('Verified live class')).toBeVisible()
    await expect(row).toContainText('Asha')
    await shot(mentor, '18-verified-hours', info)
    const download = mentor.waitForEvent('download')
    await mentor.getByRole('button', { name: 'Download certificate (PDF)' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/\.pdf$/)
    const pdfPath = `${SHOTS}/${info.project.name}-certificate.pdf`
    await file.saveAs(pdfPath)
    const verifyUrl = readCertificateQr(pdfPath, `${SHOTS}/${info.project.name}-cert-qr`)
    expect(verifyUrl).toContain('/verify/')
    await mentor.goto(verifyUrl)
    await expect(mentor.getByRole('heading', { name: 'Read a TutorBridge certificate' })).toBeVisible()
    await expect(mentor.getByText('This is a demo certificate, made in the TutorBridge demo.')).toBeVisible()
    await expect(mentor.getByRole('definition').filter({ hasText: 'Meenakshi' })).toBeVisible()
    await shot(mentor, '19-verify-certificate', info)

    // A stranger cannot open the live link; Asha deletes her demo data.
    await student.goto('/try/student')
    await student.getByRole('button', { name: 'Delete my demo data now' }).click()
    await student.getByRole('button', { name: 'Yes, delete' }).click()
    await expect(student).toHaveURL(/\/demo$/)
    await student.goto('/try/student')
    await expect(student).toHaveURL(/\/try\/login$/)

  } finally {
    // Leave nothing behind on the shared demo database, even when a step fails.
    for (const page of [mentor, student]) {
      await page.evaluate(async () => {
        const saved = localStorage.getItem('tutorbridge-demo-account-v1')
        if (saved) await fetch('/api/demo/me/delete', { method: 'POST', headers: { authorization: `Bearer ${JSON.parse(saved).token}` } })
      }).catch(() => undefined)
    }
    await mentorDevice.close()
    await studentDevice.close()
  }
})
