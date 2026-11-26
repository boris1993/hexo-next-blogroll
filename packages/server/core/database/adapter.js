'use strict';

import mysql from 'mysql2/promise';
import pg from 'pg';
import { drizzle as mysqlDrizzle } from 'drizzle-orm/mysql2';
import { drizzle as postgresDrizzle } from 'drizzle-orm/node-postgres';
import * as mysqlSchema from './mysql-schema.js';
import * as postgresSchema from './postgres-schema.js';

// mysql2's text protocol interpolates string parameters using the server's
// escaping mode. Hex encoding also works with NO_BACKSLASH_ESCAPES.
function formatMysql(statement, params = [], timezone) {
  const values = params.map(value => typeof value === 'string'
    ? mysql.raw(`CONVERT(X'${Buffer.from(value).toString('hex')}' USING utf8mb4)`)
    : value);
  return mysql.format(statement, values, true, timezone);
}

export function openDatabase({ dialect, options }, { hyperdrive = false, onPool } = {}) {
  const isMysql = dialect === 'mysql';
  const schema = isMysql ? mysqlSchema : postgresSchema;
  const pool = isMysql
    ? mysql.createPool({
      ...options, queryFormat: formatMysql, timezone: 'Z', charset: 'utf8mb4',
      connectionLimit: 5, supportBigNumbers: true, disableEval: hyperdrive,
      ...(onPool ? { maxIdle: 4, idleTimeout: 1000 } : {}),
    })
    : new pg.Pool({
      port: 5432, ssl: false, ...options,
      password: () => options.password ?? '',
      client_encoding: 'UTF8', sslnegotiation: 'postgres',
      max: 5, ...(onPool ? { idleTimeoutMillis: 1000 } : {}), ...(hyperdrive ? {} : { options: '-c timezone=UTC' }),
    });

  onPool?.(isMysql ? pool.pool : pool);
  if (!isMysql) pool.on('error', () => console.error('PostgreSQL discarded an idle database connection'));

  async function withConnection(work) {
    const connection = isMysql ? await pool.getConnection() : await pool.connect();
    async function query(sql, params = []) {
      if (isMysql) {
        const [rows] = params.length && !hyperdrive ? await connection.execute(sql, params) : await connection.query(sql, params);
        return rows;
      }
      // Queries use ? exclusively for bound parameters.
      let index = 0;
      const statement = sql.replaceAll('?', () => `$${++index}`);
      const { rows } = await connection.query(statement, params);
      return rows;
    }
    try {
      if (isMysql && !hyperdrive) {
        await query("SET SESSION time_zone = '+00:00', sql_mode = CONCAT_WS(',', NULLIF(@@sql_mode, ''), 'STRICT_ALL_TABLES')");
      }
      // Hyperdrive's MySQL proxy only supports the text protocol, including
      // for Drizzle APIs that normally use mysql2.execute().
      const queryText = isMysql && hyperdrive ? connection.query.bind(connection) : null;
      const orm = isMysql
        ? mysqlDrizzle({ client: queryText ? { query: queryText, execute: queryText } : connection })
        : postgresDrizzle({ client: connection });
      return await work({ dialect, schema, orm, connection, query });
    } finally {
      connection.release();
    }
  }
  return {
    dialect,
    withConnection,
    transaction: work => withConnection(db =>
      db.orm.transaction(orm => work({ ...db, orm }))),
    query: (sql, params) => withConnection(db => db.query(sql, params)),
    close: () => pool.end(),
  };
}
