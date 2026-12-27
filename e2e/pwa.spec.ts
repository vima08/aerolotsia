import { expect, test, type Page } from '@playwright/test'
import { chooseContracts, findMover, openTable, playTurn, sitDown, startParty } from './party.ts'

/** Names of the files kept for an offline start. */
const savedFiles = (page: Page) =>
  page.evaluate(async () => {
    const names = await caches.keys()
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()))
    return requests.flat().map(({ url }) => url)
  })

const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

test('the game can be installed', async ({ page, request }) => {
  await page.goto('./?local#/hand')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const base = new URL(href ?? '', page.url())
  const manifest = (await (await request.get(base.href)).json()) as {
    start_url: string
    scope: string
    icons: { src: string; sizes: string }[]
  }
  const scope = new URL(manifest.scope, base).href
  expect(scope).toMatch(/\/aerolotsia\/$/)
  expect(new URL(manifest.start_url, base).href).toBe(`${scope}#/hand`)

  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  for (const { src, sizes } of [...manifest.icons, { src: touchIcon ?? '', sizes: '180x180' }]) {
    const png = await (await request.get(new URL(src, base).href)).body()
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes)
  }
})

test('a phone opens the game without a connection and never saves the table', async ({ page, context }) => {
  await page.goto('./?local#/hand')
  await expect.poll(() => savedFiles(page)).toEqual(
    expect.arrayContaining([expect.stringMatching(/aerolotsia\/$/), expect.stringContaining('HandScreen')]),
  )
  expect((await savedFiles(page)).filter((url) => url.includes('TableScreen'))).toEqual([])

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Рука' })).toBeVisible()
  // Proves that the worker itself had no connection: otherwise this would be a 404 answer.
  expect(await page.evaluate(() => fetch('assets/missing.js').then(({ status }) => status, () => 'offline'))).toBe('offline')
})

test.describe('a new version', () => {
  test.use({ serviceWorkers: 'block' })

  test('is offered but never interrupts the game', async ({ context }) => {
    const { phones } = await startParty(context, ['Аня', 'Боря'])
    await chooseContracts(phones)
    const mover = await findMover(phones)
    const banner = mover.getByRole('complementary', { name: 'Обновление' })
    await mover.evaluate(() => Object.assign(window, { sameDocument: true }))

    await comeBack(mover)
    await mover.waitForLoadState('networkidle')
    await expect(banner).toBeHidden()

    await context.route(/\/aerolotsia\/$/, async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace(/index-[\w-]+\.js/, 'index-next.js') })
    })
    await comeBack(mover)
    await expect(banner).toBeVisible()
    expect(await mover.evaluate(() => 'sameDocument' in window)).toBe(true)
    await banner.getByRole('button', { name: 'Позже' }).click()
    await expect(banner).toBeHidden()
    await playTurn(mover)
    await context.unroute(/\/aerolotsia\/$/)
  })

  test('keeps the hand after an update', async ({ context }) => {
    const { phones } = await startParty(context, ['Аня', 'Боря'])
    const [ann] = phones
    if (!ann) throw new Error('No phone')
    const cards = await ann.getByRole('region', { name: 'Груз' }).innerText()
    await ann.route(/\/aerolotsia\/$/, (route) => route.fulfill({ body: '<script type="module" crossorigin src="/next.js"></script>' }))
    await comeBack(ann)
    await ann.getByRole('button', { name: 'Обновить' }).click()
    await expect(ann.getByRole('region', { name: 'Груз' })).toHaveText(cards, { useInnerText: true })
  })
})

test('the screen stays on at the table and in the hand', async ({ context }) => {
  await context.addInitScript(() => {
    const locks: { released: boolean }[] = []
    const request = () => {
      const lock = { released: false, release: () => Promise.resolve() }
      locks.push(lock)
      return Promise.resolve(lock)
    }
    Object.defineProperty(navigator, 'wakeLock', { value: { request } })
    Object.assign(window, { locks })
  })
  const lockCount = (page: Page) => page.evaluate(() => (window as unknown as { locks: unknown[] }).locks.length)

  const { table, code } = await openTable(context)
  await expect.poll(() => lockCount(table)).toBe(1)
  const phone = await sitDown(context, code, 'Аня')
  await expect.poll(() => lockCount(phone)).toBe(1)

  await comeBack(phone)
  expect(await lockCount(phone)).toBe(1)
  // The browser lets the lock go when the phone sleeps.
  await phone.evaluate(() => (window as unknown as { locks: { released: boolean }[] }).locks.forEach((lock) => (lock.released = true)))
  await comeBack(phone)
  await expect.poll(() => lockCount(phone)).toBe(2)
})

test('the start pages lead back to the last game', async ({ context }) => {
  const { table, code } = await openTable(context)
  const phone = await sitDown(context, code, 'Аня')
  await phone.goto('./?local#/hand')
  await phone.getByRole('link', { name: `Вернуться в партию ${code}` }).click()
  await expect(phone.getByText('Ждём начала партии')).toBeVisible()

  await table.goto('./?local#/table')
  await table.getByRole('link', { name: `Вернуться к партии ${code}` }).click()
  await expect(table.getByTestId('room-code')).toHaveText(code)
})

test('a table closed for good continues in a new tab', async ({ context }) => {
  const { table, code, phones } = await startParty(context, ['Аня', 'Боря'])
  await chooseContracts(phones)
  await findMover(phones)
  await table.close({ runBeforeUnload: true })

  const next = await context.newPage()
  await next.goto(`./?local#/table?room=${code}`)
  await expect(next.getByRole('heading', { name: 'Этот стол сейчас закрыт' })).toBeVisible()
  await next.getByRole('button', { name: 'Продолжить здесь' }).click()
  await playTurn(await findMover(phones))
})

test('a duplicated table tab does not run the same game', async ({ context }) => {
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  await chooseContracts(phones)
  // Like "duplicate tab", this copies sessionStorage.
  const [copy] = await Promise.all([context.waitForEvent('page'), table.evaluate(() => void window.open(window.location.href))])
  await expect(copy.getByRole('heading', { name: 'Этот стол открыт в другой вкладке' })).toBeVisible()
  await playTurn(await findMover(phones))
  await table.reload()
  await expect(table.getByRole('heading', { name: /Раунд 1 из 6/ })).toBeVisible()
})
