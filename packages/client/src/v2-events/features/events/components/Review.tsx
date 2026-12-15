/* eslint-disable max-lines */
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

import React, { useState } from 'react'
import { defineMessages, MessageDescriptor, useIntl } from 'react-intl'
import { useSelector } from 'react-redux'
import styled from 'styled-components'
import { CountryLogo } from '@opencrvs/components/lib/icons'
import {
  Accordion,
  Button,
  Checkbox,
  Icon,
  IconProps,
  Link,
  ListReview,
  ResponsiveModal,
  Stack,
  Text,
  TextArea
} from '@opencrvs/components'
import {
  EventState,
  FieldConfig,
  FieldType,
  FormConfig,
  isFieldDisplayedOnReview,
  isPageVisible,
  runFieldValidations,
  FieldTypesToHideInReview,
  ValidatorContext,
  flattenFormState,
  IndexMap,
  FormState
} from '@opencrvs/commons/client'
import { FormFieldGenerator } from '@client/v2-events/components/forms/FormFieldGenerator'
import { getCountryLogoFile } from '@client/offline/selectors'
import { withSuspense } from '@client/v2-events/components/withSuspense'
import { useModal } from '@client/v2-events/hooks/useModal'
import { Output } from './Output'
import { DocumentViewer } from './DocumentViewer'

import { useTypedSearchParams } from 'react-router-typesafe-routes/dom'
import { ROUTES } from '@client/v2-events/routes'
import { useAuthentication } from '@client/utils/userUtils'

const ValidationError = styled.span`
  color: ${({ theme }) => theme.colors.negative};
  display: inline-block;
  text-transform: lowercase;

  &::first-letter {
    text-transform: uppercase;
  }
`

const Row = styled.div<{
  position?: 'left' | 'center'
  background?: 'white' | 'background'
}>`
  display: flex;
  gap: 24px;
  width: 100%;
  justify-content: ${({ position }) => position || 'center'};
  background-color: ${({ theme, background }) =>
    !background || background === 'background'
      ? theme.colors.background
      : theme.colors.white};
  flex-direction: row;
  padding: 24px;
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.md}px) {
    padding: 0;
  }
`
const HeaderContainer = styled.div`
  padding: 16px 24px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grey300};
`
const HeaderContent = styled.div`
  display: flex;
  flex-direction: row;
  justify-content: left;
  gap: 16px;
  align-items: center;
  ${({ theme }) => theme.fonts.h2}
  color: ${({ theme }) => theme.colors.copy};
`

const TitleContainer = styled.div`
  ${({ theme }) => theme.fonts.bold14}
  color: ${({ theme }) => theme.colors.supportingCopy};
  text-transform: uppercase;
`
const SubjectContainer = styled.div`
  ${({ theme }) => theme.fonts.h2}
  overflow-wrap: anywhere;
`
const RightColumn = styled.div`
  width: 40%;
  border-radius: 4px;
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.lg}px) {
    display: none;
  }
`
const LeftColumn = styled.div`
  flex-grow: 1;
  max-width: 840px;
  overflow: hidden;
`

const Card = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.grey300};
  background: ${({ theme }) => theme.colors.white};
  border-radius: 4px;
  margin-bottom: 40px;
  &:last-child {
    margin-bottom: 200px;
  }
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.md}px) {
    border: 0;
    margin: 0;
  }
`

const FormData = styled.div`
  padding-top: 24px;
  background: ${({ theme }) => theme.colors.white};
  color: ${({ theme }) => theme.colors.copy};
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.md}px) {
    padding: 24px;
  }
`

const ReviewContainter = styled.div`
  padding: 0px 32px;
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.md}px) {
    padding: 0;
  }
