import { isLocal } from './mode.ts'

const key = (mode: 'table' | 'hand') => `aerolotsia/last-${mode}${isLocal ? '-local' : ''}`

/** An installed game always opens at its start page, so it has to remember where it was. */
export function rememberRoom(mode: 'table' | 'hand', code: string) {
  localStorage.setItem(key(mode), code)
}

export function recallRoom(mode: 'table' | 'hand'): string | null {
  const code = localStorage.getItem(key(mode))
  return code !== null && /^\d{6}$/.test(code) ? code : null
}
