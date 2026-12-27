import { expect, it } from 'vitest'
import { mainScriptOf } from './pwa.ts'

it('finds the main script of a published page', () => {
  const html = '<script type="module" crossorigin src="/aerolotsia/assets/index-abc.js"></script>'
  expect(mainScriptOf(html)).toBe('/aerolotsia/assets/index-abc.js')
  expect(mainScriptOf('<h1>Unicorn!</h1>')).toBeNull()
})