`
const DeclarationDataContainer = styled.div``

const reviewMessages = defineMessages({
  changeAllButton: {
    id: 'buttons.changeAll',
    defaultMessage: 'Change all',
    description: 'The label for the change all button'
  },
  changeButton: {
    id: 'buttons.change',
    defaultMessage: 'Change',
    description: 'The label for the change button'
  },
  actionModalCancel: {
    id: 'actionModal.cancel',
    defaultMessage: 'Cancel',
    description: 'The label for cancel button of action modal'
  },
  actionModalPrimaryAction: {
    id: 'actionModal.PrimaryAction',
    defaultMessage: '{action, select, declare{Declare} other{{action}}}',
    description: 'The label for primary action button of action modal'
  },
  actionModalTitle: {
    id: 'actionModal.title',
    defaultMessage:
      '{action, select, declare{Declare} other{{action}}} the member?',
    description: 'The title for action modal'
  },
  actionModalDescription: {
    id: 'actionModal.description',
    defaultMessage:
      'The declarant will be notified of this action and a record of this decision will be recorded',
    description: 'The description for action modal'
  },
  actionModalIncompleteDescription: {
    id: 'actionModal.description.incomplete',
    defaultMessage: 'This incomplete declaration will be sent for review.',
    description: 'The description for action modal when incomplete'
  },
  changeModalCancel: {
    id: 'changeModal.cancel',
    defaultMessage: 'Cancel',
    description: 'The label for cancel button of change modal'
  },
  changeModalContinue: {
    id: 'changeModal.continue',
    defaultMessage: 'Continue',
    description: 'The label for continue button of change modal'
  },
  changeModalTitle: {
    id: 'changeModal.title',
    defaultMessage: 'Edit declaration?',
    description: 'The title for change modal'
  },
  changeModalDescription: {
    id: 'changeModal.description',
    defaultMessage: 'A record will be created of any changes you make',
    description: 'The description for change modal'
  },
  govtName: {
    id: 'review.header.title.govtName',
    defaultMessage: 'Government',
    description: 'Header title that shows govt name'
  },
  zeroDocumentsTextForAnySection: {
    defaultMessage: 'No supporting documents',
    description: 'Zero documents text',
    id: 'review.documents.zeroDocumentsTextForAnySection'
  },
  editDocuments: {
    defaultMessage: 'Add attachement',
    description: 'Edit documents text',
    id: 'review.documents.editDocuments'
  },
  rejectModalCancel: {
    id: 'rejectModal.cancel',
    defaultMessage: 'Cancel',
    description: 'The label for cancel button of reject modal'
  },
  rejectModalArchive: {
    id: 'rejectModal.archive',
    defaultMessage: 'Archive',
    description: 'The label for archive button of reject modal'
  },
  rejectModalSendForUpdate: {
    id: 'rejectModal.sendForUpdate',
    defaultMessage: 'Send For Update',
    description: 'The label for send For Update button of reject modal'
  },
  rejectModalTitle: {
    id: 'rejectModal.title',
    defaultMessage: 'Reason for rejection?',
    description: 'The title for reject modal'
  },
  rejectModalDescription: {
    id: 'rejectModal.description',
    defaultMessage:
      'Please describe the updates required to this record for follow up action.',
    description: 'The description for reject modal'
  },
  rejectModalMarkAsDuplicate: {
    id: 'rejectModal.markAsDuplicate',
    defaultMessage: 'Mark as a duplicate',
    description: 'The label for mark as duplicate checkbox of reject modal'
  }
})

function ReviewHeader({ title }: { title: string }) {
  const countryLogoFile = useSelector(getCountryLogoFile)
  const intl = useIntl()

  return (
    <HeaderContainer>
      <HeaderContent>
        {countryLogoFile && <CountryLogo size="small" src={countryLogoFile} />}
        <Stack
          alignItems="flex-start"
          direction="column"
          gap={6}
          justify-content="flex-start"
        >
          <TitleContainer id={`header_title`}>
            {intl.formatMessage(reviewMessages.govtName)}
          </TitleContainer>
          <SubjectContainer id={`header_subject`}>{title}</SubjectContainer>
        </Stack>
      </HeaderContent>
    </HeaderContainer>
  )
}

/**
 *  Renders review of form data, with the ability to edit the data.
 */
function FormReview({
  formConfig,
  form,
  previousForm,
  onEdit,
  showPreviouslyMissingValuesAsChanged,
  readonlyMode,
  isCorrection = false,
  isReviewCorrection = false,
  validatorContext
}: {
  formConfig: FormConfig
  form: EventState
  previousForm: EventState
  onEdit: ({ pageId, fieldId }: { pageId: string; fieldId?: string }) => void
  showPreviouslyMissingValuesAsChanged: boolean
  validatorContext: ValidatorContext
  readonlyMode?: boolean
  isCorrection?: boolean
  isReviewCorrection?: boolean
}) {
  const intl = useIntl()

  const visiblePages = formConfig.pages.filter((page) =>
    isPageVisible(page, form, validatorContext)
  )

  return (
    <FormData>
      <ReviewContainter>
        {visiblePages.map((page) => {
          const fields = page.fields
            .filter((field) =>
              isFieldDisplayedOnReview(field, form, validatorContext)
            )
            .map((field) => {
              const value = form[field.id]
              const previousValue = previousForm[field.id]

              // previousForm, formConfig are used to find previous values with the same label if required
              const valueDisplay = (
                <Output
                  field={field}
                  formConfig={formConfig}
                  previousForm={previousForm}
                  previousValue={previousValue}
                  showPreviouslyMissingValuesAsChanged={
                    showPreviouslyMissingValuesAsChanged
                  }
                  value={value}
                />
              )

              const errors = flattenFormState(
                runFieldValidations({
                  field,
                  value: form[field.id],
                  form,
                  context: validatorContext
                })
              ).flatMap(([, errs]) => errs)

              const errorDisplay =
                errors.length > 0 ? (
                  <ValidationError key={field.id}>
                    {intl.formatMessage(errors[0].message)}
                  </ValidationError>
                ) : null

              return { ...field, valueDisplay, errorDisplay }
            })

          // Only display fields that have a non-undefined/null value or have an validation error
          const displayedFields = fields.filter((field) => {
            const isHiddenByType = FieldTypesToHideInReview.some(
              (typeToHide) => field.type === typeToHide
            )
            if (!isHiddenByType) {
              return true
            }
            // A PARAGRAPH may opt in to being rendered on the review page.
            return (
              field.type === FieldType.PARAGRAPH &&
              field.configuration?.displayOnReview === true
            )
          })

          if (displayedFields.length === 0) {
            return <React.Fragment key={`Section_${page.id}`}></React.Fragment>
          }

          const hasCorrectableFields = displayedFields.some(
            (field) => !field.uncorrectable
          )

          const escalationRole = form['review.escalationRole']

          const shouldHideEditActions =
            escalationRole === 'CID_OFFICER' ||
            escalationRole === 'LEGAL_OFFICER'

          // If the page has any correctable fields, show the change all link
          const showChangeAllLink =
            !readonlyMode &&
            (!isCorrection || hasCorrectableFields) &&
            !isReviewCorrection &&
            !shouldHideEditActions

          const hasMandatoryFields = page.fields.some(
            (field) => !!field.required
          )
          const hasAnyCompletedField = page.fields.some(
            (field) => form[field.id] != null && form[field.id] !== ''
          )

          return (
            <DeclarationDataContainer
              key={'Section_' + page.title.defaultMessage}
            >
              <Accordion
                action={
                  showChangeAllLink && (
                    <Link
                      onClick={(e) => {
                        e.stopPropagation()
                        onEdit({ pageId: page.id })
                      }}
                    >
                      {intl.formatMessage(reviewMessages.changeAllButton)}
                    </Link>
                  )
                }
                expand={hasMandatoryFields || hasAnyCompletedField}
                label={intl.formatMessage(page.title)}
                labelForHideAction="Hide"
                labelForShowAction="Show"
                name={'Accordion_' + page.id}
              >
                <ListReview id={'Section_' + page.id}>
                  {displayedFields.map(
                    ({
                      id,
                      type,
                      label,
                      errorDisplay,
                      valueDisplay,
                      uncorrectable
                    }) => {
                      const shouldHideEditLink =
                        readonlyMode ||
                        (isCorrection && uncorrectable) ||
                        isReviewCorrection ||
                        shouldHideEditActions

                      return (
                        <ListReview.Row
                          key={id}
                          actions={
                            !shouldHideEditLink && (
                              <Link
                                data-testid={`change-button-${id}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onEdit({
                                    pageId: page.id,
                                    fieldId: id
                                  })
                                }}
                              >
                                {intl.formatMessage(
                                  reviewMessages.changeButton
                                )}
                              </Link>
                            )
                          }
                          id={id}
                          // A PARAGRAPH's content is its value (rendered on the
                          // right); it has no row header. Its label holds the
                          // ICU content message, so formatting it here as a
                          // header would throw (no `value` arg) and surface the
                          // raw ICU string. Render no label for paragraphs.
                          label={
                            type === FieldType.PARAGRAPH
                              ? ''
                              : intl.formatMessage(label)
                          }
                          value={errorDisplay || valueDisplay}
                        />
                      )
                    }
                  )}
                </ListReview>
              </Accordion>
            </DeclarationDataContainer>
          )
        })}
      </ReviewContainter>
    </FormData>
  )
}

