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
