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

import { useEffect, useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import { cloneDeep } from 'lodash'
import QRCode from 'qrcode'
import {
  ActionDocument,
  ActionType,
  CertificateTemplateConfig,
  EventConfig,
  EventDocument,
  EventState,
  FieldType,
  getAcceptedActions,
  getCurrentEventState,
  isMinioUrl,
  LanguageConfig,
  Location,
  PrintCertificateAction,
  UserOrSystem
} from '@opencrvs/commons/client'
import {
  addFontsToSvg,
  compileSvg,
  downloadAndEmbedImages,
  printAndDownloadPdf,
  svgToPdfTemplate
} from '@client/v2-events/features/events/actions/print-certificate/pdfUtils'
import { fetchImageAsBase64 } from '@client/utils/imageUtils'
import { getOfflineData } from '@client/offline/selectors'
import { useEventConfiguration } from '../features/events/useEventConfiguration'
import { hasStringFilename } from '../utils'

function getAdoptionBrn(declaration: EventState, child: string) {
  // Older single-child records can have a numbered lookup but still store
  // the BRN under child.*. Never use those values for a sibling.
  const storedBrn = declaration[`${child}.birthRegistrationNumber`]
  const query =
    declaration[`${child}.lookupQuery`] ??
    (child === 'child1' && !storedBrn
      ? declaration['child.lookupQuery']
      : undefined)

  // A direct BRN lookup hides the separate birthRegistrationNumber field.
  // A six-character tracking ID must never be printed as a BRN.
  if (typeof query === 'string' && /^[A-Z0-9]{12}$/i.test(query.trim())) {
    return query.trim().toUpperCase()
  }

  const brn =
    storedBrn ||
    (child === 'child1'
      ? declaration['child.birthRegistrationNumber']
      : undefined)
  return typeof brn === 'string' ? brn.trim().toUpperCase() : ''
}

/** Builds the text embedded directly in the certificate's QR code. */
function buildQrPayload(
  eventType: string,
  metadata: {
    trackingId?: string
    legalStatuses?: {
      REGISTERED?: { registrationNumber?: string } | null
    }
  },
  declaration: EventState,
  childToPrint?: string
) {
  const isDeathEvent = eventType === 'death'
  const isAdoptionEvent = eventType === 'adoption'

  let namePrefix = isDeathEvent ? 'deceased' : 'child'
  if (isAdoptionEvent) {
    const collector = declaration.collector as
      | { childToPrint?: string }
      | undefined
    namePrefix = childToPrint ?? collector?.childToPrint ?? 'child1'
  }

  let name = declaration[`${namePrefix}.name`] as
    | { firstname?: string; middlename?: string; surname?: string }
    | undefined
  let dob = declaration[`${namePrefix}.dob`] as string | undefined

  // Legacy fallback for pre-multi-child adoption declarations that only
  // ever wrote to the unprefixed 'child.*' keys.
  if (isAdoptionEvent && (!name || !dob)) {
    name = name ?? (declaration['child.name'] as typeof name)
    dob = dob ?? (declaration['child.dob'] as string | undefined)
  }

  // Death certificates should surface the date of death, not the
  // deceased's date of birth. The date of death is captured under
  // 'eventDetails.date' in the death declaration.
  const dateLabel = isDeathEvent ? 'Date of Death' : 'Date of Birth'
  const dateValue = isDeathEvent
    ? (declaration['eventDetails.date'] as string | undefined)
    : dob
  const registrationNumberLabel = isDeathEvent ? 'DRN' : 'BRN'

  // The adoption event has its own registration number. Only the linked
  // birth record identifies the child's BRN.
  const registrationNumberValue = isAdoptionEvent
    ? getAdoptionBrn(declaration, namePrefix)
    : (metadata.legalStatuses?.REGISTERED?.registrationNumber ?? '')

  const lines = [
    `Tracking Number: ${metadata.trackingId ?? ''}`,
    `${registrationNumberLabel}: ${registrationNumberValue}`,
    `Surname: ${name?.surname ?? ''}`,
    `First Name: ${name?.firstname ?? ''}`
  ]

  // Only show Other Names if it actually has a value — applies to
  // birth, death, and adoption certs alike
  if (name?.middlename) {
    lines.push(`Other Names: ${name.middlename}`)
  }

  lines.push(`${dateLabel}: ${dateValue ?? ''}`)

  return lines.join('\n')
}

async function replaceMinioUrlWithBase64(
  declaration: EventState,
  config: EventConfig
) {
  // Clone to avoid mutating the original declaration
  const declarationClone = cloneDeep(declaration)

  const fileFieldIds = config.declaration.pages
    .flatMap((page) => page.fields)
    .filter((field) => field.type === FieldType.FILE)
    .map((field) => field.id)

  for (const fieldId of fileFieldIds) {
    const field = declarationClone[fieldId]

    if (hasStringFilename(field) && isMinioUrl(field.filename)) {
      // TypeScript now knows `field` has a `filename` property of type string
      field.filename = await fetchImageAsBase64(field.filename)
    }
  }

  return declarationClone
}

export const usePrintableCertificate = ({
  event,
  config,
  locations,
  users,
  certificateConfig,
  language,
  annotation, // in-progress print-form answers (e.g. collector.childToPrint),
  // supplied by the review page before the PRINT_CERTIFICATE action is submitted.
  preview = true
}: {
  event: EventDocument
  config: EventConfig
  locations: Location[]
  users: UserOrSystem[]
  certificateConfig?: CertificateTemplateConfig
  language?: LanguageConfig
  annotation?: EventState
  /** Build the on-screen preview (svgCode). Set false when only preparePdfCertificate is used: it compiles its own SVG on print. */
  preview?: boolean
}) => {
  const { eventConfiguration } = useEventConfiguration(event.type)
  const { config: appConfig } = useSelector(getOfflineData)
  const { declaration, ...metadata } = getCurrentEventState(
    event,
    eventConfiguration
  )
  const copiesPrintedForTemplate = event.actions.filter(
    (action) =>
      action.type === ActionType.PRINT_CERTIFICATE &&
      (action as PrintCertificateAction).content?.templateId ===
        certificateConfig?.id
  ).length

  const modifiedMetadata = {
    ...metadata,
    // Temporarily add `modifiedAt` to the last action's data to display
    // the current certification date in the certificate preview on the review page.
    modifiedAt: new Date().toISOString(),
    // Since 'modifiedDate' represents the last action's 'createdAt' date, and when
    // we actually print certificate, in this particular case, last action is PRINT_CERTIFICATE
    copiesPrintedForTemplate
  }

  const [previewQrCode, setPreviewQrCode] = useState<string>()
  const [embeddedPreviewSvg, setEmbeddedPreviewSvg] = useState<string>()

  const childToPrint = annotation?.['collector.childToPrint'] as
    | string
    | undefined
  const previewPayload =
    preview && metadata.legalStatuses.REGISTERED
      ? buildQrPayload(event.type, metadata, declaration, childToPrint)
      : undefined

  useEffect(() => {
    let cancelled = false

    if (!previewPayload) {
      setPreviewQrCode(undefined)
      return
    }

    QRCode.toDataURL(previewPayload, { width: 200, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) {
          setPreviewQrCode(dataUrl)
        }
      })
      .catch(() => {
        // Non-fatal: certificate preview still renders without a QR code.
      })
    return () => {
      cancelled = true
    }
  }, [previewPayload])

  const adminLevels = appConfig.ADMIN_STRUCTURE

  const certificateFonts = certificateConfig?.fonts ?? {}

  // Compiling the certificate is expensive (seconds for large templates), so only redo it when its inputs change.
  // modifiedMetadata, declaration and certificateFonts are derived from event, eventConfiguration and certificateConfig.
  const svgCode = useMemo(
    () =>
      preview && language && certificateConfig?.svg
        ? addFontsToSvg(
            compileSvg({
              templateString: certificateConfig.svg,
              $metadata: modifiedMetadata,
              $declaration: declaration,
              $actions: getAcceptedActions(event),
              review: true,
              locations,
              users,
              language,
              config,
              adminLevels,
              qrCode: previewQrCode
            }),
            certificateFonts
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      preview,
      event,
      eventConfiguration,
      certificateConfig,
      language,
      locations,
      users,
      config,
      adminLevels,
      previewQrCode
    ]
  )

  // Always call this hook, even when the certificate config is not ready yet.
  // This prevents React hook-order errors while the preview is loading.
  useEffect(() => {
    let cancelled = false

    if (!svgCode) {
      setEmbeddedPreviewSvg(undefined)
      return
    }

    void downloadAndEmbedImages(svgCode).then((embeddedSvg) => {
      if (!cancelled) setEmbeddedPreviewSvg(embeddedSvg)
    })

    return () => {
      cancelled = true
    }
  }, [svgCode])

  // svgCode is null without preview, but preparePdfCertificate is still needed
  if (!language || !certificateConfig?.svg) {
    return { svgCode: null }
  }

  /**
   * NOTE: We have separated the preparing and printing of the PDF certificate. Without the separation, user is already unassigned from the event and cache is cleared. We end up losing the images in the PDF unless we run actions in correct order.
   * 1. Prepare 2. Trigger print action 3. Open the PDF in a new window 4. Redirect user to workqueue.
   *
   * Prepares the PDF certificate by resolving image urls to base64 and compiles them into SVG template.
   * @returns function that opens a new window with the PDF certificate
   */
  const preparePdfCertificate = async (updatedEvent: EventDocument) => {
    const { declaration: updatedDeclaration, ...updatedMetadata } =
      getCurrentEventState(updatedEvent, eventConfiguration)

    const lastPrintAction = updatedEvent.actions
      .filter((a) => a.type === ActionType.PRINT_CERTIFICATE)
      .at(-1) as PrintCertificateAction | undefined

    // Resolve MinIO file URLs to base64 before rendering the final PDF
    const declarationWithResolvedImages = await replaceMinioUrlWithBase64(
      updatedDeclaration,
      config
    )

    const qrCode = await QRCode.toDataURL(
      buildQrPayload(
        updatedEvent.type,
        updatedMetadata,
        declarationWithResolvedImages,
        // The current print action is saved after preparing the PDF.
        // Prefer the preview selection over a previously printed sibling.
        childToPrint ??
          (lastPrintAction?.annotation?.['collector.childToPrint'] as
            | string
            | undefined)
      ),
      { width: 200, margin: 1 }
    )

    const compiledSvg = compileSvg({
      templateString: certificateConfig.svg,
      qrCode,
      $metadata: {
        ...updatedMetadata,
        // Temporarily add `modifiedAt` to the last action's data to display
        // the current certification date in the certificate preview on the review page.
        modifiedAt: new Date().toISOString(),
        copiesPrintedForTemplate
      },
      $declaration: declarationWithResolvedImages,
      $actions: event.actions as ActionDocument[],
      locations,
      review: false,
      users,
      language,
      config,
      adminLevels
    })

    const compiledSvgWithFonts = addFontsToSvg(compiledSvg, certificateFonts)
    const pdfTemplate = await svgToPdfTemplate(
      compiledSvgWithFonts,
      certificateFonts
    )

    return () => printAndDownloadPdf(pdfTemplate, event.id)
  }

  return {
    // Do not render the raw MinIO URLs while the fresh preview is being
    // fetched. This prevents a broken/stale image after a hard reload.
    svgCode: embeddedPreviewSvg ?? null,
    preparePdfCertificate
  }
}
