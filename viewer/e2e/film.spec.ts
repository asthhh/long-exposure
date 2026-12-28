import { expect, test, type Page } from '@playwright/test'

/** How much light is in the picture: the share of warm pixels. */
const light = (page: Page) =>
  page.evaluate(() => {
    const from = document.querySelector<HTMLCanvasElement>('.picture canvas')!
    const c = document.createElement('canvas')
    c.width = c.height = 160
    const g = c.getContext('2d')!
    g.drawImage(from, 0, 0, 160, 160)
    const d = g.getImageData(0, 0, 160, 160).data
    let warm = 0
    let cool = 0
    let bright = 0
    for (let i = 0; i < d.length; i += 4) {
      if (d[i]! > 90 && d[i]! > d[i + 2]! * 1.25) warm++
      if (d[i + 2]! > 110 && d[i + 2]! > d[i]! * 1.3) cool++
      if (d[i]! + d[i + 1]! + d[i + 2]! > 540) bright++
    }
    return { warm, cool, bright }
  })

const side = (page: Page) => page.getByLabel('Side')
const rounds = (page: Page) => page.getByLabel('Rounds', { exact: true })

test.beforeEach(async ({ page }) => {
  const wrong: string[] = []
  page.on('pageerror', (e) => wrong.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) wrong.push(m.text())
  })
  ;(page as unknown as { wrong: string[] }).wrong = wrong
  await page.goto('/')
  await expect(page.locator('.habits .row').first()).toBeVisible()
})
test.afterEach(async ({ page }) => {
  expect((page as unknown as { wrong: string[] }).wrong).toEqual([])
})

test('the first picture is full of light and says what it is', async ({ page }) => {
  await expect(page.locator('.caption')).toContainText('76 rounds on top of each other, the first 20 seconds')
  await expect.poll(async () => (await light(page)).warm).toBeGreaterThan(400)
  await expect(page.locator('.row').first()).toContainText('melya sets Viper’s poison cloud'.replace('’', "'"))
})

test('a habit opens on the print and closes again', async ({ page }) => {
  await page.getByRole('button', { name: /toxic screen from B Site/ }).click()
  await expect(page.locator('.caption')).toContainText('58 of 64 rounds')
  await expect(page.locator('.now')).toHaveText('0:00')
  await expect(page.locator('.sentence')).toContainText('melya')
  await page.keyboard.press('Escape')
  await expect(page.locator('.sentence')).toContainText('everyone')
  await expect(page.locator('.caption')).toContainText('76 rounds')
})

test('the match after the cut shows what came back', async ({ page }) => {
  await page.getByRole('button', { name: 'Show what came back' }).click()
  await expect(page.locator('.match')).toContainText(/Cloud9 GC, 20 July: expected \d+%, came \d+%/)
  await expect(page.getByText('then 11 of 12')).toBeVisible()
  await expect(page.getByText('then 0 of 12')).toBeVisible()
  await expect(page.locator('.caption')).toContainText('88 rounds')
  await page.getByRole('button', { name: 'Hide the match again' }).click()
  await expect(page.locator('.caption')).toContainText('76 rounds')
})

test('filters change the rounds, the numbers and the picture', async ({ page }) => {
  await side(page).selectOption('0')
  await expect(page.locator('.caption')).toContainText('65 rounds')
  await rounds(page).selectOption('site-A')
  await expect(page.locator('.caption')).toContainText('17 rounds')
  await expect(page.locator('.facts')).toContainText('The bomb went down in 17: 17 on A')
  await expect(page.locator('.frame')).toHaveCount(17)
})

test('a double exposure has two lights and names the rooms that differ', async ({ page }) => {
  await side(page).selectOption('0')
  await page.getByRole('checkbox', { name: 'Double exposure' }).check({ force: true })
  await rounds(page).selectOption('site-A')
  await page.getByLabel('Rounds in the second exposure').selectOption('site-C')
  await expect(page.locator('.pair').first()).toContainText('A L')
  await expect(page.locator('.sure').first()).toHaveText('More than chance')
  await expect.poll(async () => (await light(page)).cool).toBeGreaterThan(100)
  expect((await light(page)).warm).toBeGreaterThan(100)
})

test('the negative is a pale print', async ({ page }) => {
  await page.getByRole('checkbox', { name: 'Negative' }).check({ force: true })
  await expect.poll(async () => (await light(page)).bright).toBeGreaterThan(12_000)
  await expect(page.locator('.caption')).toContainText('Red hatching')
})

