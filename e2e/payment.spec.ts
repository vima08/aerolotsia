import { expect, test, type Page } from '@playwright/test'
import { chooseContracts, findMover, startParty } from './party.ts'

const HAND = ['cloth', 'cloth', 'copper', 'tea', 'tea', 'tea', 'amber', 'salt', 'gas', 'gas']

/** Gives everyone the same cards. The phones see them after the next step of the game. */
async function dealTo(table: Page, hand: string[]) {
  await table.evaluate((cards) => {
    const key = Object.keys(localStorage).find((name) => name.endsWith('/secret'))
    if (!key) throw new Error('No stored game')
    const node = JSON.parse(localStorage.getItem(key) ?? '') as { json: string }
    const record = JSON.parse(node.json) as { state: { players: Record<string, { hand: string[] }> } }
    for (const player of Object.values(record.state.players)) player.hand = cards
    localStorage.setItem(key, JSON.stringify({ ...node, json: JSON.stringify(record) }))
  }, hand)
  await table.reload()
}

/** Pairs of texts and buttons that overlap, and those that stick out of the panel. */
function findCollisions(panel: Element) {
  const box = panel.getBoundingClientRect()
  const parts = [...panel.querySelectorAll('h2, p, .picker span, .picker small, .picker output, button, .picker svg')].map((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const own = element.getBoundingClientRect()
    const text = element.matches('button, svg') ? own : range.getBoundingClientRect()
    return { name: element.textContent || element.tagName, left: text.left, right: text.right, top: text.top, bottom: text.bottom }
  })
  const outside = parts.filter(({ left, right }) => left < box.left || right > box.right).map(({ name }) => name)
  const overlaps = parts.flatMap((a, i) =>
    parts
      .slice(i + 1)
      .filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
      .map((b) => `${a.name} × ${b.name}`),
  )
  return [...outside, ...overlaps]
}

test('the payment panel explains repeated cards and fits any phone', async ({ context }) => {
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  await dealTo(table, HAND)
  await chooseContracts(phones)
  const mover = await findMover(phones)

  await mover.locator('.routes button:enabled', { has: mover.getByRole('img', { name: 'Пёстрый' }) }).first().click()
  const panel = mover.getByRole('region', { name: 'Оплата маршрута' })
  const tea = panel.getByRole('listitem').filter({ hasText: 'Чай' })
  await expect(tea).toContainText('В руке 3, но подходит только одна')
  await expect(panel.getByRole('listitem').filter({ hasText: 'Медь' })).not.toContainText('В руке')
  await expect(panel).toContainText('сначала уберите её кнопкой')

  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [430, 932]] as const) {
    await mover.setViewportSize({ width, height })
    expect(await panel.evaluate(findCollisions), `${width} px`).toEqual([])
    await panel.screenshot({ path: test.info().outputPath(`mixed-${width}.png`) })
    await mover.screenshot({ path: test.info().outputPath(`screen-${width}.png`) })
  }

  // The card can be swapped as the hint says, and nothing moves meanwhile.
  const add = panel.getByRole('button', { name: 'Добавить: Янтарь' })
  const place = await add.boundingBox()
  await tea.getByRole('button', { name: /^Убрать/ }).click()
  expect(await add.boundingBox()).toEqual(place)
  await expect(panel.getByRole('button', { name: /^Выбрано/ })).toBeDisabled()

  await panel.getByRole('button', { name: 'Отмена' }).click()
  await mover.locator('.routes button:enabled', { has: mover.getByRole('img', { name: 'Чай' }) }).first().click()
  await expect(panel).not.toContainText('но подходит')
})
