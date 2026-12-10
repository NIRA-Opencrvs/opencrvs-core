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

import React, { useEffect, useState } from 'react'
import { useTypedParams } from 'react-router-typesafe-routes/dom'
import { noop } from 'lodash'
import { useIntl } from 'react-intl'
import styled from 'styled-components'
import { useNavigate } from 'react-router-dom'
import {
  ActionType,
  EventDocument,
  getActionReview,
  getCurrentEventState,
  getDeclaration
} from '@opencrvs/commons/client'
import {
  Button,
  Content,
  FormTabs,
  Frame,
  Icon,
  IFormTabs,
  Spinner
} from '@opencrvs/components'
import { Duplicate } from '@opencrvs/components/lib/icons'
import {
  buttonMessages,
  constantsMessages,
  errorMessages
} from '@client/i18n/messages'
import { useEventConfiguration } from '@client/v2-events/features/events/useEventConfiguration'
import { useEvents } from '@client/v2-events/features/events/useEvents/useEvents'
import { ROUTES } from '@client/v2-events/routes'
import { Review as ReviewComponent } from '@client/v2-events/features/events/components/Review'
import { useIntlFormatMessageWithFlattenedParams } from '@client/v2-events/messages/utils'
import { withSuspense } from '@client/v2-events/components/withSuspense'
import { FormHeader } from '@client/v2-events/layouts/form/FormHeader'
import { findLocalEventDocument } from '../../useEvents/api'
import { useValidatorContext } from '../../../../hooks/useValidatorContext'
import { useDuplicateFiles, usePotentialDuplicates } from './getDuplicates'
import { DuplicateForm } from './DuplicateForm'
import { DuplicateComparison } from './DuplicateComparison'

export const duplicateMessages = {
  duplicateDeclarationDetails: {
    id: 'duplicates.content.header',
    defaultMessage: 'Declaration details',
    description: 'Declaration details header of two duplicate ones'
  },
  duplicateReviewHeader: {
    id: 'duplicates.review.header',
    defaultMessage: 'Potential {event} duplicate review',
    description: 'Review page header for duplicates declarations'
  },
  duplicateContentTitle: {
    id: 'duplicates.content.title',
    defaultMessage: 'Is {name} ({trackingId}) a duplicate?',
    description: 'Duplicates content title message'
  },
  duplicateContentSubtitle: {
    id: 'duplicates.content.subtitle',
    defaultMessage:
      'This record was flagged as a potential duplicate of: {trackingIds}. Please review these by clicking on each tracking ID in the tab section to view a side-by-side comparison below, and confirm if this record is a duplicate.',
    description: 'Duplicates content subtitle message'
  },
  notDuplicateButton: {
    id: 'duplicates.button.notDuplicate',
    defaultMessage: 'Not a duplicate',
    description: 'Not a duplicate button text'
  },
  markAsDuplicateButton: {
    id: 'duplicates.button.markAsDuplicate',
    defaultMessage: 'Mark as duplicate',
    description: 'Mark as duplicate button text'
  },
  markAsDuplicateConfirmationTitle: {
    id: 'duplicates.content.markAsDuplicate',
    defaultMessage: 'Mark {trackingId} as duplicate?',
    description: 'Mark as duplicate content confirmation title message'
  },
  duplicateDropdownMessage: {
    id: 'duplicates.content.duplicateDropdownMessage',
    defaultMessage: 'Duplicate of',
    description: 'Selecting from the duplicate trackingIds'
  },
  markAsDuplicateReason: {
    id: 'duplicates.content.markAsDuplicateReason',
    defaultMessage: 'Please describe your reason',
    description: 'Review page header for duplicates declarations'
  },
  notDuplicateContentConfirmationTitle: {
    id: 'duplicates.content.notDuplicateConfirmationTitle',
    defaultMessage: 'Are you sure {name} ({trackingId}) is not duplicate?',
    description: 'Not a duplicate content confirmation title message'
  },
  duplicateComparePageTitle: {
    id: 'duplicates.compare.title',
    defaultMessage: 'Review {actualTrackingId} against {duplicateTrackingId}',
    description: 'Duplicate compare page title message'
  },
  duplicateComparePageSupportingDocuments: {
    id: 'duplicates.compare.supportingDocuments',
    defaultMessage: 'Supporting documents',
    description: 'Supporting documents header for duplicates comparison'
  },
  registeredAt: {
    id: 'duplicates.content.registeredAt',
    defaultMessage: 'Registered at',
    description: 'Registered at label for duplicates comparison'
  },
  registeredBy: {
    id: 'duplicates.content.registeredBy',
    defaultMessage: 'Registered by',
    description: 'Registered by label for duplicates comparison'
  }
}

const TopBar = styled.div`
  padding: 0 ${({ theme }) => theme.grid.margin}px;
  height: 56px;
  background: ${({ theme }) => theme.colors.white};
  border-bottom: 1px solid ${({ theme }) => theme.colors.grey300};
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  top: 0;
  width: 100%;
  position: sticky;
  z-index: 1;
`

