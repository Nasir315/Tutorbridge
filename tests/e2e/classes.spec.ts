import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const SHOTS = `${process.env.SHOTS_DIR ?? '/workspace/tutorbridge-shots'}/classes`
mkdirSync(SHOTS, { recursive: true })

async function shot(page: Page, name: string, project: string) {
  await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, fullPage: true })
}

/** Records any request that leaves this site. The demo should make none. */
const SITE = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173').hostname

function watchOutside(page: Page): string[] {
  const outside: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (['blob:', 'data:'].includes(url.protocol)) return
    if (![SITE, '127.0.0.1', 'localhost'].includes(url.hostname)) outside.push(request.url())
  })
  return outside
}

test('demo Classes: mentors and students find each other', async ({ page }, info) => {
  const p = info.project.name
  const outside = watchOutside(page)
  await page.goto('/demo')
  await page.getByRole('link', { name: 'Classes as Aien (mentor)' }).click()
  await expect(page.getByRole('heading', { name: 'Your classes' })).toBeVisible()
  await expect(page.getByText('✓ Verified college email')).toBeVisible()
  const science = page.getByRole('region', { name: 'Science · Class 7' })
  await expect(science.getByTestId('join-code')).toHaveText('K7M3QX')
  await expect(science.getByText('Kavya, Class 7')).toBeVisible()
  await shot(page, '01-mentor-classes', p)

  // Approve a student who asked to join.
  await science.getByRole('button', { name: 'Say yes' }).click()
  await expect(science.locator('.chip', { hasText: 'Kavya' })).toBeVisible()
  await expect(science.getByText('3 of 8 seats taken')).toBeVisible()

  // Make a class.
  await page.getByLabel('Subject').selectOption('Maths')
  await page.getByLabel('Class', { exact: true }).selectOption('6')
  await page.getByLabel('Day and time every week').fill('Thursdays, 5:00 PM')
  await page.getByRole('button', { name: 'Make class' }).click()
  await expect(page.getByRole('region', { name: 'Maths · Class 6' })).toBeVisible()

  // Mentors find students: invite an anonymous help request into the matching class.
  await page.getByRole('tab', { name: /Help requests/ }).click()
  const request = page.getByRole('listitem').filter({ hasText: 'A Class 6 student needs help with Maths' })
  await expect(request).toBeVisible()
  await expect(page.getByText('A Class 8 student needs help with English')).toBeVisible()
  await request.getByRole('button', { name: 'Invite to my Maths class' }).click()
  await expect(request.getByText('✓ Invited')).toBeVisible()
  await shot(page, '02-mentor-help-requests', p)

  // Students find mentors.
  await page.getByRole('link', { name: 'Switch to student view →' }).click()
  await expect(page.getByRole('heading', { name: 'Your classes' })).toBeVisible()
  await expect(page.getByText('Nasir · Class 7')).toBeVisible()
  await shot(page, '03-student-classes', p)
  const invite = page.getByRole('listitem').filter({ hasText: 'Social Science · Class 7' })
  await expect(invite.getByText('Sameer saw your help request and invited you.')).toBeVisible()
  await invite.getByRole('button', { name: 'Yes, join' }).click()
  await expect(invite.getByText('In this class')).toBeVisible()

  const maths = page.getByRole('listitem').filter({ hasText: 'Maths · Class 7' }).filter({ hasText: 'Arjun' })
  await expect(maths.getByText('✓ Verified')).toBeVisible()
  await maths.getByRole('button', { name: 'Ask to join' }).click()
  await expect(page.getByText('You asked to join. Waiting for Arjun to say yes.')).toBeVisible()

  await page.getByLabel('Class code').fill('r4tb8n')
  await page.getByRole('button', { name: 'Join class' }).click()
  await expect(page.getByText('You joined the class.')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'English · Class 8' }).getByText('In this class')).toBeVisible()
  await page.getByLabel('Class code').fill('ZZZZZZ')
  await page.getByRole('button', { name: 'Join class' }).click()
  await expect(page.getByText('That code did not work. Check it with your teacher.')).toBeVisible()

  await page.getByLabel('Subject').selectOption('Science')
  await page.getByRole('button', { name: 'Ask for help' }).click()
  await expect(page.getByText('Asked for help: Science')).toBeVisible()
  await shot(page, '04-student-after-joining', p)

  // The mentor sees the new request, with no name.
  await page.goto('/demo/mentor/classes')
  await page.getByRole('tab', { name: /Help requests/ }).click()
  await expect(page.getByText('A Class 7 student needs help with Science')).toHaveCount(2)
  await expect(page.getByText('Nasir', { exact: true })).toHaveCount(0)
  expect(outside).toEqual([])
})

