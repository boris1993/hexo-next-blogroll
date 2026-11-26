'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { passkeyOptions } from '../../core/admin/passkeys.js';
import { adminRoutes } from '../../core/admin/routes.js';

test('WebAuthn requires a hostname and admin mutations require a configured secure origin', async () => {
  for (const origin of ['http://127.0.0.1:3000', 'https://192.0.2.1', 'http://[::1]:3000']) {
    await assert.rejects(passkeyOptions({ origin }, true), { status: 503, code: 'PASSKEY_UNAVAILABLE' });
  }
  for (const origin of ['http://owner.example', 'https://owner.example/path', 'https://name:pw@owner.example']) {
    assert.throws(() => adminRoutes({}, { ADMIN_ORIGIN: origin }));
  }
  const pending = adminRoutes({}, {});
  await assert.rejects(pending(new Request('https://owner.example/api/v1/login', { method: 'POST' }), '/api/v1/login'), { status: 403 });
});
