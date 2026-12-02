'use strict';

import { attachDatabasePool } from '@vercel/functions';
import { createApplication } from '../core/application.js';
import { createAssetReader } from '../assets.js';
import { vercelHandler } from './handler.js';

const readAsset = createAssetReader(new URL('./dist/', import.meta.url));

export const config = { maxDuration: 60 };
export default { fetch: vercelHandler(process.env, () => createApplication(process.env, { readAsset, onPool: attachDatabasePool })) };
