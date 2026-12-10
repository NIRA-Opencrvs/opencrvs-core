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
import type { AppRouter } from '@gateway/v2-events/events/router'
import { QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import {
  createTRPCClient,
  httpLink,
  httpBatchLink,
  loggerLink,
  TRPCClientError
} from '@trpc/client'
import {
  createTRPCContext,
  createTRPCOptionsProxy
} from '@trpc/tanstack-react-query'
import React from 'react'
import superjson from 'superjson'
import { getUUID } from '@opencrvs/commons/client'
import { getToken } from '@client/utils/authUtils'
import { createIDBPersister } from '@client/v2-events/queryPersister'
import { sessionExpiryLink } from '@client/v2-events/sessionExpiryLink'
import {
  getHttpStatus,
  isSessionExpired,
  SESSION_EXPIRED_EVENT,
  SESSION_RESTORED_EVENT
} from '@client/v2-events/retryPolicy'

const { TRPCProvider: TRPCProviderRaw, useTRPC } =
  createTRPCContext<AppRouter>()

export { AppRouter, useTRPC }

function getTrpcClient() {
  // In storybook tests, we use httpLink as msw-trpc does not support httpBatchLink
  if (import.meta.env.STORYBOOK === 'true') {
    return createTRPCClient<AppRouter>({
      links: [
        loggerLink({
          enabled: (op) => op.direction === 'down' && op.result instanceof Error
        }),
        httpLink({
          url: '/api/events',
          transformer: superjson,
          headers() {
            return {
              authorization: `Bearer ${getToken()}`
            }
          }
        })
      ]
    })
  }
  return createTRPCClient<AppRouter>({
    links: [
      loggerLink({
        enabled: (op) => op.direction === 'down' && op.result instanceof Error
      }),
      sessionExpiryLink,
      httpBatchLink({
        url: '/api/events',
        transformer: superjson,
        methodOverride: 'POST',
        maxItems: 10,
        headers() {
          return {
            authorization: `Bearer ${getToken()}`
          }
        }
      })
    ]
  })
}

function getQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: Infinity,
        retry: (failureCount, error) =>
          getHttpStatus(error) !== 401 && failureCount < 1,
        refetchOnWindowFocus: () => !isSessionExpired(),
        refetchOnReconnect: () => !isSessionExpired()
      },
      mutations: {
        gcTime: Infinity,
        retry: 1
      }
    }
  })
}

export const trpcClient = getTrpcClient()

export const queryClient = getQueryClient()

function refreshPollingTimers() {
  for (const query of queryClient.getQueryCache().getAll()) {
    for (const observer of query.observers) {
      observer.setOptions(observer.options)
    }
  }
}

window.addEventListener(SESSION_EXPIRED_EVENT, refreshPollingTimers)
window.addEventListener(SESSION_RESTORED_EVENT, refreshPollingTimers)

export const trpcOptionsProxy = createTRPCOptionsProxy({
  queryClient,
  client: trpcClient
})

export function TRPCProvider({
  children,
  /*
   * Should never be "false" outside test environments where we might want to get access
   * to the query client before the client is restored from the persisted storage.
   */
  waitForClientRestored = true,
  // In cases where multiple Storybooks are running against the same origin, when run in parallel, they may interfere with each other
  // When tests are fast. Generate UUID to isolate storage for each Storybook instance. App uses userId for this purpose.
  storeIdentifier = `DEFAULT_IDENTIFIER_FOR_TESTS_ONLY__THIS_SHOULD_NEVER_SHOW_OUTSIDE_STORYBOOK_${getUUID()}`
}: {
  children: React.ReactNode
  storeIdentifier?: string
  waitForClientRestored?: boolean
}) {
  const [queriesRestored, setQueriesRestored] = React.useState(false)
  // The persister keeps track of unsaved changes, so the same instance must be used for every render.
  const [persister] = React.useState(() => createIDBPersister(storeIdentifier))

  // Save the remaining changes before the page is hidden, closed or reloaded.
  React.useEffect(() => {
    const flush = () => void persister.flush()
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        flush()
      }
    }

    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flushWhenHidden)

    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flushWhenHidden)
      flush()
    }
  }, [persister])

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        buster: 'persisted-indexed-db',
        maxAge: Infinity,
        dehydrateOptions: {
          shouldDehydrateMutation: (mutation) => {
            if (mutation.state.status === 'error') {
              const error = mutation.state.error
              if (error instanceof TRPCClientError && error.data?.httpStatus) {
                // 401 = session expired: the request itself was fine, so keep it and
                // send it again after the user logs back in (restored on next app load).
                // Previously it was never dropped because it never stopped retrying.
                if (error.data.httpStatus === 401) {
                  return true
                }
                return !error.data.httpStatus.toString().startsWith('4')
              }

              return true
            }

            return mutation.state.status !== 'success'
          }
        }
      }}
      onSuccess={async () => {
        setQueriesRestored(true)
        await queryClient.resumePausedMutations()

        const mutations = queryClient.getMutationCache().getAll()

        for (const mutation of mutations) {
          await mutation.continue()
        }
      }}
    >
      <TRPCProviderRaw queryClient={queryClient} trpcClient={trpcClient}>
        {!waitForClientRestored || queriesRestored ? children : null}
      </TRPCProviderRaw>
    </PersistQueryClientProvider>
  )
}