/**
 * Review component, used to display the "read" version of the declaration with annotation input fields for the user (signatures etc.)
 * User can review the declaration and take actions like declare, reject or edit.
 */
function ReviewComponent({
  formConfig,
  previousFormValues,
  form,
  validatorContext,
  annotation,
  onEdit,
  children,
  title,
  onAnnotationChange,
  readonlyMode,
  reviewFields,
  isCorrection = false,
  isReviewCorrection = false,
  banner
}: {
  children?: React.ReactNode
  formConfig: FormConfig
  form: EventState
  validatorContext: ValidatorContext
  annotation?: EventState
  reviewFields?: FieldConfig[]
  previousFormValues?: EventState
  onEdit: ({
    pageId,
    fieldId,
    confirmation
  }: {
    pageId: string
    fieldId?: string
    confirmation?: boolean
  }) => void
  title: string
  onAnnotationChange?: (values: EventState) => void
  readonlyMode?: boolean
  isCorrection?: boolean
  isReviewCorrection?: boolean
  banner?: React.ReactNode
}) {
  const showPreviouslyMissingValuesAsChanged = previousFormValues !== undefined
  const previousForm = previousFormValues ?? {}

  const [touched, setTouched] = useState<IndexMap<FormState<boolean>>>({})

  const pageIdsWithFile = formConfig.pages
    .filter(({ fields }) =>
      fields.some(
        ({ type }) =>
          type === FieldType.FILE || type === FieldType.FILE_WITH_OPTIONS
      )
    )
    .map(({ id }) => id)

  const hasReviewFieldsToUpdate =
    annotation && onAnnotationChange && reviewFields && reviewFields.length > 0

  const NOTIFICATION_QUEUE_SLUGS = [
    'in-review-all-birth-self',
    'in-review-all-birth',
    'in-review-all-death-self',
    'in-review-all-death'
  ] as const

  const maybeAuth = useAuthentication()
  const authentication = maybeAuth ?? null

  const [{ workqueue: slug } = { workqueue: undefined }] = useTypedSearchParams(
    ROUTES.V2.EVENTS.VALIDATE.REVIEW
  )

  const isCIDOrLegalOfficer =
    authentication?.role === 'CID_OFFICER' ||
    authentication?.role === 'LEGAL_OFFICER'

  const isNotificationQueue = NOTIFICATION_QUEUE_SLUGS.includes(
    slug as (typeof NOTIFICATION_QUEUE_SLUGS)[number]
  )

  const effectiveReadonlyMode =
    readonlyMode || (isCIDOrLegalOfficer && isNotificationQueue)

  return (
    <Row>
      <LeftColumn>
        {banner}
        <Card>
          <ReviewHeader title={title} />
          <FormReview
            form={form}
            formConfig={formConfig}
            isCorrection={isCorrection}
            isReviewCorrection={isReviewCorrection}
            previousForm={previousForm}
            readonlyMode={effectiveReadonlyMode}
            showPreviouslyMissingValuesAsChanged={
              showPreviouslyMissingValuesAsChanged
            }
            validatorContext={validatorContext}
            onEdit={onEdit}
          />

          {hasReviewFieldsToUpdate && (
            <FormData>
              <ReviewContainter>
                <FormFieldGenerator
                  fields={reviewFields}
                  formTouched={touched}
                  formValues={annotation}
                  id={'review'}
                  readonlyMode={effectiveReadonlyMode}
                  validatorContext={{
                    ...validatorContext,
                    baseFormState: form
                  }}
                  onFormChange={onAnnotationChange}
                  onTouchedChange={setTouched}
                />
              </ReviewContainter>
            </FormData>
          )}
        </Card>
        {children}
      </LeftColumn>
      {pageIdsWithFile.length > 0 && (
        <RightColumn>
          <DocumentViewer
            disabled={
              effectiveReadonlyMode || isCorrection || isReviewCorrection
            }
            form={form}
            formConfig={formConfig}
            onEdit={() =>
              onEdit({ pageId: pageIdsWithFile[0], confirmation: true })
            }
          />
        </RightColumn>
      )}
    </Row>
  )
}

