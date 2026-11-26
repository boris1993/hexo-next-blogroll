'use strict';

import { attachDatabasePool } from '@vercel/functions';
import { createApplication } from '../core/application.js';
import { readAsset } from '../assets.js';
import { vercelHandler } from '../vercel/handler.js';

export default { fetch: vercelHandler(process.env, () => createApplication(process.env, { readAsset, onPool: attachDatabasePool })) };
