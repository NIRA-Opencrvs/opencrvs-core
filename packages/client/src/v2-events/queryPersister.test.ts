/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * OpenCRVS is also distributed under the terms of the Civil Registration
 * & Healthcare Disclaimer located at http://opencrvs.org/license.
 *
 * Copyright (C) The OpenCRVS Authors located at https://github.com/opencrvs/opencrvs-core/blob/master/AUTHORS.
 */
import { QueryClient } from '@tanstack/react-query'
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe
} from '@tanstack/react-query-persist-client'
import { vi } from 'vitest'
import { storage } from '@client/storage'
import { createIDBPersister, QUERY_SAVE_DELAY_MS } from './queryPersister'

const MAIN_KEY = 'react-query-test'
const LARGE_KEY = 'react-query-large-query-storage-test'
const LARGE_META = { meta: { useLargeQueryStorage: true } }

describe('createIDBPersister', () => {
  const stored = new Map<string, unknown>()
  const setItem = vi.fn(async (key: string, value: unknown) => {
    stored.set(key, value)
    return Promise.resolve()
  })
  let cleanups: Array<() => void> = []

  const savesTo = (key: string) =>
    setItem.mock.calls.filter(([savedKey]) => savedKey === key).length

  /** Simulates a page load */
  async function load() {
    const queryClient = new QueryClient()
    queryClient.setQueryDefaults(['large'], LARGE_META)
    const persister = createIDBPersister('test')
    const options = {
      queryClient,
      persister,
      dehydrateOptions: {
        shouldDehydrateMutation: (mutation: { state: { status: string } }) =>
          mutation.state.status !== 'success'
      }
    }
    await persistQueryClientRestore(options)
    cleanups.push(persistQueryClientSubscribe(options))
    return { queryClient, persister }
  }

  async function advance(ms: number) {
    vi.advanceTimersByTime(ms)
    for (let i = 0; i < 10; i++) {
      await Promise.resolve()
    }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    stored.clear()
    setItem.mockClear()
    vi.spyOn(storage, 'setItem').mockImplementation(async (key, value) =>
      setItem(key, value)
    )
    vi.spyOn(storage, 'getItem').mockImplementation((async (key: string) =>
      Promise.resolve(stored.get(key) ?? null)) as typeof storage.getItem)
    vi.spyOn(storage, 'removeItem').mockImplementation(async (key: string) => {
      stored.delete(key)
      return Promise.resolve()
    })
  })

  afterEach(() => {
    cleanups.forEach((cleanup) => cleanup())
    cleanups = []
    vi.mocked(storage.setItem).mockRestore()
    vi.mocked(storage.getItem).mockRestore()
    vi.mocked(storage.removeItem).mockRestore()
    vi.useRealTimers()
  })

  it('combines a burst of query changes to one save with the latest data', async () => {
    const { queryClient } = await load()
    for (let i = 0; i <= 100; i++) {
      queryClient.setQueryData(['a'], i)
    }
    await advance(QUERY_SAVE_DELAY_MS - 1)
    expect(savesTo(MAIN_KEY)).toBe(0)
    await advance(1)
    expect(savesTo(MAIN_KEY)).toBe(1)

    const reloaded = await load()
    expect(reloaded.queryClient.getQueryData(['a'])).toBe(100)
  })

  it('keeps saving when changes never stop', async () => {
    const { queryClient } = await load()
    for (let i = 0; i < 30; i++) {
      queryClient.setQueryData(['a'], i)
      await advance(100)
    }
    expect(savesTo(MAIN_KEY)).toBeGreaterThanOrEqual(2)
  })

  it('saves unsynced mutations without the delay, even if a query save is waiting', async () => {
    const { queryClient } = await load()
    queryClient.setQueryData(['a'], 1)
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationKey: ['declare'],
      mutationFn: async () => new Promise(() => undefined)
    })
    void mutation.execute({ eventId: 'tmp-1' })
    await advance(0)
    await advance(0)

    const { queryClient: reloaded } = await load()
    expect(reloaded.getMutationCache().getAll()[0].state.variables).toEqual({
      eventId: 'tmp-1'
    })
    expect(reloaded.getQueryData(['a'])).toBe(1)
  })

  it('saves large queries only when their data changes', async () => {
    const { queryClient } = await load()
    queryClient.setQueryData(['large'], ['location'])
    await advance(QUERY_SAVE_DELAY_MS)
    expect(savesTo(LARGE_KEY)).toBe(1)

    queryClient.setQueryData(['a'], 1)
    await advance(QUERY_SAVE_DELAY_MS)
    expect(savesTo(MAIN_KEY)).toBe(2)
    expect(savesTo(LARGE_KEY)).toBe(1)

    // Not rewritten after a reload either
    const { queryClient: reloaded } = await load()
    expect(reloaded.getQueryData(['large'])).toEqual(['location'])
    reloaded.setQueryData(['a'], 2)
    await advance(QUERY_SAVE_DELAY_MS)
    expect(savesTo(LARGE_KEY)).toBe(1)

    reloaded.setQueryData(['large'], ['location', 'new location'])
    await advance(QUERY_SAVE_DELAY_MS)
    expect(savesTo(LARGE_KEY)).toBe(2)
  })

  it('flush saves waiting changes immediately and only once', async () => {
    const { queryClient, persister } = await load()
    queryClient.setQueryData(['a'], 1)
    await persister.flush()
    expect(savesTo(MAIN_KEY)).toBe(1)
    await persister.flush()
    await advance(QUERY_SAVE_DELAY_MS)
    expect(savesTo(MAIN_KEY)).toBe(1)
  })

  it('does not write removed data back', async () => {
    const { queryClient, persister } = await load()
    queryClient.setQueryData(['a'], 1)
    await persister.removeClient()
    await advance(QUERY_SAVE_DELAY_MS)
    expect(stored.size).toBe(0)
  })
})