const Container = styled.div`
  position: relative;
  margin-top: 48px;
  border-top: 1px solid ${({ theme }) => theme.colors.grey300};
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.md}px) {
    max-width: 100vw;
  }
`
const Content = styled.div`
  z-index: 1;
  padding: 32px;
  position: relative;
  white-space: pre-wrap;
  color: ${({ theme }) => theme.colors.copy};
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.md}px) {
    padding: 24px;
    padding-bottom: 32px;
  }
`
const UnderLayBackground = styled.div<{ background: string }>`
  background-color: ${({ background, theme }) => {
    if (background === 'error') {
      return theme.colors.redLighter
    }

    return theme.colors.greenLighter
  }};
`

const Title = styled.div`
  ${({ theme }) => theme.fonts.h2}
  margin-bottom: 12px;
`
const Description = styled.div`
  ${({ theme }) => theme.fonts.reg18};
  margin-bottom: 32px;
  @media (max-width: ${({ theme }) => theme.grid.breakpoints.md}px) {
    ${({ theme }) => theme.fonts.reg16}
  }
`

const ActionContainer = styled.div`
  display: flex;
  flex-flow: row wrap;
  align-items: center;
  gap: 16px;

  & > button {
    margin-bottom: 8px;
  }
`

const EscalateButton = styled(Button)`
  && {
    background: #b45309;
    border-color: #b45309;
    color: #fff;

    &:hover {
      background: #92400e;
      border-color: #92400e;
    }
  }
`

