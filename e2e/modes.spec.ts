import { expect, test, type Page } from '@playwright/test'

function trackFailures(page: Page) {
  const failures: string[] = []
  page.on('pageerror', (error) => failures.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`)
  })
  return failures
}

function trackRequests(page: Page) {
  const urls: string[] = []
  page.on('request', (request) => urls.push(request.url()))
  return urls
}

test('table opens by direct link and survives a reload', async ({ page }) => {
  const failures = trackFailures(page)
  await page.goto('./?local#/table')
  await expect(page.getByRole('heading', { name: 'Стол' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Стол' })).toBeVisible()
  expect(failures).toEqual([])
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('hand opens by direct link without table code or art', async ({ page }) => {
    const failures = trackFailures(page)
    const urls = trackRequests(page)
    await page.goto('./?local#/hand')
    await expect(page.getByRole('heading', { name: 'Рука' })).toBeVisible()
    await page.waitForLoadState('networkidle')

    expect(urls.some((url) => url.includes('HandScreen'))).toBe(true)
    expect(urls.filter((url) => /TableScreen|\/art\/table\//.test(url))).toEqual([])
    expect(failures).toEqual([])
  })

  test('home links have comfortable tap targets and switch modes', async ({ page }) => {
    await page.goto('./?local')
    const hand = page.getByRole('link', { name: 'Рука' })
    expect((await hand.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await hand.click()
    await expect(page.getByRole('heading', { name: 'Рука' })).toBeVisible()
  })
})
