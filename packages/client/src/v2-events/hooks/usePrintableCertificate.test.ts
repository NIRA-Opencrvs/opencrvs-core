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
import { renderHook, waitFor } from '@testing-library/react'
import QRCode from 'qrcode'
import {
  ActionType,
  CertificateTemplateConfig,
  EventState,
  generateActionDocument,
  generateEventDocument,
  tennisClubMembershipEvent
} from '@opencrvs/commons/client'

// Pass the QR text through the renderer so we can compare the preview and PDF.
vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(async (payload: string) => Promise.resolve(payload))
  }
}))
vi.mock('react-redux', async () => ({
  ...(await vi.importActual<typeof import('react-redux')>('react-redux')),
  useSelector: () => ({ config: window.config })
}))
vi.mock('../features/events/useEventConfiguration', () => ({
  useEventConfiguration: () => ({
    eventConfiguration: tennisClubMembershipEvent
  })
}))
vi.mock(
  '@client/v2-events/features/events/actions/print-certificate/pdfUtils',
  () => ({
    compileSvg: ({ qrCode }: { qrCode?: string }) => qrCode,
    addFontsToSvg: (svg: string) => svg,
    downloadAndEmbedImages: async (svg: string) => Promise.resolve(svg),
    svgToPdfTemplate: vi.fn().mockResolvedValue({})
  })
)

let usePrintableCertificate: typeof import('./usePrintableCertificate').usePrintableCertificate
beforeAll(async () => {
  // The client test setup imports the hook before the renderer mocks are installed.
  vi.resetModules()
  const hook = await import('./usePrintableCertificate')
  usePrintableCertificate = hook.usePrintableCertificate
})

async function printCertificate(
  type: string,
  declaration: EventState,
  annotation: EventState = {}
) {
  const configuration = tennisClubMembershipEvent
  const event = generateEventDocument({
    configuration,
    defaults: { type, trackingId: 'ABC123' },
    actions: [{ type: ActionType.CREATE }]
  })
  event.actions.push(
    generateActionDocument({
      configuration,
      action: ActionType.REGISTER,
      defaults: { declaration, registrationNumber: 'REG123456789' }
    })
  )

  if (type === 'adoption') {
    event.actions.push(
      generateActionDocument({
        configuration,
        action: ActionType.PRINT_CERTIFICATE,
        defaults: { annotation: { 'collector.childToPrint': 'child2' } }
      })
    )
  }

  const printAction = generateActionDocument({
    configuration,
    action: ActionType.PRINT_CERTIFICATE,
    defaults: { annotation }
  })
  const { result } = renderHook(() =>
    usePrintableCertificate({
      event: { ...event, actions: [...event.actions, printAction] },
      annotation,
      config: configuration,
      locations: [],
      users: [],
      language: { lang: 'en', messages: {} },
      certificateConfig: { svg: '{{qrCode}}' } as CertificateTemplateConfig
    })
  )
  await waitFor(() => expect(result.current.svgCode).toBeTruthy())
  if (!result.current.preparePdfCertificate) {
    throw new Error('Certificate was not ready to print')
  }
  vi.mocked(QRCode.toDataURL).mockClear()
  await result.current.preparePdfCertificate(event)
  expect(QRCode.toDataURL).toHaveBeenLastCalledWith(
    result.current.svgCode,
    expect.anything()
  )
  return result.current.svgCode
}

describe('birth and death certificate QR codes', () => {
  it('keeps the birth registration number, full name and date of birth', async () => {
    const payload = await printCertificate('birth', {
      'child.name': { firstname: 'Jane', middlename: 'Ann', surname: 'Doe' },
      'child.dob': '2020-01-01'
    })
    expect(payload).toBe(
      'Tracking Number: ABC123\nBRN: REG123456789\nSurname: Doe\nFirst Name: Jane\nOther Names: Ann\nDate of Birth: 2020-01-01'
    )
  })

  it('keeps the death registration number and date of death', async () => {
    const payload = await printCertificate('death', {
      'deceased.name': { firstname: 'Jane', surname: 'Doe' },
      'deceased.dob': '1950-01-01',
      'eventDetails.date': '2025-05-01'
    })
    expect(payload).toBe(
      'Tracking Number: ABC123\nDRN: REG123456789\nSurname: Doe\nFirst Name: Jane\nDate of Death: 2025-05-01'
    )
  })
})

async function printAdoption(declaration: EventState, child = 'child1') {
  return printCertificate('adoption', declaration, {
    'collector.childToPrint': child
  })
}

describe('adoption certificate QR code', () => {
  it('uses a direct BRN lookup when the separate BRN field is hidden', async () => {
    const payload = await printAdoption({
      'child1.lookupQuery': ' ab12cd34ef56 ',
      'child1.birthRegistrationNumber': ''
    })
    expect(payload).toContain('BRN: AB12CD34EF56')
  })

  it('uses the current child for the preview and PDF after a sibling was printed', async () => {
    const payload = await printAdoption(
      {
        'child2.lookupQuery': '123456',
        'child2.birthRegistrationNumber': '222222222222',
        'child3.lookupQuery': 'ABC456',
        'child3.birthRegistrationNumber': '333333333333',
        'child3.name': { firstname: 'Jane', surname: 'Doe' },
        'child3.dob': '2020-01-01'
      },
      'child3'
    )
    expect(payload).toBe(
      'Tracking Number: ABC123\nBRN: 333333333333\nSurname: Doe\nFirst Name: Jane\nDate of Birth: 2020-01-01'
    )
  })

  it('supports direct BRN lookups on legacy single-child records', async () => {
    const payload = await printAdoption({ 'child.lookupQuery': 'A1234567890B' })
    expect(payload).toContain('BRN: A1234567890B')
  })

  it('preserves the stored BRN on older records with a numbered tracking lookup', async () => {
    const payload = await printAdoption({
      'child1.lookupQuery': 'ABC456',
      'child.birthRegistrationNumber': 'A1234567890B'
    })
    expect(payload).toContain('BRN: A1234567890B')
  })

  it('keeps a numbered child’s stored BRN separate from legacy lookup data', async () => {
    const payload = await printAdoption(
      {
        'child.lookupQuery': 'A1234567890B',
        'child3.birthRegistrationNumber': '333333333333'
      },
      'child3'
    )
    expect(payload).toContain('BRN: 333333333333')
  })

  it('does not substitute a tracking ID or adoption number for a missing BRN', async () => {
    const payload = await printAdoption({ 'child1.lookupQuery': 'ABC456' })
    expect(payload).toContain('BRN: \n')
  })
})
