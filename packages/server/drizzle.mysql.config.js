'use strict';

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'mysql',
  schema: './core/database/mysql-schema.js',
  out: './drizzle/mysql',
});
