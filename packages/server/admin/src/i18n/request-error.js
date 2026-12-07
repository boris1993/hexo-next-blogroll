'use strict';

const fieldLabels = {
  body: 'validationBody',
  currentPassword: 'currentPassword',
  faviconUrl: 'favicon',
  ids: 'validationIds',
  limit: 'pageSize',
  locale: 'language',
  method: 'validationMethod',
  name: 'validationName',
  newPassword: 'newPassword',
  page: 'validationPage',
  password: 'password',
  q: 'search',
  recoveryCode: 'recoveryCode',
  siteDescription: 'validationSiteDescription',
  siteName: 'validationSiteName',
  siteUrl: 'validationSiteUrl',
  source: 'importSource',
  status: 'status',
  totpCode: 'totpCode',
  url: 'webhookUrl',
  username: 'username',
  webhooksEnabled: 'webhooksEnabled',
};

const validation = {
  REQUIRED: [],
  INVALID_TYPE: [],
  INVALID_UNICODE: [],
  LINE_BREAK: [],
  INVALID_FORMAT: [],
  INVALID_HTTPS_URL: [],
  INVALID_WEBHOOK_URL: [],
  TOO_SHORT: ['min'],
  TOO_LONG: ['max'],
  TOO_MANY_BYTES: ['max'],
  TOO_MANY_COLUMNS: ['max'],
  OUT_OF_RANGE: ['min', 'max'],
  PAYLOAD_TOO_LARGE: ['max'],
};

const messages = new Set([
  'DATABASE_UNAVAILABLE', 'INVALID_CREDENTIALS', 'INVALID_FLOW', 'INVALID_JSON',
  'INVALID_LINKGRID', 'INVALID_TOTP', 'NETWORK_ERROR', 'NO_WEBHOOKS', 'ORIGIN_DENIED',
  'PASSKEY_EXISTS', 'PASSKEY_UNAVAILABLE', 'RATE_LIMITED', 'SITE_DELETED', 'TIMEOUT',
  'TOTP_ALREADY_ENABLED', 'TOTP_DISABLED', 'UNAUTHENTICATED', 'UNSUPPORTED_MEDIA_TYPE',
  'WEBHOOKS_DISABLED', 'copyManually', 'passkeyError', 'showAndCopyManually',
]);

export function formatRequestError(t, error, { fallback = 'requestError', nameLabel, notFound } = {}) {
  const { code, field, line, params, status } = error ?? {};
  if (typeof code !== 'string') return t(fallback);
  if (code === 'NOT_FOUND' && notFound) return t(notFound);
  if (code === 'HTTP_ERROR' && Number.isInteger(status)) return t(code, { status });

  let reason;
  if (Object.hasOwn(validation, code)) {
    const keys = validation[code];
    if (keys.some(key => !Number.isSafeInteger(params?.[key]))) return t(fallback);
    const limits = Object.fromEntries(keys.map(key => [key, params[key]]));
    reason = t(code, limits);
  } else if (messages.has(code)) {
    reason = t(code);
  } else {
    return t(fallback);
  }

  if (typeof field === 'string' && Object.hasOwn(fieldLabels, field)) {
    const label = field === 'name' && nameLabel ? nameLabel : fieldLabels[field];
    reason = t('validationWithField', { field: t(label), reason });
  }
  return Number.isSafeInteger(line) && line > 0 ? t('validationOnLine', { line, reason }) : reason;
}