function DuplicateComparisonWithFiles({
  originalEvent,
  duplicateEvent
}: {
  originalEvent: EventDocument
  duplicateEvent: EventDocument
}) {
  const { eventConfiguration } = useEventConfiguration(originalEvent.type)
  const { isPending } = useDuplicateFiles(duplicateEvent)

  if (isPending) {
    return <Spinner id="duplicate-documents-spinner" />
  }

  return (
    <DuplicateComparison
      originalEvent={originalEvent}
      originalEventState={getCurrentEventState(
        originalEvent,
        eventConfiguration
      )}
      potentialDuplicateEvent={duplicateEvent}
      potentialDuplicateEventState={getCurrentEventState(
        duplicateEvent,
        eventConfiguration
      )}
    />
  )
}

/** Loads the duplicate when its tab is opened. A failure only affects this tab, not the whole review. */
function DuplicateTab({
  originalEvent,
  duplicateId,
  duplicatesQuery
}: {
  originalEvent: EventDocument
  duplicateId: string
  duplicatesQuery: ReturnType<typeof usePotentialDuplicates>
}) {
  const intl = useIntl()
  const { data, isFetching, isPaused, refetch } = duplicatesQuery

  if (isFetching) {
    return <Spinner id="duplicate-records-spinner" />
  }

  // The user may have downloaded the duplicate earlier. Use that if the latest version is not available.
  const duplicateEvent =
    data?.find(({ id }) => id === duplicateId) ??
    findLocalEventDocument(duplicateId)

  if (!duplicateEvent) {
    return (
      <Content
        bottomActionButtons={[
          <Button
            key="retry"
            disabled={isPaused}
            id="retry-duplicate"
            type="primary"
            onClick={async () => refetch()}
          >
            {intl.formatMessage(buttonMessages.retry)}
          </Button>
        ]}
        title={intl.formatMessage(
          isPaused
            ? constantsMessages.noConnection
            : errorMessages.pleaseTryAgainError
        )}
      />
    )
  }

  return (
    <DuplicateComparisonWithFiles
      key={duplicateEvent.id}
      duplicateEvent={duplicateEvent}
      originalEvent={originalEvent}
    />
  )
}

function ReviewDuplicateContent({ event }: { event: EventDocument }) {
  const intl = useIntl()
  const { formatMessage } = useIntlFormatMessageWithFlattenedParams()
  const validatorContext = useValidatorContext(event)

  const { eventConfiguration: configuration } = useEventConfiguration(
    event.type
  )

  const eventState = getCurrentEventState(event, configuration)
  const duplicatesQuery = usePotentialDuplicates(event.id)

  const [selectedTab, selectTab] = useState<string>(event.trackingId)
  const selectedDuplicate = eventState.potentialDuplicates.find(
    ({ trackingId }) => trackingId === selectedTab
  )

  const tabs: IFormTabs[] = [
    {
      id: event.trackingId,
      title: event.trackingId,
      color: 'red',
      icon: <Icon color="red" name="WarningCircle" size="medium" />
    },
    ...eventState.potentialDuplicates.map(({ trackingId }) => ({
      id: trackingId,
      title: trackingId
    }))
  ]

  const { title, fields } = getActionReview(configuration, ActionType.READ)
  const formConfig = getDeclaration(configuration)

  return (
    <Frame
      header={
        <FormHeader
          appbarIcon={<Duplicate />}
          label={intl.formatMessage(duplicateMessages.duplicateReviewHeader, {
            event: intl.formatMessage(configuration.label)
          })}
          route={ROUTES.V2.EVENTS.REVIEW_POTENTIAL_DUPLICATE}
        />
      }
      skipToContentText="Skip to form"
    >
      <TopBar>
        <FormTabs
          activeTabId={selectedTab}
          sections={tabs}
          onTabClick={(id: string) => selectTab(id)}
        />
      </TopBar>
      {selectedDuplicate ? (
        <DuplicateTab
          duplicateId={selectedDuplicate.id}
          duplicatesQuery={duplicatesQuery}
          originalEvent={event}
        />
      ) : (
        <React.Suspense fallback={<Spinner id="event-form-spinner" />}>
          <ReviewComponent.Body
            readonlyMode
            banner={<DuplicateForm eventIndex={eventState} />}
            form={eventState.declaration}
            formConfig={formConfig}
            reviewFields={fields}
            title={formatMessage(title, eventState.declaration)}
            validatorContext={validatorContext}
            onEdit={noop}
          >
            {null}
          </ReviewComponent.Body>
        </React.Suspense>
      )}
    </Frame>
  )
}

function ReviewDuplicate() {
  const { eventId } = useTypedParams(ROUTES.V2.EVENTS.DECLARE.REVIEW)

  const navigate = useNavigate()
  const events = useEvents()
  const event = events.getEvent.findFromCache(eventId).data

  useEffect(() => {
    if (!event) {
      // eslint-disable-next-line no-console
      console.warn(
        `Event with id ${eventId} not found in cache. Redirecting to overview.`
      )
      return navigate(ROUTES.V2.EVENTS.OVERVIEW.buildPath({ eventId }))
    }
  }, [event, eventId, navigate])

  if (!event) {
    return <div />
  }

  return <ReviewDuplicateContent key={event.id} event={event} />
}

export const ReviewDuplicateIndex = withSuspense(ReviewDuplicate)