const EscalatereviewMessages = defineMessages({
  escalateModalTitle: {
    id: 'escalateModal.title',
    defaultMessage: 'Escalate Record',
    description: 'Title for escalate modal'
  },
  escalateModalDescription: {
    id: 'escalateModal.description',
    defaultMessage:
      'Select the role to escalate this record to and provide a reason.',
    description: 'Description for escalate modal'
  },
  escalateModalButton: {
    id: 'escalateModal.button',
    defaultMessage: 'Escalate',
    description: 'Escalate confirm button'
  },
  escalateModalCancel: {
    id: 'escalateModal.cancel',
    defaultMessage: 'Cancel',
    description: 'Cancel button'
  },
  escalateModalRole: {
    id: 'escalateModal.role',
    defaultMessage: 'Escalate to',
    description: 'Escalation role label'
  },
  escalateModalPlaceholder: {
    id: 'escalateModal.placeholder',
    defaultMessage: 'Reason for escalation...',
    description: 'Escalation reason placeholder'
  }
})

function ReviewActionComponent({
  incomplete,
  onConfirm,
  onReject,
  onEscalate,
  onApproveEscalation,
  messages,
  primaryButtonType,
  canSendIncomplete,
  icon,
  showEscalationCheckbox
}: {
  incomplete: boolean
  onConfirm?: () => void
  onReject?: () => void
  onEscalate?: () => void | Promise<void>
  onApproveEscalation?: () => void
  showEscalationCheckbox?: boolean

  messages: {
    title: MessageDescriptor
    description: MessageDescriptor
    onConfirm: MessageDescriptor
    onReject?: MessageDescriptor
    onApproveEscalation?: MessageDescriptor
  }

  primaryButtonType?: 'positive' | 'primary'
  canSendIncomplete?: boolean
  icon: IconProps['name']
}) {
  const intl = useIntl()
  const [escalateChecked, setEscalateChecked] = useState(false)
  const [escalationPending, setEscalationPending] = useState(false)

  const background = incomplete ? 'error' : 'success'

  return (
    <Container>
      <UnderLayBackground background={background}>
        <Content>
          <Title>{intl.formatMessage(messages.title)}</Title>

          <Description>{intl.formatMessage(messages.description)}</Description>

          {showEscalationCheckbox && (
            <div style={{ marginBottom: '16px' }}>
              <Checkbox
                label="Do you want to escalate this application?"
                name="escalateApplication"
                selected={escalateChecked}
                disabled={escalationPending}
                value=""
                onChange={() => setEscalateChecked(!escalateChecked)}
              />
            </div>
          )}

          <ActionContainer>
            {onConfirm && (
              <Button
                disabled={
                  escalationPending || (!!incomplete && !canSendIncomplete)
                }
                id="validateDeclarationBtn"
                size="large"
                type={primaryButtonType ?? 'positive'}
                onClick={onConfirm}
              >
                <Icon color="white" name={icon} />
                {intl.formatMessage(messages.onConfirm)}
              </Button>
            )}

            {onReject && messages.onReject && (
              <Button
                id="review-reject"
                size="large"
                type="negative"
                disabled={escalationPending}
                onClick={onReject}
              >
                <Icon name="X" />
                {intl.formatMessage(messages.onReject)}
              </Button>
            )}

            {onEscalate && (!showEscalationCheckbox || escalateChecked) && (
              <EscalateButton
                id="escalateDeclarationBtn"
                size="large"
                aria-busy={escalationPending}
                disabled={
                  escalationPending || (!!incomplete && !canSendIncomplete)
                }
                type="primary"
                onClick={() => {
                  if (escalationPending) return
                  setEscalationPending(true)
                  void Promise.resolve(onEscalate()).finally(() =>
                    setEscalationPending(false)
                  )
                }}
              >
                <Icon name="WarningCircle" color="white" />
                Escalate Record
              </EscalateButton>
            )}

            {onApproveEscalation && (
              <Button
                id="approveEscalationBtn"
                size="large"
                type="positive"
                disabled={escalationPending}
                onClick={onApproveEscalation}
              >
                <Icon name="Check" color="white" />
                Submit Comment
              </Button>
            )}
          </ActionContainer>
        </Content>
      </UnderLayBackground>
    </Container>
  )
}

