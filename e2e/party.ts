import { expect, type BrowserContext, type Page } from '@playwright/test'

/** Fails the test on any error in the page; call the result at the end. */
export function trackFailures(page: Page) {
  const failures: string[] = []
  page.on('pageerror', (error) => failures.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text())
  })
  return failures
}

/**
 * Makes the browser as old as the one in a TV, which stays at the version it was sold with.
 * Chromium 108 knows none of these. Call it before opening pages.
 */
export async function useTvBrowser(context: BrowserContext) {
  await context.addInitScript(() => {
    const newer: [object, string[]][] = [
      [Array.prototype, ['toSorted', 'toSpliced', 'toReversed', 'with']],
      [Array, ['fromAsync']],
      [Object, ['groupBy']],
      [Map, ['groupBy']],
      [Promise, ['withResolvers', 'try']],
      [Set.prototype, ['union', 'intersection', 'difference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom', 'symmetricDifference']],
      [URL, ['canParse', 'parse']],
      [AbortSignal, ['any']],
    ]
    for (const [owner, names] of newer) for (const name of names) Reflect.deleteProperty(owner, name)
  })
}

/** `?local` keeps the game inside one browser; an empty query uses the network. */
export const LOCAL = '?local'
export const NETWORK = ''

export async function openTable(context: BrowserContext, query = LOCAL) {
  const table = await context.newPage()
  await table.setViewportSize({ width: 1920, height: 1080 })
  await table.goto(`./${query}#/table`)
  await table.getByRole('button', { name: 'Создать партию' }).click()
  const code = (await table.getByTestId('room-code').innerText()).trim()
  expect(code).toMatch(/^\d{6}$/)
  return { table, code }
}

export async function sitDown(context: BrowserContext, code: string, name: string, query = LOCAL) {
  const phone = await context.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.goto(`./${query}#/hand`)
  await phone.getByLabel('Код со стола').fill(code)
  await phone.getByRole('button', { name: 'Войти' }).click()
  await phone.getByLabel('Ваше имя').fill(name)
  await phone.getByRole('button', { name: 'Сесть' }).click()
  await expect(phone.getByText('Ждём начала партии')).toBeVisible()
  return phone
}

export async function startParty(context: BrowserContext, names: string[]) {
  const { table, code } = await openTable(context)
  const phones: Page[] = []
  for (const name of names) phones.push(await sitDown(context, code, name))
  await table.getByRole('button', { name: 'Начать партию' }).click()
  return { table, code, phones }
}

export async function chooseContracts(phones: Page[]) {
  await Promise.all(phones.map((phone) => phone.getByRole('button', { name: /^Оставить/ }).click()))
}

export async function findMover(phones: Page[]): Promise<Page> {
  let mover: Page | undefined
  await expect(async () => {
    for (const phone of phones) {
      if (await phone.getByText(/^Ваш ход/).isVisible()) mover = phone
    }
    expect(mover).toBeDefined()
  }).toPass({ intervals: [20, 50, 100] })
  return mover as Page
}

/** Claims a route when the hand allows it, otherwise loads blind; then ends the turn. */
export async function playTurn(phone: Page) {
  const status = phone.getByRole('status')
  for (const left of [2, 1]) {
    await expect(status).toHaveText(`Ваш ход, действий: ${left}`)
    const route = phone.getByRole('region', { name: 'Маршруты' }).locator('button:enabled').first()
    if (await route.isVisible()) {
      await route.click()
      await phone.getByRole('button', { name: 'Занять маршрут' }).click()
    } else {
      await phone.getByRole('button', { name: '3 карты вслепую' }).click()
    }
  }
  await expect(status).toHaveText('Ваш ход, действий: 0')
  await phone.getByRole('button', { name: 'Закончить ход' }).click()

  const discard = phone.getByRole('region', { name: 'Сброс лишних карт' })
  const done = phone.getByRole('button', { name: 'Сбросить и закончить ход' })
  if (await discard.isVisible()) {
    while (!(await done.isVisible())) await discard.locator('button[aria-label^="Добавить"]:enabled').first().click()
    await done.click()
  }
  // With two players the same one may open the next season, so only this turn has to be over.
  await expect(phone.getByText('Ваш ход, действий: 0')).toBeHidden()
}

