'use strict';

const engines = { mysql: 'MYSQL', postgres: 'PG' };
const fields = { HOST: 'host', PORT: 'port', USER: 'user', PASSWORD: 'password', SCHEMA: 'database', DATABASE: 'database' };

export function databaseConfig(env) {
  let dialect;
  const options = {};

  function select(engine) {
    if (dialect && dialect !== engine) throw new Error('Conflicting database engines');
    dialect = engine;
  }

  function assign(field, value) {
    if (field === 'port') {
      value = Number(value);
      if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error('Invalid database port');
    }
    if (field in options && options[field] !== value) throw new Error(`Conflicting database ${field}`);
    options[field] = value;
  }

  if (env.DATABASE_URL) {
    const url = URL.parse(env.DATABASE_URL);
    if (!url) throw new Error('Invalid database URL');
    const engine = url.protocol.replace(':', '').replace(/^postgresql$/, 'postgres');
    if (!Object.hasOwn(engines, engine)) throw new Error('Unsupported database engine');
    select(engine);
    if (url.hash) throw new Error('Unexpected database URL fragment');
    for (const [name, value] of url.searchParams) {
      if (name !== 'sslmode' || !['require', 'verify-full'].includes(value)) {
        throw new Error('Unsupported database URL option');
      }
      options.ssl = engine === 'mysql' ? { rejectUnauthorized: true, verifyIdentity: true } : { rejectUnauthorized: true };
    }
    assign('host', url.hostname.replace(/^\[|\]$/g, ''));
    if (url.port) assign('port', url.port);
    if (url.username) assign('user', decodeURIComponent(url.username));
    if (url.password) assign('password', decodeURIComponent(url.password));
    if (url.pathname.length > 1) assign('database', decodeURIComponent(url.pathname.slice(1)));
  }

  for (const [engine, prefix] of Object.entries(engines)) {
    for (const [key, field] of Object.entries(fields)) {
      for (const name of [`${prefix}_${key}`, `${prefix}_DB_${key}`]) {
        if (env[name] === undefined) continue;
        select(engine);
        assign(field, env[name]);
      }
    }
  }
  if (!options.host || !options.database || !options.user) throw new Error('Database host, schema and user are required');
  return { dialect, options };
}
