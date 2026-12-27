import { describe, expect, it, vi } from 'vitest'
import { createBrowser } from './testing/browser.ts'
import type { Meta, Seats, Versioned } from './transport.ts'

describe('local store', () => {
  it('tells other tabs about changes below the watched path only', async () => {
    const browser = createBrowser()
    const [writer, reader] = [browser.store(), browser.store()]
    const listener = vi.fn()
    reader.watch('room/seats', listener)
    expect(listener).toHaveBeenCalledTimes(1)

    writer.update({ 'room/seats-old': 'x', 'other/seats': 'x' })
    writer.update({ 'room/seats/ann': '1' })
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(2))
    expect(reader.children('room/seats')).toEqual(new Map([['ann', '1']]))
  })

  it('shows a multi-path update as a whole', () => {
    const store = createBrowser().store()
    const seen: (string | null)[][] = []
    store.watch('a', () => seen.push([store.read('a'), store.read('b')]))
    store.update({ a: '1', b: '1' })
    expect(seen).toEqual([[null, null], ['1', '1']])
  })

  it('trusts the message, because storage may lag behind in another tab', async () => {
    const browser = createBrowser()
    const channelOnly = browser.store({ frozenStorage: true })
    browser.store().update({ a: 'new' })
    await vi.waitFor(() => expect(channelOnly.read('a')).toBe('new'))
  })

  it('catches up with storage after being frozen', () => {
    const browser = createBrowser()
    const store = browser.store()
    const listener = vi.fn()
    store.watch('a', listener)
    browser.storage.setItem('a', 'missed')
    store.refresh()
    expect(store.read('a')).toBe('missed')
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('stops after unsubscribing', () => {
    const store = createBrowser().store()
    const listener = vi.fn()
    store.watch('a', listener)()
    store.update({ a: '1' })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('local transport', () => {
  it('does not create a room twice', async () => {
    const { transport } = createBrowser().tab('table')
    expect(await transport.createRoom('111111', 's1')).toBe(true)
    expect(await transport.createRoom('111111', 's2')).toBe(false)
  })

  it('tracks who is present', async () => {
    const browser = createBrowser()
    const table = browser.tab('table')
    const phone = browser.tab('ann')
    await table.transport.createRoom('111111', 's1')
    const stopHost = table.transport.hostRoom('111111').stayOnline('s1')
    const room = phone.transport.playerRoom('111111')
    await room.takeSeat({ name: 'Аня', color: 0 })
    room.stayOnline()

    let meta: Meta | null = null
    let seats: Seats = {}
    room.watchMeta((value) => (meta = value))
    room.watchSeats((value) => (seats = value))
    await vi.waitFor(() => expect(meta).toMatchObject({ hostOnline: true }))

    phone.page.dispatchEvent(new Event('pagehide'))
    expect(seats.ann?.online).toBe(false)
    phone.page.dispatchEvent(new Event('pageshow'))
    expect(seats.ann?.online).toBe(true)

    stopHost()
    await vi.waitFor(() => expect(meta).toMatchObject({ hostOnline: false }))
  })

  it('refuses to publish for a displaced session', async () => {
    const { transport } = createBrowser().tab('table')
    await transport.createRoom('111111', 's1')
    const room = transport.hostRoom('111111')
    await room.claim('s2')
    const secret = { rev: 1, json: '{}' }
    expect(await room.publish('s1', { secret, private: {} })).toBe(false)
    expect(await room.readSecret()).toBeNull()
    expect(await room.publish('s2', { secret, private: {} })).toBe(true)
    expect(await room.readSecret()).toEqual(secret)
  })
})

it('a returning table repeats the last step that nobody heard', async () => {
  const browser = createBrowser()
  const { transport } = browser.tab('table')
  await transport.createRoom('123456', 's1')
  const phone = browser.tab('ann').transport.playerRoom('123456')
  let own: Versioned | null = null
  let table: Versioned | null = null
  phone.watchPrivate((node) => (own = node))
  phone.watchPublic((node) => (table = node))

  // The old page managed to save the step but was gone before its message left.
  const node = { rev: 7, json: '"step"' }
  browser.storage.setItem('aerolotsia/rooms/123456/private/ann', JSON.stringify(node))
  browser.storage.setItem('aerolotsia/rooms/123456/public', JSON.stringify(node))

  const stop = browser.tab('table').transport.hostRoom('123456').stayOnline('s1')
  await vi.waitFor(() => expect([own, table]).toEqual([node, node]))
  stop()
})