test('the meter reads the room under the pointer', async ({ page }) => {
  const box = (await page.locator('.picture').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.46, box.y + box.height * 0.14)
  await expect(page.locator('.meter')).toContainText('A Site')
  await expect(page.locator('.meter')).toContainText(/\d+ of \d+ rounds/)
  await expect(page.locator('.meter')).toContainText(/League \d+%/)
  await page.mouse.move(box.x + 4, box.y + 4)
  await expect(page.locator('.meter')).toHaveCount(0)
})

test('time runs, stops and can be set from the keyboard', async ({ page }) => {
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect.poll(async () => Number((await page.locator('.now').textContent())!.split(':')[1])).toBeGreaterThan(22)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await page.keyboard.press('1')
  await expect(page.getByRole('radio', { name: '2″' })).toBeChecked()
  await page.getByLabel('Moment of the round').fill('-10')
  await expect(page.locator('.now')).toHaveText('setup')
  await expect(page.locator('.caption')).toContainText('before the barriers drop')
})

test('one round can be watched, and crossed out for good', async ({ page }) => {
  const frame = page.locator('.frame').nth(3)
  await frame.locator('.see').click()
  await expect(page.locator('.caption')).toContainText(/Round 4, (won|lost) after \d+ seconds/)
  await page.getByRole('button', { name: 'Back to all rounds' }).click()
  await frame.hover()
  await frame.locator('.strike').click()
  await expect(page.locator('.caption')).toContainText('75 rounds')
  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.locator('.caption')).toContainText('75 rounds')
  await expect(page.locator('.frame.out')).toHaveCount(1)
})

test('kept habits make a match card', async ({ page }) => {
  await page.getByRole('button', { name: 'Keep', exact: true }).first().click()
  await page.getByRole('button', { name: 'Keep', exact: true }).first().click()
  await page.getByRole('button', { name: /Match card/ }).click()
  await expect(page.locator('.prints li')).toHaveCount(2)
  await expect(page.locator('.prints')).toContainText('Seen in 47 of 64 rounds')
  await expect
    .poll(() =>
      page
        .locator('.prints canvas')
        .first()
        .evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(360, 360, 1, 1).data[3]),
    )
    .toBe(255)
  await page.getByLabel('What we do about it').fill('Smoke Garage first.')
  await page.waitForTimeout(500)
  await page.reload()
  await page.getByRole('button', { name: /Match card/ }).click()
  await expect(page.getByLabel('What we do about it')).toHaveValue('Smoke Garage first.')
  await page.getByRole('button', { name: 'Take off' }).first().click()
  await expect(page.locator('.prints li')).toHaveCount(1)
})

test('the proof page shows every kind of habit', async ({ page }) => {
  await page.getByRole('button', { name: 'What lasts' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('gone in the next match')
  await expect(page.locator('.plot .line')).toHaveCount(8)
  await expect(page.locator('tbody tr')).toHaveCount(8)
})

test('Cloud9 GC gives its attack on Lotus away', async ({ page }) => {
  await page.getByLabel('Team and map').selectOption({ label: 'Cloud9 GC on Lotus' })
  await expect(page.locator('.rebate')).toContainText('Cloud9 GC')
  await side(page).selectOption('0')
  await page.getByRole('checkbox', { name: 'Double exposure' }).check({ force: true })
  await rounds(page).selectOption('site-C')
  await page.getByLabel('Rounds in the second exposure').selectOption('site-A')
  await page.keyboard.press('1')
  await page.getByLabel('Moment of the round').fill('10')
  await expect(page.locator('.now')).toHaveText('0:10')
  const first = page.locator('.pair').first()
  await expect(first).toContainText('C Mound')
  await expect(first).toContainText('More than chance')
  console.log(
    'the insight in the README:',
    (await page.locator('.pair').allInnerTexts()).map((t) => t.replaceAll('\n', ' ')),
  )
})

test('another roll can be put on the table', async ({ page }) => {
  await page.getByLabel('Team and map').selectOption({ label: 'Cloud9 GC on Lotus' })
  await expect(page.locator('.rebate')).toContainText('Cloud9 GC')
  await side(page).selectOption('0')
  await expect(page.locator('.row').first()).toContainText('toxic screen from A Lobby')
  await expect(page.locator('.match')).toHaveCount(0)
})

test('a small screen shows everything without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.picture')).toBeVisible()
  for (const name of ['Film', 'What lasts', 'Match card']) {
    await page
      .getByRole('button', { name: new RegExp(name) })
      .first()
      .click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
})

test('without films the page says so and offers another try', async ({ page }) => {
  await page.route('**/rolls/*.lxr.gz', (r) => r.fulfill({ status: 404, body: 'gone' }))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'The film did not come out' })).toBeVisible()
  await page.unroute('**/rolls/*.lxr.gz')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.habits .row').first()).toBeVisible()
  ;(page as unknown as { wrong: string[] }).wrong.length = 0
})
