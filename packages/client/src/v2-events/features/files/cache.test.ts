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
  ActionType,
  generateActionDocument,
  tennisClubMembershipEvent
} from '@opencrvs/commons/client'
import { CACHE_NAME, hasFreshCachedDocument } from '@client/v2-events/cache'
import {
  DOCUMENT_CACHE_TIMESTAMP_HEADER,
  DOCUMENT_CACHE_TTL_MS,
  isDocumentCacheEntryFresh
} from '@client/v2-events/documentCache'
import { getFilepathsFromActionDocument } from './cache'

describe('isDocumentCacheEntryFresh', () => {
  const now = 1_000_000

  it('accepts cached documents younger than five minutes', () => {
    const response = new Response(null, {
      headers: {
        [DOCUMENT_CACHE_TIMESTAMP_HEADER]: String(
          now - DOCUMENT_CACHE_TTL_MS + 1
        )
      }
    })

    expect(isDocumentCacheEntryFresh(response, now)).toBe(true)
  })

  it('expires documents at five minutes and entries without a cache time', () => {
    const expiredResponse = new Response(null, {
      headers: {
        [DOCUMENT_CACHE_TIMESTAMP_HEADER]: String(now - DOCUMENT_CACHE_TTL_MS)
      }
    })
    const legacyResponse = new Response(null)

    expect(isDocumentCacheEntryFresh(expiredResponse, now)).toBe(false)
    expect(isDocumentCacheEntryFresh(legacyResponse, now)).toBe(false)
  })
})

describe('hasFreshCachedDocument', () => {
  const url = 'http://localhost:3535/ocrvs/document.jpg'
  const cache = {
    keys: vi.fn(),
    match: vi.fn(),
    delete: vi.fn()
  }
  const cacheStorage = {
    keys: vi.fn(),
    open: vi.fn()
  }
  let originalCaches: PropertyDescriptor | undefined

  beforeEach(() => {
    originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches')
    cache.keys.mockResolvedValue([])
    cache.match.mockReset()
    cache.delete.mockReset()
    cacheStorage.keys.mockResolvedValue([CACHE_NAME])
    cacheStorage.open.mockResolvedValue(cache)

    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: cacheStorage
    })
  })

  afterEach(() => {
    if (originalCaches) {
      Object.defineProperty(globalThis, 'caches', originalCaches)
    } else {
      delete (globalThis as { caches?: CacheStorage }).caches
    }
  })

  it('reuses a document still within its five-minute cache lifetime', async () => {
    cache.match.mockResolvedValue(
      new Response(null, {
        headers: {
          [DOCUMENT_CACHE_TIMESTAMP_HEADER]: String(Date.now())
        }
      })
    )

    await expect(hasFreshCachedDocument(url)).resolves.toBe(true)
    expect(cache.delete).not.toHaveBeenCalled()
  })

  it('deletes an expired document before it can be reused', async () => {
    cache.match.mockResolvedValue(
      new Response(null, {
        headers: {
          [DOCUMENT_CACHE_TIMESTAMP_HEADER]: String(
            Date.now() - DOCUMENT_CACHE_TTL_MS
          )
        }
      })
    )
    cache.delete.mockResolvedValue(true)

    await expect(hasFreshCachedDocument(url)).resolves.toBe(false)
    expect(cache.delete).toHaveBeenCalledWith(url)
  })
})

describe('getFilepathsFromActionDocument', () => {
  test('extracts document and signature filepaths', () => {
    const filepaths = getFilepathsFromActionDocument([
      generateActionDocument({
        configuration: tennisClubMembershipEvent,
        action: ActionType.DECLARE,
        defaults: {
          createdBySignature: '/ocrvs/signature.png'
        },
        declarationOverrides: {
          'applicant.image': {
            path: '/ocrvs/image.jpg',
            originalFilename: 'dp.jpg',
            type: 'jpg'
          }
        }
      })
    ])

    expect(filepaths).toContain('/ocrvs/signature.png')
    expect(filepaths).toContain('/ocrvs/image.jpg')
  })
})
