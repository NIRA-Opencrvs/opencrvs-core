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
import { storage } from '@opencrvs/client/src/storage'
import { FetchUserQuery, HumanName } from '@client/utils/gateway'
import { LANG_EN } from './constants'
import { useSelector } from 'react-redux'
import { IStoreState } from '@client/store'
import { ITokenPayload } from '@opencrvs/commons/client'

export const USER_DETAILS = 'USER_DETAILS'

export type UserDetails = NonNullable<FetchUserQuery['getUser']>

export function getUserLocation(userDetails: UserDetails) {
  if (!userDetails.primaryOffice) {
    throw Error('The user has no primary office')
  }

  return userDetails.primaryOffice
}

export async function storeUserDetails(userDetails: UserDetails) {
  storage.setItem(USER_DETAILS, JSON.stringify(userDetails))
}
export async function removeUserDetails() {
  return storage.removeItem(USER_DETAILS)
}

export function getIndividualNameObj(
  individualNameArr: Array<HumanName | null>,
  language: string
) {
  return (
    individualNameArr.find((name: HumanName | null) => {
      return name && name.use === language ? true : false
    }) || individualNameArr[0]
  )
}
interface NameFields {
  use?: string | null
  firstNames?: string | null
  middleName?: string | null
  familyName?: string | null
}

export function formatUserName(
  names: ReadonlyArray<NameFields | null> | null | undefined,
  language: string = LANG_EN
): string {
  if (!names || names.length === 0) {
    return ''
  }

  const nameObj =
    names.find((name) => Boolean(name) && name?.use === language) ??
    names.find((name) => Boolean(name))

  if (!nameObj) {
    return ''
  }

  return [nameObj.familyName, nameObj.firstNames, nameObj.middleName]
    .filter(Boolean)
    .join(' ')
    .trim()
}

export function getUserName(userDetails: UserDetails | null) {
  return formatUserName(userDetails?.name)
}

export function useAuthentication() {
  return useSelector<IStoreState, ITokenPayload | null>(
    (state) => state.profile.tokenPayload
  )
}

export function useUserName() {
  return useSelector<IStoreState, string>((state) => {
    const { userDetails } = state.profile
    return getUserName(userDetails)
  })
}
