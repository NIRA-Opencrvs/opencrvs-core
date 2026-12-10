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
/* eslint-disable @typescript-eslint/require-await */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FullDocumentPath } from '@opencrvs/commons/client'
import { getUnsignedFileUrl } from '@client/v2-events/cache'
import { precacheFile } from './useFileUpload'

const path = '/ocrvs/event-id/photo.png' as FullDocumentPath
const url = getUnsignedFileUrl(path)
const presignedURL = `${url}?X-Amz-Signature=abc`

describe('precacheFile', () => {
  const originalFetch = globalThis.fetch
  const originalCaches = globalThis.caches
  const stored = new Set<string>()
  const fetchMock = vi.fn()

  beforeEach(() => {
    stored.clear()
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (input: string) =>
      input.startsWith('/api/presigned-url')
        ? { ok: true, json: async () => ({ presignedURL }) }
        : { ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) }
    )
    globalThis.fetch = fetchMock
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      writable: true,
      value: {
        keys: async () => ['workbox-runtime'],
        match: async (key: string, options?: { ignoreSearch?: boolean }) =>
          [...stored].find((entry) =>
            options?.ignoreSearch
              ? entry.split('?')[0] === key.split('?')[0]
              : entry === key
          ),
        open: async () => ({ put: async (key: string) => stored.add(key) })
      }
    })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    globalThis.caches = originalCaches
  })

  it('downloads a file once when requested several times', async () => {
    await Promise.all([precacheFile(path), precacheFile(path)])
    await precacheFile(path)

    expect(stored.has(url)).toBe(true)
    // presigned url + the file
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('downloads the file when only the presigned URL is cached', async () => {
    stored.add(presignedURL)
    await precacheFile(path)

    expect(stored.has(url)).toBe(true)
  })

  it('does not reuse an expired presigned URL saved by the service worker', async () => {
    const expiredURL = `${url}?X-Amz-Signature=expired`
    const signingUrl = `/api/presigned-url${path}`

    // The service worker answers with the saved response when the request URL is the same
    fetchMock.mockImplementation(async (input: string) => {
      if (input.startsWith('/api/presigned-url')) {
        return {
          ok: true,
          json: async () => ({
            presignedURL: input === signingUrl ? expiredURL : presignedURL
          })
        }
      }
      return input === expiredURL
        ? { ok: false, status: 403, statusText: 'Forbidden' }
        : { ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) }
    })

    await precacheFile(path)

    expect(stored.has(url)).toBe(true)
  })

  it('caches nothing when the presigned URL is not available, and can be retried', async () => {
    fetchMock.mockImplementationOnce(async () => ({ ok: false, status: 404 }))
    await precacheFile(path)
    expect(stored.size).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await precacheFile(path)
    expect(stored.has(url)).toBe(true)
  })
})
