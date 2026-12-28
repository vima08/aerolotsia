import { expect, test } from '@playwright/test'
import { chooseContracts, expectSameResults, findMover, openTable, playTurn, playWithReloads, sitDown, startParty, trackFailures } from './party.ts'

test('two players finish a game, with reloads on the way', async ({ context }) => {
  test.setTimeout(90_000)
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  const failures = [table, ...phones].map(trackFailures)
  await chooseContracts(phones)

  // 6 rounds, one turn each.
  for (let turn = 0; turn < 12; turn++) {
    const mover = await findMover(phones)
    if (turn === 3) {
      await table.reload()
      await expect(table.getByRole('heading', { name: /Раунд 2 из 6/ })).toBeVisible()
    }
    if (turn === 6) {
      const cards = await mover.getByRole('heading', { name: /^Груз/ }).innerText()
      await mover.reload()
      await expect(mover.getByRole('heading', { name: /^Груз/ })).toHaveText(cards)
    }
    await playTurn(mover)
  }

  await expectSameResults([table, ...phones])
  expect(failures.flat()).toEqual([])

  await table.getByRole('button', { name: 'Новая партия' }).click()
  for (const phone of phones) await expect(phone.getByRole('region', { name: 'Выбор контрактов' })).toBeVisible()
})

test.describe('with animations', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })

  test('any device may reload right after any press', async ({ context }) => {
    test.setTimeout(120_000)
    const { table, phones } = await startParty(context, ['Аня', 'Боря'])
    await chooseContracts(phones)
    const { reloads } = await playWithReloads(table, phones, 11)
    expect(reloads).toBeGreaterThan(15)
    await expectSameResults([table, ...phones])
  })
})

test('three players start together, and a fourth has no seat', async ({ context }) => {
  const { table, code, phones } = await startParty(context, ['Аня', 'Боря', 'Вера'])
  await expect(table.getByRole('list', { name: 'Игроки' }).getByRole('listitem')).toHaveCount(3)
  await chooseContracts(phones)
  await playTurn(await findMover(phones))
  await findMover(phones)

  const late = await context.newPage()
  await late.goto(`./?local#/hand?room=${code}`)
  await expect(late.getByRole('heading', { name: 'Партия уже идёт' })).toBeVisible()
})

test('the results of three players with long names stay inside their panels', async ({ context }) => {
  test.slow()
  const { table, phones } = await startParty(context, ['Константин-Марий', 'Ann', 'WWWWWWWWWWWWWWWW'])
  await chooseContracts(phones)
  for (let turn = 0; turn < 18; turn++) await playTurn(await findMover(phones))
  await expect(table.getByRole('heading', { name: /победа/i })).toBeVisible()

  for (const [width, height] of [[1920, 1080], [1837, 956], [1280, 720], [1024, 768]] as const) {
    await table.setViewportSize({ width, height })
    const spills = await table.locator('.results article').evaluateAll((panels) =>
      panels.flatMap((panel) => {
        const edge = panel.getBoundingClientRect().right
        return [...panel.querySelectorAll('h2 > *, dd')].filter((part) => part.getBoundingClientRect().right > edge - 8).map((part) => part.textContent)
      }),
    )
    expect(spills, `${width} px`).toEqual([])
  }
})

test('a player who has lost the tab gets the seat back', async ({ context }) => {
  const { table, code, phones } = await startParty(context, ['Аня', 'Боря'])
  await chooseContracts(phones)
  const mover = await findMover(phones)
  const name = mover === phones[0] ? 'Аня' : 'Боря'
  const cards = await mover.getByRole('region', { name: 'Груз' }).innerText()
  await mover.goto('about:blank')

  const fresh = await context.newPage()
  await fresh.goto(`./?local#/hand?room=${code}`)
  await fresh.getByRole('button', { name: new RegExp(`${name}.*не на связи`) }).click()
  await expect(fresh.getByRole('heading', { name: 'Подтвердите на столе' })).toBeVisible()
  const dialog = table.getByRole('alertdialog', { name: 'Возврат места' })
  await expect(dialog).toContainText(name)
  await dialog.getByRole('button', { name: 'Вернуть место' }).click()

  await expect(fresh.getByRole('region', { name: 'Груз' })).toHaveText(cards, { useInnerText: true })
  await expect(dialog).toBeHidden()
  await playTurn(fresh)
})

test('one player cannot start, and the table can free a seat', async ({ context }) => {
  const { table, code } = await openTable(context)
  const phone = await sitDown(context, code, 'Аня')
  await expect(table.getByRole('button', { name: 'Начать партию' })).toBeDisabled()
  await table.getByRole('button', { name: 'Убрать: Аня' }).click()
  await expect(phone.getByLabel('Ваше имя')).toBeVisible()
})

test('phones wait while the table is away', async ({ context }) => {
  const { table, phones } = await startParty(context, ['Аня', 'Боря'])
  await chooseContracts(phones)
  const mover = await findMover(phones)

  await table.goto('about:blank')
  await expect(mover.getByRole('status')).toHaveText('Ждём стол')
  await expect(mover.getByRole('button', { name: '3 карты вслепую' })).toBeDisabled()

  await table.goBack()
  await playTurn(mover)
})

test('only one tab runs the table', async ({ context }) => {
  const { table, code, phones } = await startParty(context, ['Аня', 'Боря'])
  await chooseContracts(phones)
  const second = await context.newPage()
  await second.goto(`./?local#/table?room=${code}`)
  await second.getByRole('button', { name: 'Перехватить управление' }).click()
  await expect(second.getByRole('heading', { name: /Раунд 1 из 6/ })).toBeVisible()
  await expect(table.getByRole('heading', { name: 'Этот стол открыт в другой вкладке' })).toBeVisible()
  await playTurn(await findMover(phones))
})

test('a wrong code is explained', async ({ page }) => {
  await page.goto('./?local#/hand?room=000000')
  await expect(page.getByText('Партия 000000 не найдена.')).toBeVisible()
  await page.goto('./?local#/table?room=000000')
  await expect(page.getByRole('heading', { name: 'Партия 000000 не найдена' })).toBeVisible()
})
