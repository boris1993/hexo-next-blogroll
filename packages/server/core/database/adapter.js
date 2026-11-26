'use strict';

import mysql from 'mysql2/promise';
import pg from 'pg';

export function openDatabase({ dialect, options }, { hyperdrive = false, onPool } = {}) {
  const isMysql = dialect === 'mysql';
  const pool = isMysql
    ? mysql.createPool({
      ...options, timezone: 'Z', charset: 'utf8mb4', connectionLimit: 5, supportBigNumbers: true, disableEval: hyperdrive,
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
        if (hyperdrive) {
          // The proxy supports the text protocol. Hex literals keep arbitrary
          // strings and bytes independent of the origin's SQL escaping mode.
          const values = params.map(value => typeof value === 'string'
            ? mysql.raw(`CONVERT(X'${Buffer.from(value).toString('hex')}' USING utf8mb4)`)
            : value);
          const [rows] = await connection.query(sql, values);
          return rows;
        }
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
      if (isMysql && !hyperdrive) {
        await query("SET SESSION time_zone = '+00:00', sql_mode = CONCAT_WS(',', NULLIF(@@sql_mode, ''), 'STRICT_ALL_TABLES')");
      }
      return await work({ dialect, query });
    } finally {
      connection.release();
    }
  }
  return {
    dialect,
    withConnection,
    transaction: work => withConnection(async db => {
      await db.query('BEGIN');
      try {
        const result = await work(db);
        await db.query('COMMIT');
        return result;
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      }
    }),
    query: (sql, params) => withConnection(db => db.query(sql, params)),
    close: () => pool.end(),
  };
}
