'use strict';

import mysql from 'mysql2/promise';
import pg from 'pg';
import { drizzle as mysqlDrizzle } from 'drizzle-orm/mysql2';
import { drizzle as postgresDrizzle } from 'drizzle-orm/node-postgres';
import * as mysqlSchema from './mysql-schema.js';
import * as postgresSchema from './postgres-schema.js';

export function openDatabase({ dialect, options }, { onPool } = {}) {
  const isMysql = dialect === 'mysql';
  const schema = isMysql ? mysqlSchema : postgresSchema;
  const pool = isMysql
    ? mysql.createPool({
      ...options, timezone: 'Z', charset: 'utf8mb4',
      connectionLimit: 5, supportBigNumbers: true,
      ...(onPool ? { maxIdle: 4, idleTimeout: 1000 } : {}),
    })
    : new pg.Pool({
      port: 5432, ssl: false, ...options,
      password: () => options.password ?? '',
      client_encoding: 'UTF8', sslnegotiation: 'postgres',
      max: 5, options: '-c timezone=UTC', ...(onPool ? { idleTimeoutMillis: 1000 } : {}),
    });

  onPool?.(isMysql ? pool.pool : pool);
  if (!isMysql) pool.on('error', () => console.error('PostgreSQL discarded an idle database connection'));

  async function withConnection(work) {
    const connection = isMysql ? await pool.getConnection() : await pool.connect();
    async function query(sql, params = []) {
      if (isMysql) {
        const [rows] = params.length ? await connection.execute(sql, params) : await connection.query(sql);
        return rows;
      }
      // Queries use ? exclusively for bound parameters.
      let index = 0;
      const statement = sql.replaceAll('?', () => `$${++index}`);
      const { rows } = await connection.query(statement, params);
      return rows;
    }
    try {
      if (isMysql) {
        // Drizzle's mysql2 driver uses client-side escaping for query parameters.
        // Keep MySQL's escape rules in sync even when the server default differs.
        await query(`SET SESSION time_zone = '+00:00', sql_mode = CONCAT_WS(',',
          NULLIF(TRIM(BOTH ',' FROM REPLACE(CONCAT(',', @@sql_mode, ','), ',NO_BACKSLASH_ESCAPES,', ',')), ''),
          'STRICT_ALL_TABLES')`);
      }
      const orm = isMysql
        ? mysqlDrizzle({ client: connection })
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
