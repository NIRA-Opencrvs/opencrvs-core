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

import { CamelCasePlugin, Kysely, PostgresDialect } from 'kysely'
import { Pool, types } from 'pg'
import { Settings, DateTime } from 'luxon'
import Cursor from 'pg-cursor'
import { env } from '@events/environment'
import Schema from './events/schema/Database'

// Override timestamptz to return ISO 8601 strings instead of Date objects
//       `pg`: 2025-06-16 12:55:51.507+00 -- postgres limits the precision to xxx milliseconds.
// `ISO 8601`: 2025-06-16T12:55:51.507Z
//                                 ^^^ (We set Z for UTC timezone)
Settings.defaultZone = 'utc'
types.setTypeParser(types.builtins.TIMESTAMPTZ, (str) =>
  DateTime.fromSQL(str).toISO()
)

let db: Kysely<Schema> | undefined
let pool: Pool | undefined
let poolConnectionString: string | undefined

const REINDEX_STATEMENT_TIMEOUT_MS = 3 * 60 * 60 * 1000

function createEventsPool(
  connectionString: string,
  statementTimeout: number,
  max = 10
) {
  return new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: statementTimeout
  })
}

function createKyselyClient(pgPool: Pool) {
  const dialect = new PostgresDialect({
    pool: pgPool,
    cursor: Cursor
  })

  return new Kysely<Schema>({
    dialect,
    // We considered adding 'maintainNestedObjectKeys: true' option to CamelCasePlugin,
    // but it causes issues when creating SQL queries which use e.g. json_agg() or to_jsonb() to aggregate results.
    plugins: [new CamelCasePlugin()]
  })
}

export const getPool = (connectionString = env.EVENTS_POSTGRES_URL) => {
  if (!pool) {
    pool = createEventsPool(connectionString, 30000)
    poolConnectionString = connectionString
  }

  return pool
}

export function getClient() {
  if (!db) {
    db = createKyselyClient(getPool())
  }

  return db.withSchema('app')
}

export function createReindexClient() {
  // A non-zero value is required to override role-level timeouts in node-postgres.
  const reindexPool = createEventsPool(
    poolConnectionString ?? env.EVENTS_POSTGRES_URL,
    REINDEX_STATEMENT_TIMEOUT_MS,
    1
  )

  return createKyselyClient(reindexPool).withSchema('app')
}

export function resetServer() {
  db = undefined
  pool = undefined
  poolConnectionString = undefined
}

export async function ensureConnection() {
  const client = getClient()
  return client.selectFrom('events').limit(1).execute()
}
