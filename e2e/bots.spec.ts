import { expect, test } from '@playwright/test'
import { chooseContracts, expectSameResults, openTable, playTurn, sitDown, trackFailures, useTvBrowser } from './party.ts'

test('one player finishes a game against two bots in the browser of a TV', async ({ context }) => {
  // The bots take their time on purpose.
  test.setTimeout(180_000)
  await useTvBrowser(context)
  const { table, code } = await openTable(context)
  const phone = await sitDown(context, code, 'Аня')
  const failures = [table, phone].map(trackFailures)
  const bots = table.getByRole('group', { name: 'Добавить бота' })
  await bots.getByRole('button', { name: 'Лёгкий' }).click()
  await bots.getByRole('button', { name: 'Сильный' }).click()
  const players = table.getByRole('list', { name: 'Игроки' }).getByRole('listitem')
  await expect(players).toHaveText([/Аня/, /Бот Штурман лёгкий/, /Бот Боцман сильный/])
  await table.getByRole('button', { name: 'Начать партию' }).click()
  await chooseContracts([phone])

  const turn = phone.getByText('Ваш ход, действий: 2')
  for (let round = 1; round <= 6; round++) {
    await expect(turn).toBeVisible({ timeout: 30_000 })
    await playTurn(phone)
    if (round === 2) {
      await expect(phone.getByText(/^Ходит Бот/)).toBeVisible()
      await table.reload()
    }
  }
  await expect(table.getByRole('heading', { name: /победа/i })).toBeVisible({ timeout: 30_000 })
  await expectSameResults([table, phone])
  expect(failures.flat()).toEqual([])

  // Another company for the next game.
  await table.getByRole('button', { name: 'Сменить состав' }).click()
  await table.getByRole('button', { name: 'Убрать: Бот Штурман' }).click()
  await expect(players).toHaveCount(2)
  await table.getByRole('button', { name: 'Начать партию' }).click()
  await expect(table.getByRole('heading', { name: 'Раунд 1 из 6' })).toBeVisible()
  await expect(phone.getByRole('region', { name: 'Выбор контрактов' })).toBeVisible()
})

test('bots fill the table, need a person, and make room on request', async ({ context }) => {
  const { table, code } = await openTable(context)
  const medium = table.getByRole('group', { name: 'Добавить бота' }).getByRole('button', { name: 'Средний' })
  const start = table.getByRole('button', { name: 'Начать партию' })
  const players = table.getByRole('list', { name: 'Игроки' }).getByRole('listitem')
  for (let count = 1; count <= 5; count++) {
    await medium.click()
    await expect(players).toHaveCount(count)
  }
  await expect(medium).toBeDisabled()
  await expect(start).toBeDisabled()
  await expect(table.getByText('Нужен хотя бы один живой игрок.')).toBeVisible()

  const phone = await context.newPage()
  await phone.goto(`./?local#/hand?room=${code}`)
  await expect(phone.getByText('Один из них — бот')).toBeVisible()
  await table.getByRole('button', { name: 'Убрать: Бот Механик' }).click()
  await phone.getByLabel('Ваше имя').fill('Константин-Марий')
  await phone.getByRole('button', { name: 'Сесть' }).click()
  await expect(players).toHaveCount(5)

  for (const [width, height] of [[1366, 768], [1920, 1080]] as const) {
    await table.setViewportSize({ width, height })
    await expect(start).toBeEnabled()
    await expect(start).toBeInViewport({ ratio: 1 })
    await table.screenshot({ path: test.info().outputPath(`lobby-${width}.png`) })
  }
})
