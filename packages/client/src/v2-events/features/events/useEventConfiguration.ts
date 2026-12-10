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
import { useSuspenseQuery } from '@tanstack/react-query'
import { EventConfig } from '@opencrvs/commons/client'
import { useTRPC } from '@client/v2-events/trpc'

const APP_LOADED_AT = Date.now()
const ONE_DAY = 1000 * 60 * 60 * 24

/**
 * Event configurations only change when country config is redeployed, so they are not refetched on every mount.
 *
 * The query cache is persisted in IndexedDB. Data restored from a previous page load is treated as stale,
 * so it is shown immediately but refreshed once in the background. This way a reload always picks up a new deployment.
 */
function getEventConfigStaleTime(query: { state: { dataUpdatedAt: number } }) {
  return query.state.dataUpdatedAt < APP_LOADED_AT ? 0 : ONE_DAY
}

/**
 * Fetches configured events. Cached for a day, or until the page is reloaded.
 * @returns a list of event configurations
 */
export function useEventConfigurations() {
  const trpc = useTRPC()
  const config = useSuspenseQuery({
    ...trpc.event.config.get.queryOptions(),
    queryKey: trpc.event.config.get.queryKey(),
    staleTime: getEventConfigStaleTime
  }).data

  return config
}

/**
 * Fetches configured events and finds a matching event
 * @param eventIdentifier e.g. 'birth', 'death', 'marriage' or any configured event
 * @returns event configuration
 */
export function useEventConfiguration(eventIdentifier: string): {
  eventConfiguration: EventConfig
} {
  const config = useEventConfigurations()
  const eventConfiguration = config.find(
    (event) => event.id === eventIdentifier
  )
  if (!eventConfiguration) {
    throw new Error('Event configuration not found')
  }

  return { eventConfiguration }
}