function EditModal({
  copy,
  close
}: {
  copy?: {
    cancel?: MessageDescriptor
    continue?: MessageDescriptor
    title?: MessageDescriptor
    description?: MessageDescriptor
  }
  close: (result: boolean | null) => void
}) {
  const intl = useIntl()
  return (
    <ResponsiveModal
      autoHeight
      showHeaderBorder
      actions={[
        <Button
          key="cancel_edit"
          id="cancel_edit"
          type="tertiary"
          onClick={() => {
            close(null)
          }}
        >
          {intl.formatMessage(copy?.cancel || reviewMessages.changeModalCancel)}
        </Button>,
        <Button
          key="confirm_edit"
          id="confirm_edit"
          type="primary"
          onClick={() => {
            close(true)
          }}
        >
          {intl.formatMessage(
            copy?.continue || reviewMessages.changeModalContinue
          )}
        </Button>
      ]}
      handleClose={() => close(null)}
      responsive={false}
      show={true}
      title={intl.formatMessage(copy?.title || reviewMessages.changeModalTitle)}
    >
      <Stack>
        <Text color="grey500" element="p" variant="reg16">
          {intl.formatMessage(
            copy?.description || reviewMessages.changeModalDescription
          )}
        </Text>
      </Stack>
    </ResponsiveModal>
  )
}

function AcceptActionModal({
  copy,
  close,
  action
}: {
  copy: {
    onCancel: MessageDescriptor
    onConfirm: MessageDescriptor
    title: MessageDescriptor
    description: MessageDescriptor
    eventLabel: MessageDescriptor
  }
  close: (result: boolean | null) => void
  action: string
}) {
  const intl = useIntl()
  // @TODO: Revisit this. There must be a better way to have the event name as part of string.
  const eventName = intl.formatMessage(copy.eventLabel).toLocaleLowerCase()

  return (
    <ResponsiveModal
      autoHeight
      show
      showHeaderBorder
      actions={[
        <Button
          key={'cancel_' + action}
          id={'cancel_' + action}
          type="tertiary"
          onClick={() => {
            close(null)
          }}
        >
          {intl.formatMessage(copy.onCancel)}
        </Button>,
        <Button
          key={'confirm_' + action}
          id={'confirm_' + action}
          type="primary"
          onClick={() => {
            close(true)
          }}
        >
          {intl.formatMessage(copy.onConfirm)}
        </Button>
      ]}
      handleClose={() => close(null)}
      title={intl.formatMessage(
        copy.title,
        // @TODO: Consider whether every formatted message should have access to global variables
        // currently it seems we are arbitrarily deciding which ones do.
        { event: eventName }
      )}
    >
      <Stack>
        <Text color="grey500" element="p" variant="reg16">
          {intl.formatMessage(copy.description)}
        </Text>
      </Stack>
    </ResponsiveModal>
  )
}

type ReviewActionProps = React.ComponentProps<typeof ReviewActionComponent>
type ConfirmationCopy = React.ComponentProps<typeof AcceptActionModal>['copy']

