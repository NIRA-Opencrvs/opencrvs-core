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

export const DOCUMENT_CACHE_TTL_MS = 5 * 60 * 1000
export const DOCUMENT_CACHE_TIMESTAMP_HEADER = 'x-opencrvs-cached-at'

export function isDocumentCacheEntryFresh(
  response: Response,
  now = Date.now()
) {
  const cachedAt = Number(response.headers.get(DOCUMENT_CACHE_TIMESTAMP_HEADER))
  const age = now - cachedAt

  return Number.isFinite(cachedAt) && age >= 0 && age < DOCUMENT_CACHE_TTL_MS
}
