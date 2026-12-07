'use strict';

import { createHash, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { argon2idAsync } from '@noble/hashes/argon2.js';
import { Secret, TOTP } from 'otpauth';
import { HttpError, invalidField, requiredText } from '../http.js';

export const invalidCredentials = () => new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid sign-in details.');
export const notFound = () => new HttpError(404, 'NOT_FOUND', 'Not found.');
export const invalidFlow = () => new HttpError(400, 'INVALID_FLOW', 'This verification request is invalid or expired.');
export const digest = data => createHash('sha256').update(data).digest();
export const opaque = () => randomBytes(32).toString('base64url');
export const recovery = () => randomBytes(20).toString('hex');
export const equal = (a, b) => timingSafeEqual(digest(a), digest(b));

export function textField(body, name, min, max, trim = false) {
  const value = requiredText(name, body?.[name]);
  const result = trim ? value.trim() : value;
  const length = [...result].length;
  if (!length) throw invalidField(name, 'REQUIRED', 'This field is required.');
  if (length < min) throw invalidField(name, 'TOO_SHORT', `Use at least ${min} characters.`, { min });
  if (length > max) throw invalidField(name, 'TOO_LONG', `Use at most ${max} characters.`, { max });
  return result;
}

export function newPassword(body, name) {
  const value = textField(body, name, 6, 128);
  if (/[\r\n]/.test(value)) throw invalidField(name, 'LINE_BREAK', 'Enter your password on a single line.');
  return value;
}

export function decodeId(value, length = 32) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value || (length && bytes.length !== length)) return null;
  return bytes;
}

const phcPrefix = '$argon2id$v=19$m=19456,t=2,p=1$';
const rawHash = (password, salt) => argon2idAsync(Buffer.from(password), salt, { m: 19456, t: 2, p: 1, dkLen: 32 });
const base64 = bytes => Buffer.from(bytes).toString('base64').replace(/=+$/, '');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return phcPrefix + base64(salt) + '$' + base64(await rawHash(password, salt));
}

export async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || !password.isWellFormed() || [...password].length > 128 || !encoded.startsWith(phcPrefix)) return false;
  const [salt, hash] = encoded.slice(phcPrefix.length).split('$').map(part => Buffer.from(part, 'base64'));
  return salt.length === 16 && hash?.length === 32 && timingSafeEqual(await rawHash(password, salt), hash);
}

export function encryptSecret(secret, key) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const encrypted = Buffer.concat([cipher.update(secret, 'ascii'), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), nonce, cipher.getAuthTag(), encrypted]);
}

export function decryptSecret(value, key) {
  if (value[0] !== 1) throw new Error('Unknown authenticator secret format');
  const cipher = createDecipheriv('aes-256-gcm', key, value.subarray(1, 13));
  cipher.setAuthTag(value.subarray(13, 29));
  return Buffer.concat([cipher.update(value.subarray(29)), cipher.final()]).toString('ascii');
}

export function newAuthenticator(username) {
  return new TOTP({ issuer: 'Blogroll', label: username, algorithm: 'SHA1', digits: 6, period: 30, secret: new Secret({ size: 20 }) });
}

export function verifyStep(ciphertext, token, now, last, key) {
  if (typeof token !== 'string' || !/^\d{6}$/.test(token)) return null;
  const otp = new TOTP({ secret: decryptSecret(ciphertext, key), algorithm: 'SHA1', digits: 6, period: 30 });
  const delta = otp.validate({ token, timestamp: now, window: 1 });
  const step = Math.floor(now / 30000) + delta;
  return delta !== null && step > last ? step : null;
}

export function cookieToken(request, name) {
  const values = (request.headers.get('cookie') ?? '').split(';').map(item => item.trim()).filter(item => item.startsWith(name + '='));
  if (values.length !== 1) return null;
  const token = values[0].slice(name.length + 1);
  return decodeId(token) ? digest(token) : null;
}

export function cookie(name, value, origin, maxAge) {
  const parts = [name + '=' + value, 'Path=/', 'HttpOnly', 'SameSite=Strict'];
  if (origin?.startsWith('https://')) parts.push('Secure');
  if (maxAge !== undefined) parts.push('Max-Age=' + maxAge);
  return parts.join('; ');
}