// Keep dialog state below the form so opening or cancelling a confirmation
// doesn't revalidate and render the entire declaration.
function ConfirmActions({
  action,
  eventLabel,
  messages,
  onConfirm,
  ...props
}: ReviewActionProps & {
  action: 'Declare' | 'Validate' | 'Register'
  eventLabel: MessageDescriptor
  messages: { modal: Omit<ConfirmationCopy, 'eventLabel'> | undefined }
}) {
  const [modal, openModal] = useModal()

  async function confirmAction() {
    const copy = messages.modal
    if (!copy || modal) {
      return
    }

    const confirmed = await openModal<boolean | null>((close) => (
      <AcceptActionModal
        action={action}
        close={close}
        copy={{ ...copy, eventLabel }}
      />
    ))
    if (confirmed) {
      onConfirm?.()
    }
  }

  return (
    <>
      <ReviewActionComponent
        {...props}
        messages={messages}
        onConfirm={onConfirm ? confirmAction : undefined}
      />
      {modal}
    </>
  )
}

export const REJECT_ACTIONS = {
  ARCHIVE: 'ARCHIVE',
  SEND_FOR_UPDATE: 'SEND_FOR_UPDATE'
} as const

export interface RejectionState {
  rejectAction: keyof typeof REJECT_ACTIONS
  message: string
  isDuplicate: boolean
}

function RejectActionModal({
  close
}: {
  close: (result: RejectionState | null) => void
}) {
  const [state, setState] = useState<RejectionState>({
    rejectAction: REJECT_ACTIONS.ARCHIVE,
    message: '',
    isDuplicate: false
  })

  const intl = useIntl()
  return (
    <ResponsiveModal
      showHeaderBorder
      actions={[
        <Button
          key="cancel_reject"
          id="cancel_reject"
          type="tertiary"
          onClick={() => {
            close(null)
          }}
        >
          {intl.formatMessage(reviewMessages.rejectModalCancel)}
        </Button>,
        <Button
          key="confirm_reject_with_archive"
          disabled={!state.message}
          id="confirm_reject_with_archive"
          type="secondaryNegative"
          onClick={() => {
            close({
              ...state,
              rejectAction: REJECT_ACTIONS.ARCHIVE
            })
          }}
        >
          {intl.formatMessage(reviewMessages.rejectModalArchive)}
        </Button>,
        <Button
          key="confirm_reject_with_update"
          disabled={!state.message || state.isDuplicate}
          id="confirm_reject_with_update"
          type="negative"
          onClick={() => {
            close({
              ...state,
              rejectAction: REJECT_ACTIONS.SEND_FOR_UPDATE
            })
          }}
        >
          {intl.formatMessage(reviewMessages.rejectModalSendForUpdate)}
        </Button>
      ]}
      contentHeight={270}
      handleClose={() => close(null)}
      id="reject-modal"
      show={true}
      title={intl.formatMessage(reviewMessages.rejectModalTitle)}
      width={918}
    >
      <Stack alignItems="left" direction="column">
        <Text color="grey500" element="p" variant="reg16">
          {intl.formatMessage(reviewMessages.rejectModalDescription)}
        </Text>
        <TextArea
          data-testid="reject-reason"
          required={true}
          value={state.message}
          onChange={(e) =>
            setState((prev) => ({ ...prev, message: e.target.value }))
          }
        />
        <Checkbox
          label={intl.formatMessage(reviewMessages.rejectModalMarkAsDuplicate)}
          name={'markDuplicate'}
          selected={state.isDuplicate}
          value={''}
          onChange={() =>
            setState((prev) => ({ ...prev, isDuplicate: !prev.isDuplicate }))
          }
        />
      </Stack>
    </ResponsiveModal>
  )
}

export interface EscalationState {
  escalationRole:
    | 'CID_OFFICER'
    | 'COMMISSIONER_CIVIL_REGISTRATION_OFFICER'
    | 'SENIOR_REGISTRATION_OFFICER'
    | 'LEGAL_OFFICER'
  comment: string
}

export const ESCALATION_OPTIONS_BY_ROLE = {
  REGISTRATION_OFFICER: [
    {
      value: 'SENIOR_REGISTRATION_OFFICER' as const,
      label: 'Senior Registration Officer'
    }
  ],
  COMMISSIONER_CIVIL_REGISTRATION_OFFICER: [
    {
      value: 'SENIOR_REGISTRATION_OFFICER' as const,
      label: 'Senior Registration Officer'
    }
  ],
  SENIOR_REGISTRATION_OFFICER: [
    { value: 'LEGAL_OFFICER' as const, label: 'Legal Officer' },
    { value: 'CID_OFFICER' as const, label: 'CID Officer' }
  ],
  CID_OFFICER: [{ value: 'LEGAL_OFFICER' as const, label: 'Legal Officer' }],
  LEGAL_OFFICER: [{ value: 'CID_OFFICER' as const, label: 'CID Officer' }]
}

