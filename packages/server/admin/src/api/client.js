'use strict';

import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

export async function request(path, method = 'GET', data) {
  const options = { method, credentials: 'same-origin' };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch(path, options);
  if (response.status === 204) return;
  const body = await response.json().catch(error => {
    if (response.ok) throw error;
  });
  if (!response.ok) {
    const { code, message, field, line, params } = body?.error ?? {};
    const error = Object.assign(new Error(typeof message === 'string' ? message : 'Request failed'), {
      status: response.status, code, field, line, params,
    });
    if (error.code === 'UNAUTHENTICATED' && path.startsWith('/api/admin/')) {
      window.location.replace('/admin/login');
    }
    throw error;
  }
  return body;
}

export const settings = '/api/admin/v1/settings';
export const session = '/api/admin/v1/session';
export const totp = '/api/admin/v1/totp';
export const passkeys = '/api/admin/v1/passkeys';
export const webhooks = '/api/admin/v1/webhooks';
export const webhookStatus = webhooks + '/status';

async function passkeyCredential(path, prompt) {
  const { flowId, publicKey } = await request(path + '/options', 'POST', {});
  try {
    const credential = await prompt({ optionsJSON: publicKey });
    return { flowId, credential };
  } catch (cause) {
    throw Object.assign(new Error('Passkey operation failed', { cause }), { code: 'passkeyError' });
  }
}

export async function registerPasskey(locale) {
  const credential = await passkeyCredential(passkeys, startRegistration);
  return request(passkeys, 'POST', { ...credential, locale });
}

export async function passkey() {
  const credential = await passkeyCredential('/api/v1/login/passkey', startAuthentication);
  return request('/api/v1/login', 'POST', { ...credential, method: 'passkey' });
}

export function moderate(operation, ids, bulk) {
  const site = '/api/admin/v1/site';
  if (!bulk) {
    return operation === 'delete'
      ? request(site + '/' + ids[0], 'DELETE')
      : request(site + '/' + operation + '/' + ids[0], 'PATCH');
  }
  if (operation === 'delete') {
    const query = new URLSearchParams(ids.map(id => ['ids', id]));
    return request(site + '?' + query, 'DELETE');
  }
  return request(site + '/' + operation, operation === 'approve' ? 'POST' : 'PATCH', { ids });
}
