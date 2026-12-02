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

import {
  FullDocumentPath,
  FullDocumentUrl,
  MINIO_REGEX,
  joinValues
} from '@opencrvs/commons/client'
import {
  DOCUMENT_CACHE_TIMESTAMP_HEADER,
  DOCUMENT_CACHE_TTL_MS,
  isDocumentCacheEntryFresh
} from './documentCache'

/* Must match the one defined src-sw.ts */
export const CACHE_NAME = 'workbox-runtime'
const DOCUMENT_CACHE_CLEANUP_INTERVAL_MS = 60 * 1000
let lastDocumentCacheCleanupAt = 0

export async function hasFreshCachedDocument(url: string) {
  const cacheKeys = await caches.keys()
  const cacheKey = cacheKeys.find((key) => key.startsWith(CACHE_NAME))

  if (!cacheKey) {
    return false
  }

  const cache = await caches.open(cacheKey)
  const now = Date.now()

  if (now - lastDocumentCacheCleanupAt >= DOCUMENT_CACHE_CLEANUP_INTERVAL_MS) {
    lastDocumentCacheCleanupAt = now
    const requests = await cache.keys()

    await Promise.all(
      requests
        .filter((request) => MINIO_REGEX.test(request.url))
        .map(async (request) => {
          const cachedResponse = await cache.match(request)
          if (
            cachedResponse &&
            !isDocumentCacheEntryFresh(cachedResponse, now)
          ) {
            await cache.delete(request)
          }
        })
    )
  }

  const response = await cache.match(url)

  if (!response) {
    return false
  }

  if (!isDocumentCacheEntryFresh(response, now)) {
    await cache.delete(url)
    return false
  }

  return true
}

export function getFullDocumentPath(filename: string): FullDocumentPath {
  if (filename.startsWith('/' + window.config.MINIO_BUCKET)) {
    // already a full path
    return filename as FullDocumentPath
  }

  return ('/' +
    joinValues([window.config.MINIO_BUCKET, filename], '/')) as FullDocumentPath
}
/**
 * Files are stored in MinIO. Files should be accessed via unsigned URLs, utilizing browser cache and aggressively precaching them.
 * @returns unsigned URL to the file in MinIO. Assumes file has been cached.
 */
export function getUnsignedFileUrl(path: FullDocumentPath): FullDocumentUrl {
  return new URL(
    path,
    window.config.MINIO_BASE_URL
  ).toString() as FullDocumentUrl
}

/**
 * Sets file to **BROWSER** cache with given filename
 * @see CACHE_NAME
 */
export async function cacheFile({ url, file }: { url: string; file: File }) {
  const temporaryBlob = new Blob([file], { type: file.type })
  const cacheKeys = await caches.keys()

  const cacheKey = cacheKeys.find((key) => key.startsWith(CACHE_NAME))
  const cache = await caches.open(cacheKey ?? CACHE_NAME)
  const isDocument = MINIO_REGEX.test(url)
  const cachedAt = Date.now()
  const headers = new Headers({ 'Content-Type': file.type })

  if (isDocument) {
    headers.set(DOCUMENT_CACHE_TIMESTAMP_HEADER, cachedAt.toString())
  }

  await cache.put(
    url,
    new Response(temporaryBlob, {
      headers
    })
  )

  if (isDocument) {
    window.setTimeout(() => {
      void (async () => {
        const cachedResponse = await cache.match(url)

        if (
          cachedResponse?.headers.get(DOCUMENT_CACHE_TIMESTAMP_HEADER) ===
          cachedAt.toString()
        ) {
          await cache.delete(url)
        }
      })().catch((error) => {
        // eslint-disable-next-line no-console
        console.error('Failed to expire cached document', error)
      })
    }, DOCUMENT_CACHE_TTL_MS)
  }
}

/**
 * Removes given file from the **BROWSER** cache.
 * @see CACHE_NAME
 */
export async function removeCached(filename: string) {
  const cacheKeys = await caches.keys()
  const cacheKey = cacheKeys.find((key) => key.startsWith(CACHE_NAME))

  if (!cacheKey) {
    // eslint-disable-next-line no-console
    console.error(
      `Cache ${CACHE_NAME} not found. Is service worker running properly?`
    )
    return
  }

  const cache = await caches.open(cacheKey)
  return cache.delete(getUnsignedFileUrl(getFullDocumentPath(filename)), {
    ignoreSearch: true
  })
}

export async function ensureCacheExists(cacheName: string) {
  const cacheNames = await caches.keys()
  if (!cacheNames.includes(cacheName)) {
    await caches.open(cacheName)
    // eslint-disable-next-line no-console
    console.log(`Cache "${cacheName}" created.`)
  } else {
    // eslint-disable-next-line no-console
    console.log(`Cache "${cacheName}" already exists.`)
  }
}

export async function getCache(cacheName: string) {
  const cacheKeys = await caches.keys()
  const cacheKey = cacheKeys.find((key) => key === cacheName)

  if (!cacheKey) {
    throw new Error(
      `Cache ${cacheName} not found. Is service worker running properly?`
    )
  }

  return caches.open(cacheKey)
}