/** A repeatable source of numbers below `limit` (mulberry32), so that a failed game can be played again. */
function numbers(seed: number) {
  let state = seed
  return (limit: number) => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) % limit
  }
}

const cardCount = (phone: Page) => phone.getByRole('heading', { name: /^Груз/ })

/** Presses one button of the turn and does not wait for the answer. */
async function pressNext(phone: Page) {
  const quick = { timeout: 5000 }
  const discard = phone.getByRole('region', { name: 'Сброс лишних карт' })
  const route = phone.getByRole('region', { name: 'Маршруты' }).locator('button:enabled').first()
  if (await phone.getByText('Ваш ход, действий: 0').isVisible()) {
    await phone.getByRole('button', { name: 'Закончить ход' }).click(quick)
    const done = phone.getByRole('button', { name: 'Сбросить и закончить ход' })
    if (await discard.isVisible()) {
      while (!(await done.isVisible())) await discard.locator('button[aria-label^="Добавить"]:enabled').first().click(quick)
      await done.click(quick)
    }
  } else if (await route.isVisible()) {
    await route.click(quick)
    await phone.getByRole('button', { name: 'Занять маршрут' }).click(quick)
  } else {
    await phone.getByRole('button', { name: '3 карты вслепую' }).click(quick)
  }
}

/** Plays to the end, reloading the table and the phones right after a press. */
export async function playWithReloads(table: Page, phones: Page[], seed: number) {
  const next = numbers(seed)
  const results = table.getByRole('region', { name: 'Итоги' })
  let reloads = 0
  for (let press = 0; press < 100; press++) {
    let mover: Page | undefined
    await expect(async () => {
      mover = undefined
      for (const phone of phones) if (await phone.getByText(/^Ваш ход/).isVisible()) mover = phone
      expect(mover !== undefined || (await results.isVisible())).toBe(true)
    }).toPass({ intervals: [20, 50, 100], timeout: 20_000 })
    if (!mover) return { reloads }
    const active = mover
    const idle = phones.filter((phone) => phone !== active)

    const before = await Promise.all(idle.map((phone) => cardCount(phone).innerText()))
    const status = await active.getByRole('status').innerText()
    try {
      await pressNext(active)
    } catch {
      // A phone that reloaded before the last answer came may still have been showing the old choice.
      continue
    }
    const victims = [[], [], [table], [active], idle, [table, active], [table, ...phones]][next(7)] ?? []
    await active.waitForTimeout(next(3) * 40)
    await Promise.all(victims.map((page) => page.reload()))
    reloads += victims.length

    // Either the move has been made, or the player still has it.
    const waiting = ['Ждём стол', 'Нет связи', 'Отправляем…']
    if (!victims.includes(active)) waiting.push(status)
    await expect(async () => {
      if (await active.getByRole('region', { name: 'Итоги' }).isVisible()) return
      expect(waiting).not.toContain(await active.getByRole('status').innerText({ timeout: 1000 }))
    }).toPass({ intervals: [20, 50, 100], timeout: 20_000 })
    // A second board gives the first owner a card, so a hand may grow by one but never shrink.
    for (const [i, phone] of idle.entries()) {
      const count = (text: string) => Number(/\d+/.exec(text)?.[0])
      await expect(async () => {
        if (await phone.getByRole('region', { name: 'Итоги' }).isVisible()) return
        const now = await cardCount(phone).innerText({ timeout: 1000 })
        expect(count(now)).toBeGreaterThanOrEqual(count(before[i] ?? ''))
      }).toPass({ intervals: [20, 50, 100], timeout: 20_000 })
    }
  }
  throw new Error('The game did not finish')
}

export async function expectSameResults(pages: Page[]) {
  const results = await Promise.all(
    pages.map(async (page) => {
      await expect(page.getByRole('heading', { name: /победа/i })).toBeVisible()
      return page.getByRole('region', { name: 'Итоги' }).innerText()
    }),
  )
  expect(results[0]).toMatch(/Маршруты/)
  expect(new Set(results).size).toBe(1)
}
