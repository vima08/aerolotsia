import { expect, test, type Page } from '@playwright/test'
import { chooseContracts, findMover, startParty } from './party.ts'

/** Changes the stored game as if it had been saved that way, and opens the table again. */
async function rewrite(table: Page, change: { round?: number; schemaVersion?: number }) {
  await table.evaluate(({ round, schemaVersion }) => {
    const read = (ending: string) => {
      const key = Object.keys(localStorage).find((name) => name.endsWith(ending)) ?? ''
      return { key, value: JSON.parse(localStorage.getItem(key) ?? '') as Record<string, unknown> }
    }
    const secret = read('/secret')
    const record = JSON.parse(String(secret.value.json)) as { state: { round: number; startIndex: number } }
    if (round !== undefined) {
      record.state.round = round
      // Two players, and a new season moves the first turn: this keeps the turn where it was.
      record.state.startIndex = 1 - record.state.startIndex
    }
    localStorage.setItem(secret.key, JSON.stringify({ ...secret.value, json: JSON.stringify(record) }))
    const meta = read('/meta')
    localStorage.setItem(meta.key, JSON.stringify({ ...meta.value, ...(schemaVersion !== undefined && { schemaVersion }) }))
  }, change)
  await table.reload()
}

const storedVersion = (table: Page) =>
  table.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith('/meta')) ?? ''
    return (JSON.parse(localStorage.getItem(key) ?? '') as { schemaVersion: number }).schemaVersion
  })

/** Value and penalty of every offered contract. */
async function stakes(choice: ReturnType<Page['getByRole']>) {
  const texts = await choice.locator('.stakes').allInnerTexts()
  return texts.map((text) => (text.match(/\d+/g) ?? []).map(Number))
}

test('the choice of contracts tells the penalty and the time left', async ({ context }) => {
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  const first = phones[0]?.getByRole('region', { name: 'Выбор контрактов' })
  if (!first) throw new Error('No phone')
  await expect(first).toContainText('До конца партии у вас 6 ходов.')
  const starting = await stakes(first)
  expect(starting).toHaveLength(3)
  for (const [value = 0, penalty] of starting) expect(penalty).toBe(Math.ceil(value / 2))

  await chooseContracts(phones)
  const mover = await findMover(phones)
  await mover.getByRole('button', { name: 'Взять контракты' }).click()
  const choice = mover.getByRole('region', { name: 'Выбор контрактов' })
  await expect(choice).toContainText('До конца партии у вас 6 ходов, считая этот.')
  const drawn = await stakes(choice)
  expect(drawn).toHaveLength(2)
  for (const [value = 0, penalty] of drawn) expect(penalty).toBe(Math.ceil(value / 4))

  for (const width of [320, 390]) {
    await mover.setViewportSize({ width, height: 700 })
    expect(await mover.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBeLessThanOrEqual(0)
    const sticksOut = await choice.evaluate((panel) => {
      const right = panel.getBoundingClientRect().right
      return [...panel.querySelectorAll('*')].filter((part) => part.getBoundingClientRect().right > right).length
    })
    expect(sticksOut, `${width} px`).toBe(0)
    await mover.screenshot({ path: test.info().outputPath(`contracts-${width}.png`) })
  }
  await choice.getByRole('button', { name: /^Оставить/ }).click()
  await expect(mover.getByText('Ваш ход, действий: 1')).toBeVisible()

  // An old table left this room; the new one continues the game and tells old phones to update.
  await rewrite(table, { round: 6, schemaVersion: 2 })
  await expect.poll(() => storedVersion(table)).toBe(3)
  // The phones get the changed game with the next step.
  await (await findMover(phones)).getByRole('button', { name: '3 карты вслепую' }).click()
  await expect(mover.getByText('Ваш ход, действий: 0')).toBeVisible()
  await mover.getByRole('button', { name: 'Закончить ход' }).click()
  const last = await findMover(phones)
  await expect(last.getByText('Раунд 6/6')).toBeVisible()
  const button = last.getByRole('button', { name: /Взять контракты/ })
  await expect(button).toBeDisabled()
  await expect(button).toContainText('В последнем раунде контракты не берут')
})
