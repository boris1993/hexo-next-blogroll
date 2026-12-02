'use strict';

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './core/database/d1-schema.js',
  out: './drizzle/d1',
});