test('demo Live Class: mentor and student connect in two tabs', async ({ page, context }, info) => {
  const p = info.project.name
  const outside = watchOutside(page)
  await page.goto('/demo/mentor/classes')
  const science = page.getByRole('region', { name: 'Science · Class 7' })
  await science.getByRole('button', { name: 'Start live class' }).click()
  await expect(page).toHaveURL(/\/demo\/live\/room-[a-z0-9]+\?as=mentor$/)
  await expect(page.getByRole('heading', { name: 'Ready to join?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Camera on' })).toBeVisible()
  await shot(page, '05-mentor-lobby', p)
  await page.getByRole('button', { name: 'Join live class' }).click()
  await expect(page.getByText('Waiting for students to join…')).toBeVisible()
  const link = await page.getByLabel('Live class link').inputValue()
  expect(link).toMatch(/\/demo\/live\/room-[a-z0-9]+\?as=student$/)

  // Second tab: the student.
  const student = await context.newPage()
  const studentOutside = watchOutside(student)
  await student.goto('/demo/student/classes')
  const banner = student.getByRole('region', { name: 'Live class now' })
  await expect(banner.getByText('Science · Class 7 with Aien')).toBeVisible()
  await shot(student, '06-student-live-banner', p)
  await banner.getByRole('link', { name: 'Join live class' }).click()
  await expect(student.getByRole('button', { name: 'Camera off' })).toBeVisible()
  await expect(student.getByText('Your camera starts off.', { exact: false })).toBeVisible()
  await student.getByRole('button', { name: 'Join live class' }).click()

  // Both tabs find each other through the signalling messages (BroadcastChannel between the tabs) and show
  // each other's tile with the trusted name. The video itself needs UDP between the tabs: set LIVE_MEDIA=1 on a
  // machine whose browser allows WebRTC to also check that they connect and that real video frames arrive.
  await expect(student.getByTestId('tile-peer')).toContainText('Aien', { timeout: 15_000 })
  await expect(page.getByTestId('tile-peer')).toContainText('Nasir', { timeout: 15_000 })
  if (process.env.LIVE_MEDIA) {
    await expect(page.locator('[data-testid="tile-peer"][data-connection="connected"]')).toHaveCount(1, { timeout: 30_000 })
    await expect(student.locator('[data-testid="tile-peer"][data-connection="connected"]')).toHaveCount(1, { timeout: 30_000 })
    await expect.poll(() => student.getByTestId('tile-peer').locator('video').evaluate((video: HTMLVideoElement) => video.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0)
  }

  await page.getByLabel('Everyone in the class sees what you write here.').fill('Today: photosynthesis\nNew words: chlorophyll, stomata')
  await expect(student.getByTestId('board-view')).toContainText('chlorophyll, stomata')

  await page.getByRole('button', { name: 'Mute Nasir' }).click()
  await expect(student.getByText('Your mentor turned your microphone off.')).toBeVisible()
  await expect(student.getByRole('button', { name: 'Mic off' })).toBeVisible()

  // The student turns their camera on; the mentor gets the video.
  await student.getByRole('button', { name: 'Camera off' }).click()
  await expect(student.getByRole('button', { name: 'Camera on' })).toBeVisible()
  await expect.poll(() => student.getByTestId('tile-self').locator('video').evaluate((video: HTMLVideoElement) => video.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0)
  if (process.env.LIVE_MEDIA) {
    await expect.poll(() => page.getByTestId('tile-peer').locator('video').evaluate((video: HTMLVideoElement) => video.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0)
  }
  await page.waitForTimeout(800)
  await shot(page, '07-mentor-live', p)
  await shot(student, '08-student-live', p)

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'End class' }).click()
  await expect(page.getByRole('heading', { name: 'You ended the class' })).toBeVisible()
  await expect(page.getByText('Verified live class')).toBeVisible()
  await expect(student.getByRole('heading', { name: 'The class has ended' })).toBeVisible({ timeout: 10_000 })
  await shot(page, '09-mentor-ended', p)
  await shot(student, '10-student-ended', p)

  // The live class is now in Sessions & hours, marked as verified.
  await page.goto('/demo/mentor')
  await page.getByRole('tab', { name: 'Sessions & hours' }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'Live class: Science · Class 7' })
  await expect(row.getByText('Verified live class')).toBeVisible()
  await expect(row).toContainText('Nasir')
  await expect(page.locator('.chip', { hasText: 'Verified live classes' })).toBeVisible()
  await shot(page, '11-sessions-verified', p)

  // A student who is not in a class cannot join its live class.
  await page.goto('/demo/mentor/classes')
  await page.getByRole('region', { name: 'English · Class 8' }).getByRole('button', { name: 'Start live class' }).click()
  const englishRoom = new URL(page.url()).pathname
  await student.goto(`${englishRoom}?as=student`)
  await expect(student.getByRole('heading', { name: 'Only students in this class can join' })).toBeVisible()
  await shot(student, '12-not-a-member', p)

  expect(outside).toEqual([])
  expect(studentOutside).toEqual([])
})

test('how it works page, footer link, and logged-out guards', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'How it works' }).click()
  await expect(page.getByRole('heading', { name: 'Where mentors come from' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Safety rules' })).toBeVisible()
  await expect(page.getByText('Built by A Mohammad Nasir ©')).toBeVisible()
  await shot(page, '13-how-it-works', info.project.name)
  await page.goto('/classes')
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/live/00000000-0000-4000-8000-000000000000')
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/login')
  await page.getByRole('link', { name: /Got a class code/ }).click()
  await expect(page.getByRole('heading', { name: 'Join with a class code' })).toBeVisible()
  await shot(page, '14-join-with-code', info.project.name)
  await page.goto('/login')
  await page.getByRole('tab', { name: 'I’m a mentor' }).click()
  await page.getByRole('button', { name: 'New mentor? Make an account' }).click()
  await expect(page.getByLabel('College')).toBeVisible()
  await shot(page, '15-mentor-signup', info.project.name)
})
