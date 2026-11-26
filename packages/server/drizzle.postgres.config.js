'use strict';

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './core/database/postgres-schema.js',
  out: './drizzle/postgres',
});
