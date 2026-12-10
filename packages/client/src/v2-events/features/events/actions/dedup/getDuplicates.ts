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

import { useQuery } from '@tanstack/react-query'
import { EventDocument, getAcceptedActions } from '@opencrvs/commons/client'
import { trpcClient } from '@client/v2-events/trpc'
import { getFilepathsFromActionDocument } from '@client/v2-events/features/files/cache'
import { precacheFile } from '@client/v2-events/features/files/useFileUpload'

/**
 * Fetches the records flagged as potential duplicates of the event, without their files.
 *
 * Fetched each time the review is opened, so that records are compared against their latest version.
 * They are kept out of the `event.get` cache, which is for records the user has downloaded.
 */
export function usePotentialDuplicates(eventId: string) {
  return useQuery({
    queryKey: ['duplicate-review-records', eventId],
    queryFn: async () => trpcClient.event.getDuplicates.query({ eventId }),
    gcTime: 0,
    // Reading a record is audit logged, so it should not be refetched automatically.
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false
  })
}

/**
 * Downloads the files of one duplicate. Files already in the browser cache are not downloaded again.
 * A file that fails to download does not prevent comparing the rest of the record.
 */
export function useDuplicateFiles(duplicate: EventDocument) {
  return useQuery({
    queryKey: ['duplicate-review-files', duplicate.id, duplicate.updatedAt],
    queryFn: async () => {
      const paths = getFilepathsFromActionDocument(
        getAcceptedActions(duplicate)
      )
      await Promise.allSettled(paths.map(precacheFile))
      return true
    },
    gcTime: 0,
    staleTime: Infinity,
    // Cached files are available offline, so do not wait for the connection.
    networkMode: 'always'
  })
}
