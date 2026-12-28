import { expect, test, type Page } from '@playwright/test'
import { chooseContracts, findMover, openTable, playTurn, sitDown, startParty, trackFailures } from './party.ts'

test.use({ contextOptions: { reducedMotion: 'no-preference' } })

/** Counts everything that has ever been put on the animation layer. */
const watchStage = (table: Page) =>
  table.evaluate(() => {
    const seen = { count: 0 }
    Object.assign(window, { stageSeen: seen })
    const layer = document.querySelector('.stage')
    if (!layer) throw new Error('No stage')
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) seen.count += addedNodes.length
    }).observe(layer, { childList: true })
  })
const stageSeen = (table: Page) => table.evaluate(() => (window as unknown as { stageSeen: { count: number } }).stageSeen.count)

test('cards fly over the table and leave nothing behind', async ({ context }) => {
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  await chooseContracts(phones)
  const mover = await findMover(phones)
  // Animations do not run in a tab that nobody sees.
  await table.bringToFront()
  await expect(table.locator('.stage > *')).toHaveCount(0)
  await watchStage(table)

  await mover.getByRole('button', { name: '3 карты вслепую' }).click()
  await expect.poll(() => stageSeen(table)).toBe(3)
  await expect(table.locator('.stage > *')).toHaveCount(0)
  expect(await table.evaluate(() => document.querySelector('main')?.getAnimations({ subtree: true }).length)).toBe(0)
})

test('nothing flies when motion is unwelcome', async ({ context }) => {
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  await table.emulateMedia({ reducedMotion: 'reduce' })
  await chooseContracts(phones)
  const mover = await findMover(phones)
  await table.bringToFront()
  await watchStage(table)
  await playTurn(mover)
  await findMover(phones)
  expect(await stageSeen(table)).toBe(0)
})

test('every island of the full map has its picture', async ({ context }) => {
  const { table, code } = await openTable(context)
  const phones = [await sitDown(context, code, 'Аня'), await sitDown(context, code, 'Боря')]
  await table.getByRole('radio', { name: /Полная/ }).check()
  await table.getByRole('button', { name: 'Начать партию' }).click()
  await chooseContracts(phones)
  const answers = await table.evaluate(async () => {
    const files = [...document.querySelectorAll('.map image[href*="island"]')].map((image) => image.getAttribute('href') ?? '')
    return Promise.all(files.map(async (file) => (await fetch(file)).headers.get('content-type')))
  })
  expect(answers).toEqual(Array(18).fill('image/webp'))
})

test('every picture loads, and phones do not download those of the table', async ({ context }) => {
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  const [phone] = phones
  if (!phone) throw new Error('No phone')
  const failures = [table, phone].map(trackFailures)
  const urls: string[] = []
  phone.on('request', (request) => urls.push(request.url()))
  phone.on('response', (response) => {
    if (response.status() >= 400) failures.push([response.url()])
  })
  await phone.reload()
  await chooseContracts(phones)
  await playTurn(await findMover(phones))

  for (const page of [table, phone]) {
    const broken = await page.evaluate(() => [...document.images].filter((image) => image.complete && image.naturalWidth === 0).map(({ src }) => src))
    expect(broken).toEqual([])
  }
  const mapPictures = await table.evaluate(async () => {
    const files = [...document.querySelectorAll('.map image')].map((image) => image.getAttribute('href') ?? '')
    const answers = await Promise.all(files.map(async (file) => (await fetch(file)).status))
    return { islands: files.filter((file) => file.includes('island')).length, answers: [...new Set(answers)] }
  })
  expect(mapPictures).toEqual({ islands: 8, answers: [200] })
  expect(urls.some((url) => url.includes('/art/cargo/'))).toBe(true)
  expect(urls.filter((url) => url.includes('/art/table/'))).toEqual([])
  expect(failures.flat()).toEqual([])

  // The hand can be drawn without a connection too.
  const saved = () =>
    phone.evaluate(async () => {
      const names = await caches.keys()
      return (await Promise.all(names.map(async (name) => (await caches.open(name)).keys()))).flat().map(({ url }) => url)
    })
  await expect.poll(async () => (await saved()).some((url) => url.includes('/art/cargo/'))).toBe(true)
})
