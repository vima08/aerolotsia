import { expect, test } from '@playwright/test'
import { NETWORK, chooseContracts, expectSameResults, findMover, openTable, playTurn, playWithReloads, sitDown, trackFailures } from '../e2e/party.ts'

test('a table and two phones finish a game over the network', async ({ browser }) => {
  test.setTimeout(120_000)
  const [host, first, second, stranger] = await Promise.all([1, 2, 3, 4].map(() => browser.newContext()))
  if (!host || !first || !second || !stranger) throw new Error('No contexts')

  const { table, code } = await openTable(host, NETWORK)
  await expect(table.getByRole('img', { name: 'QR-код для входа с телефона' })).toBeVisible()
  const phones = [await sitDown(first, code, 'Аня', NETWORK), await sitDown(second, code, 'Боря', NETWORK)]
  const third = await sitDown(stranger, code, 'Вера', NETWORK)
  await expect(table.getByRole('list', { name: 'Игроки' }).getByRole('listitem')).toHaveCount(3)
  await expect(table.getByRole('button', { name: 'Начать партию' })).toBeInViewport({ ratio: 1 })
  await third.getByRole('button', { name: 'Встать из-за стола' }).click()
  await expect(table.getByRole('list', { name: 'Игроки' }).getByRole('listitem')).toHaveCount(2)

  const failures = [table, ...phones].map(trackFailures)
  await table.getByRole('button', { name: 'Начать партию' }).click()
  await chooseContracts(phones)

  await test.step('nobody else can run the table', async () => {
    const page = await stranger.newPage()
    await page.goto(`./#/table?room=${code}`)
    await expect(page.getByRole('heading', { name: 'Этот стол открыт в другом браузере' })).toBeVisible()
  })

  for (let turn = 0; turn < 12; turn++) {
    const mover = await findMover(phones)
    if (turn === 2) {
      await table.goto('about:blank')
      await expect(mover.getByRole('status')).toHaveText('Ждём стол')
      await table.goBack()
      await expect(mover.getByRole('status')).toHaveText(/^Ваш ход/)
    }
    if (turn === 5) {
      const cards = await mover.getByRole('heading', { name: /^Груз/ }).innerText()
      await mover.reload()
      await expect(mover.getByRole('heading', { name: /^Груз/ })).toHaveText(cards)
      await expect(mover.getByRole('status')).toHaveText(/^Ваш ход/)
    }
    await playTurn(mover)
  }

  await expectSameResults([table, ...phones])
  expect(failures.flat()).toEqual([])
})

test.describe('with animations', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })

  test('any device may reload right after any press', async ({ browser }) => {
    test.setTimeout(240_000)
    const [host, first, second] = await Promise.all([1, 2, 3].map(() => browser.newContext()))
    if (!host || !first || !second) throw new Error('No contexts')
    const { table, code } = await openTable(host, NETWORK)
    const phones = [await sitDown(first, code, 'Аня', NETWORK), await sitDown(second, code, 'Боря', NETWORK)]
    await table.getByRole('button', { name: 'Начать партию' }).click()
    await chooseContracts(phones)
    const { reloads } = await playWithReloads(table, phones, 5)
    expect(reloads).toBeGreaterThan(15)
    await expectSameResults([table, ...phones])
  })
})

/** What Safari on iPhone did to a sleeping page: the sign-in saved in IndexedDB disappeared. */
test('a phone keeps its hand when IndexedDB is lost', async ({ browser }) => {
  const [host, first, second] = await Promise.all([1, 2, 3].map(() => browser.newContext()))
  if (!host || !first || !second) throw new Error('No contexts')
  const { table, code } = await openTable(host, NETWORK)
  const ann = await sitDown(first, code, 'Аня', NETWORK)
  await sitDown(second, code, 'Боря', NETWORK)
  await table.getByRole('button', { name: 'Начать партию' }).click()
  await ann.getByRole('region', { name: 'Выбор контрактов' }).waitFor()

  await ann.evaluate(async () => {
    const request = indexedDB.open('firebaseLocalStorageDb')
    const db = await new Promise<IDBDatabase>((resolve) => (request.onsuccess = () => resolve(request.result)))
    for (const store of db.objectStoreNames) db.transaction(store, 'readwrite').objectStore(store).clear()
    db.close()
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await ann.getByRole('button', { name: /^Оставить/ }).click()
  await expect(ann.getByRole('status')).toHaveText('Ждём остальных')

  await ann.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new Error('Connection to Indexed Database server lost')
    }
  })
  await ann.reload()
  await expect(ann.getByRole('status')).toHaveText('Ждём остальных')
})

test('a phone that lost its sign-in completely gets the seat back', async ({ browser }) => {
  const [host, first, second] = await Promise.all([1, 2, 3].map(() => browser.newContext()))
  if (!host || !first || !second) throw new Error('No contexts')
  const { table, code } = await openTable(host, NETWORK)
  const ann = await sitDown(first, code, 'Аня', NETWORK)
  await sitDown(second, code, 'Боря', NETWORK)
  await table.getByRole('button', { name: 'Начать партию' }).click()
  const cards = await ann.getByRole('region', { name: 'Груз' }).innerText()

  await ann.evaluate(() => localStorage.clear())
  await ann.reload()
  await ann.getByRole('button', { name: /Аня/ }).click()
  await table.getByRole('button', { name: 'Вернуть место' }).click()
  await expect(ann.getByRole('region', { name: 'Груз' })).toHaveText(cards, { useInnerText: true })
  await ann.getByRole('button', { name: /^Оставить/ }).click()
  await expect(ann.getByRole('status')).toHaveText('Ждём остальных')
})

test('a phone reconnects right after a long sleep', async ({ browser }) => {
  const [host, first] = await Promise.all([1, 2].map(() => browser.newContext()))
  if (!host || !first) throw new Error('No contexts')
  const { code } = await openTable(host, NETWORK)
  const ann = await sitDown(first, code, 'Аня', NETWORK)

  const sockets: string[] = []
  ann.on('websocket', (socket) => sockets.push(socket.url()))
  await ann.evaluate(() => {
    const show = (state: string) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    const realNow = Date.now
    show('hidden')
    Date.now = () => realNow() + 60_000
    show('visible')
    Date.now = realNow
  })
  await expect.poll(() => sockets.length).toBeGreaterThan(0)
  await expect(ann.getByRole('status')).toHaveText(/Вы за столом/)
})
