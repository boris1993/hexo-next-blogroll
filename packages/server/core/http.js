'use strict';

export class HttpError extends Error {
  constructor(status, code, message, field) {
    super(message);
    Object.assign(this, { status, code, field });
  }
}

export function invalidField(field, message) {
  return new HttpError(400, 'INVALID_FIELD', message, field);
}

export async function readJson(request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send a JSON request body.');
  const maxBytes = 32768;
  const oversized = () => new HttpError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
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
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  } finally {
    reader?.releaseLock();
  }
}

export function errorResponse(error) {
  if (!(error instanceof HttpError)) error = new HttpError(500, 'INTERNAL_ERROR', 'Internal server error.');
  const { status, code, message, field } = error;
  return Response.json({ error: { code, message, field } }, { status });
}
