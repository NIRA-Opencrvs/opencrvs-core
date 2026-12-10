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
import type {
  PersistedClient,
  Persister
} from '@tanstack/react-query-persist-client'
import { partition } from 'lodash'
import { storage } from '@client/storage'

/** Query changes can be fetched again, so saving them can wait for more changes. */
export const QUERY_SAVE_DELAY_MS = 1000

type PersistedMutations = PersistedClient['clientState']['mutations']

function haveMutationsChanged(
  previous: PersistedMutations,
  current: PersistedMutations
) {
  return (
    previous.length !== current.length ||
    // Mutation state is replaced on every change, so comparing references is enough.
    current.some(({ state }, index) => state !== previous[index].state)
  )
}

/**
 * Persists the query client in IndexedDB.
 *
 * react-query asks for a save on every single cache change. Writing to IndexedDB copies the whole cache
 * synchronously and freezes the client, so changes are combined and only the latest state is written:
 * - Changes in mutations (unsynced user actions) are written as soon as the running task finishes.
 * - Changes in queries only are written at most once per QUERY_SAVE_DELAY_MS.
 */
export function createIDBPersister(storageIdentifier: string) {
  const fullStorageIdentifier = `react-query-${storageIdentifier}`
  const largeQueryStorageIdentifier = `react-query-large-query-storage-${storageIdentifier}`

  let pendingClient: PersistedClient | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let isUrgentSaveScheduled = false
  let lastSeenMutations: PersistedMutations = []
  /** Large queries that are already in the storage: query hash -> dataUpdatedAt */
  let storedLargeQueries = new Map<string, number>()

  function cancelScheduledSave() {
    clearTimeout(timer)
    timer = undefined
    isUrgentSaveScheduled = false
  }

  async function save(client: PersistedClient) {
    /* 1. Since queries are persisted frequently, we separate out the ones that are flagged as large.
     * Serializing data is a synchronous process and freezes the client, so we want to minimise how often it happens.
     * For large payloads, ensure staleTime is set for queries to avoid frequent updates.
     */
    const [largeQueries, normalQueries] = partition(
      client.clientState.queries,
      (query) => query.meta?.useLargeQueryStorage === true
    )

    // 2. Persist the main client without large queries
    await storage.setItem(fullStorageIdentifier, {
      ...client,
      clientState: { ...client.clientState, queries: normalQueries }
    })

    // 3. Persist large queries only if they have changed since the last persist to avoid unnecessary serialization.
    const changed = largeQueries.some(
      ({ queryHash, state }) =>
        state.status === 'success' &&
        state.fetchStatus !== 'fetching' &&
        storedLargeQueries.get(queryHash) !== state.dataUpdatedAt
    )

    if (changed) {
      await storage.setItem(largeQueryStorageIdentifier, largeQueries)
      storedLargeQueries = new Map(
        largeQueries.map(({ queryHash, state }) => [
          queryHash,
          state.dataUpdatedAt
        ])
      )
    }
  }

  /** Writes the changes still waiting to be saved, if there are any. */
  async function flush() {
    cancelScheduledSave()

    if (!pendingClient) {
      return
    }

    const client = pendingClient
    pendingClient = undefined
    await save(client)
  }

  function scheduleSave(delay: number) {
    clearTimeout(timer)
    timer = setTimeout(() => void flush(), delay)
  }

  return {
    flush,
    /** Called by react-query whenever a query or a mutation changes */
    persistClient: (client) => {
      const { mutations } = client.clientState
      const isUrgent = haveMutationsChanged(lastSeenMutations, mutations)

      pendingClient = client
      lastSeenMutations = mutations

      if (isUrgent && !isUrgentSaveScheduled) {
        isUrgentSaveScheduled = true
        scheduleSave(0)
      } else if (timer === undefined) {
        scheduleSave(QUERY_SAVE_DELAY_MS)
      }
    },
    /** Restore client from storage on page change / refresh. Expected to happen more rarely. */
    restoreClient: async () => {
      const client = await storage.getItem<PersistedClient>(
        fullStorageIdentifier
      )

      if (!client) {
        return undefined
      }

      const largeQueries = await storage.getItem<
        PersistedClient['clientState']['queries']
      >(largeQueryStorageIdentifier)

      // 4. Re-attach large queries to the client to provide consistent state.
      if (largeQueries) {
        storedLargeQueries = new Map(
          largeQueries.map(({ queryHash, state }) => [
            queryHash,
            state.dataUpdatedAt
          ])
        )

        return {
          ...client,
          clientState: {
            ...client.clientState,
            queries: [...client.clientState.queries, ...largeQueries]
          }
        }
      }

      return client
    },
    removeClient: async () => {
      cancelScheduledSave()
      pendingClient = undefined
      storedLargeQueries = new Map()
      await storage.removeItem(fullStorageIdentifier)
      await storage.removeItem(largeQueryStorageIdentifier)
    }
  } satisfies Persister & { flush: () => Promise<void> }
}