function EscalateActionModal({
  close,
  currentUserRole
}: {
  close: (result: EscalationState | null) => void
  currentUserRole?: keyof typeof ESCALATION_OPTIONS_BY_ROLE
}) {
  const escalationOptions = currentUserRole
    ? (ESCALATION_OPTIONS_BY_ROLE[currentUserRole] ?? [])
    : []

  const [state, setState] = useState<EscalationState>({
    escalationRole: escalationOptions[0]?.value ?? 'CID_OFFICER',
    comment: ''
  })
  const intl = useIntl()

  return (
    <ResponsiveModal
      showHeaderBorder
      autoHeight
      width={600}
      show={true}
      id="escalate-modal"
      title={intl.formatMessage(EscalatereviewMessages.escalateModalTitle)}
      handleClose={() => close(null)}
      actions={[
        <Button
          key="cancel_escalate"
          id="cancel_escalate"
          type="tertiary"
          onClick={() => close(null)}
        >
          {intl.formatMessage(EscalatereviewMessages.escalateModalCancel)}
        </Button>,
        <Button
          key="confirm_escalate"
          id="confirm_escalate"
          type="primary"
          disabled={!state.comment}
          style={{
            background: '#B45309',
            borderColor: '#B45309',
            color: '#FFF'
          }}
          onClick={() => close(state)}
        >
          {intl.formatMessage(EscalatereviewMessages.escalateModalButton)}
        </Button>
      ]}
    >
      <Stack alignItems="left" direction="column" gap={16}>
        <Text color="grey500" element="p" variant="reg16">
          {intl.formatMessage(EscalatereviewMessages.escalateModalDescription)}
        </Text>
        <Stack direction="column" gap={8}>
          <Text element="p" variant="bold14">
            {intl.formatMessage(EscalatereviewMessages.escalateModalRole)}
          </Text>

          <select
            id="escalate-role-select"
            name="escalationRole"
            value={state.escalationRole}
            onChange={(e) =>
              setState((prev) => ({
                ...prev,
                escalationRole: e.target
                  .value as EscalationState['escalationRole']
              }))
            }
            style={{
              width: '100%',
              padding: '12px 14px',
              borderRadius: '8px',
              border: '1px solid #D6D9E0',
              fontSize: '16px',
              background: '#FFF',
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            {escalationOptions.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Stack>

        <TextArea
          rows={5}
          data-testid="escalate-comment"
          required={true}
          value={state.comment}
          placeholder={intl.formatMessage(
            EscalatereviewMessages.escalateModalPlaceholder
          )}
          onChange={(e) =>
            setState((prev) => ({ ...prev, comment: e.target.value }))
          }
        />
      </Stack>
    </ResponsiveModal>
  )
}

function ApproveEscalationActionModal({
  close
}: {
  close: (result: { comment: string } | null) => void
}) {
  const [comment, setComment] = useState('')
  const intl = useIntl()

  return (
    <ResponsiveModal
      showHeaderBorder
      autoHeight
      width={600}
      show={true}
      id="approve-escalation-modal"
      title="Submit Comment"
      handleClose={() => close(null)}
      actions={[
        <Button
          key="cancel_approve_escalation"
          id="cancel_approve_escalation"
          type="tertiary"
          onClick={() => close(null)}
        >
          Cancel
        </Button>,

        <Button
          key="confirm_approve_escalation"
          id="confirm_approve_escalation"
          type="primary"
          disabled={!comment.trim()}
          onClick={() =>
            close({
              comment
            })
          }
        >
          Submit
        </Button>
      ]}
    >
      <Stack alignItems="left" direction="column" gap={16}>
        <Text color="grey500" element="p" variant="reg16">
          Add comment
        </Text>

        <TextArea
          rows={5}
          required={true}
          value={comment}
          placeholder="Enter comment"
          onChange={(e) => setComment(e.target.value)}
        />
      </Stack>
    </ResponsiveModal>
  )
}

export const Review = {
  Body: withSuspense(ReviewComponent),
  Actions: ReviewActionComponent,
  ConfirmActions,
  EditModal,
  ActionModal: {
    Accept: AcceptActionModal,
    Reject: RejectActionModal,
    Escalate: EscalateActionModal,
    Approval: ApproveEscalationActionModal
  }
}
