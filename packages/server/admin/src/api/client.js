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
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error?.message);
    error.code = body.error?.code;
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

export async function passkey(name) {
  const registering = name !== undefined;
  const path = registering ? passkeys : '/api/v1/login/passkey';
  const { flowId, publicKey } = await request(path + '/options', 'POST', {});
  let credential;
  try {
    const prompt = registering ? startRegistration : startAuthentication;
    credential = await prompt({ optionsJSON: publicKey });
  } catch (cause) {
    throw Object.assign(new Error('Passkey operation failed', { cause }), { code: 'passkeyError' });
  }
  return registering
    ? request(path, 'POST', { flowId, name, credential })
    : request('/api/v1/login', 'POST', { method: 'passkey', flowId, credential });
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
