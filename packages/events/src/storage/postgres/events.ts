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
import { logger } from '@opencrvs/commons'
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

function createEventsPool(connectionString: string) {
  const pgPool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 30000
  })

  // node-postgres emits 'error' on the pool when an idle client's connection is
  // dropped (e.g. ECONNRESET, Postgres restart). Without a listener Node treats it
  // as an uncaught exception and the whole Events process exits. The broken client
  // is already removed from the pool, so logging is enough here.
  pgPool.on('error', (err) => {
    logger.error({
      message: 'Idle PostgreSQL client error',
      error: err.message,
      stack: err.stack
    })
  })

  return pgPool
}

export const getPool = (connectionString = env.EVENTS_POSTGRES_URL) => {
  if (!pool) {
    pool = createEventsPool(connectionString)
  }

  return pool
}

export function getClient() {
  if (!db) {
    const dialect = new PostgresDialect({
      pool: getPool(),
      cursor: Cursor
    })

    db = new Kysely<Schema>({
      dialect,
      // We considered adding 'maintainNestedObjectKeys: true' option to CamelCasePlugin,
      // but it causes issues when creating SQL queries which use e.g. json_agg() or to_jsonb() to aggregate results.
      plugins: [new CamelCasePlugin()]
    })
  }

  return db.withSchema('app')
}

export function resetServer() {
  db = undefined
  pool = undefined
}

export async function ensureConnection() {
  const client = getClient()
  return client.selectFrom('events').limit(1).execute()
}
