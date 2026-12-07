'use strict';

export const noContent = () => new Response(null, { status: 204 });

export class HttpError extends Error {
  constructor(status, code, message, field, params, line) {
    super(message);
    Object.assign(this, { status, code, field, params, line });
  }
}

export function validateTransport(url, env, localPeer = true) {
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && env.NODE_ENV !== 'production' && loopback && localPeer)) {
    throw new HttpError(403, 'ORIGIN_DENIED', 'Use HTTPS to access this service.');
  }
}

export function invalidField(field, code, message, params, line) {
  return new HttpError(400, code, message, field, params, line);
}

export function requiredText(field, value) {
  if (value == null || value === '') throw invalidField(field, 'REQUIRED', 'This field is required.');
  if (typeof value !== 'string') throw invalidField(field, 'INVALID_TYPE', 'Enter text.');
  if (value.includes('\0') || !value.isWellFormed()) throw invalidField(field, 'INVALID_UNICODE', 'Enter valid Unicode text.');
  return value;
}

export async function readJson(request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send a JSON request body.');
  const maxBytes = 32768;
  const oversized = () => new HttpError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.', undefined, { max: maxBytes });
  if (Number(request.headers.get('content-length')) > maxBytes) throw oversized();
  const reader = request.body?.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (reader) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw oversized();
      chunks.push(value);
    }
    const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidField('body', 'INVALID_TYPE', 'Send a JSON object.');
    return body;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  } finally {
    reader?.releaseLock();
  }
}

export function errorResponse(error, headers) {
  if (!(error instanceof HttpError)) error = new HttpError(500, 'INTERNAL_ERROR', 'Internal server error.');
  const { status, code, message, field, line, params } = error;
  return Response.json({ error: { code, message, field, line, params } }, { status, headers });
}

export function databaseUnavailableResponse(request) {
  const response = errorResponse(new HttpError(503, 'DATABASE_UNAVAILABLE', 'The database is unavailable. Check the deployment migration status and try again.'));
  if (new URL(request.url).pathname === '/api/v1/submit') response.headers.set('access-control-allow-origin', '*');
  response.headers.set('cache-control', 'no-store');
  return response;
}
