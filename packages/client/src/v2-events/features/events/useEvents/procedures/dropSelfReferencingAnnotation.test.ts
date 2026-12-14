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
import { vi } from 'vitest'
import { dropSelfReferencingAnnotation } from './utils'

describe('dropSelfReferencingAnnotation', () => {
  it('drops the key that points back at the annotation itself', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const annotation: Record<string, unknown> = { 'review.comment': 'ok' }
    annotation.annotation = annotation

    const result = dropSelfReferencingAnnotation(annotation)

    expect(result).toEqual({ 'review.comment': 'ok' })
    expect(() => JSON.stringify(result)).not.toThrow()
  })

  it('returns a normal annotation unchanged', () => {
    const annotation = { 'review.comment': 'ok' }
    expect(dropSelfReferencingAnnotation(annotation)).toBe(annotation)
    expect(dropSelfReferencingAnnotation(undefined)).toBeUndefined()
  })
})
