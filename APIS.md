# HTTP API v1

The Hexo form, the generator and the admin portal use the contracts below.
Paths are relative to the origin serving the API.
See [AGENTS.md](AGENTS.md) for the project design and [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) for persistence and transactions.

## Wire conventions

| Caller            | Credentials                                | Scope                                          |
|-------------------|--------------------------------------------|------------------------------------------------|
| Visitor's browser | Turnstile token in the submit body         | Submit a site for review                       |
| Hexo build        | `Authorization: Bearer <shared secret>`    | Read the published list                        |
| Admin portal      | Same-origin session cookie issued at login | Manage sites, account settings and deployments |

Bodies and responses use UTF-8 JSON unless a route specifies an empty body.
Send `Content-Type: application/json` with JSON bodies.
A `204` has no body.
IDs in JSON are positive integers, except opaque authentication flow IDs and WebAuthn values.
Timestamps are UTC RFC 3339 strings. Request fields are required unless marked optional.

Request errors use a stable, specific `code` and a human-readable `message`. The optional `field` identifies the request field and `line` identifies a known, one-based import source line. Optional `params` carries numeric bounds. The admin portal and public form translate the code and interpolate these fields. They use a localized generic message for unknown errors.

```json
{
  "error": {
    "code": "TOO_LONG",
    "field": "siteDescription",
    "params": { "max": 100 },
    "message": "Use at most 100 characters."
  }
}
```

Field validation returns HTTP 400. `REQUIRED`, `INVALID_TYPE`, `INVALID_UNICODE`, `LINE_BREAK`, `INVALID_FORMAT`, `INVALID_HTTPS_URL` and `INVALID_WEBHOOK_URL` distinguish causes without requiring consumers to parse the message. `TOO_SHORT` sends `params.min`, and `TOO_LONG`, `TOO_MANY_BYTES` and `TOO_MANY_COLUMNS` send `params.max`. String length counts Unicode code points. `OUT_OF_RANGE` sends both `params.min` and `params.max`.

A request without valid authentication returns `401 UNAUTHENTICATED` where authentication is required.
A rejected admin origin returns `403 ORIGIN_DENIED`.
An unknown resource returns `404 NOT_FOUND`. Throttled requests return `429 RATE_LIMITED`.
Reject malformed JSON with `400 INVALID_JSON` and unsupported body types with `415 UNSUPPORTED_MEDIA_TYPE`.
JSON bodies over 32 KiB return `413 PAYLOAD_TOO_LARGE` with `params.max: 32768`.
Unexpected failures use `500 INTERNAL_ERROR`.
On Vercel and Cloudflare Workers, requests that need an unavailable or uninitialized database can return `503 DATABASE_UNAVAILABLE`.
Route-specific codes below use the same envelope.

Serve the admin portal and its API on the same origin.
Use an opaque, host-only `HttpOnly` session cookie with `Path=/`, `SameSite=Strict` and `Secure` in production.
Check the portal origin on browser requests that change admin state, including login.
Send `Cache-Control: no-store` on API responses.
The generator cache lives inside the service.

## Submission and generation

### `POST /api/v1/submit`

The NexT form can be hosted on a separate origin and sends JSON without browser credentials.
`OPTIONS /api/v1/submit` returns `204` and allows the `POST` method and the `Content-Type` header.
The preflight and every submit response include `Access-Control-Allow-Origin: *`.

```json
{
  "siteName": "Alice's blog",
  "siteDescription": "Notes on Hexo",
  "siteUrl": "https://EXAMPLE.com/zh",
  "faviconUrl": "https://example.com/favicon.ico",
  "turnstileToken": "<token from the widget>"
}
```

1. Require all five fields to be nonempty strings.
   Check the four raw site fields for line breaks before trimming or parsing, including CR, LF and Unicode line separators.
   Reject NUL and ill-formed Unicode. The Turnstile token accepts up to 2048 characters.
   Reject invalid input before contacting Cloudflare.
   Trim the site fields.
   After trimming, `siteName` accepts 1 to 20 Unicode code points and `siteDescription` accepts 1 to 100.
2. Require an absolute HTTPS URL with a `https://` prefix (scheme compared case-insensitively), a host and no credentials for each URL field.
   Validate locally with the WHATWG URL parser.
   Store `url.href`, including any path, query or fragment.
   Preserve path case.
   Never fetch either submitted URL. [Node.js URL API](https://nodejs.org/api/url.html#the-whatwg-url-api)
3. Call Siteverify with the server-side `TURNSTILE_SECRET_KEY` and the submitted token.
   Require a successful result with the widget action `blogroll_submit`.
   If Siteverify rejects the token or the action differs, return `400 INVALID_TURNSTILE`.
   Return `503 TURNSTILE_UNAVAILABLE` when a service, network or configuration failure prevents verification.
   Neither failure writes a row. [Cloudflare Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
4. Insert a pending site and return `201 {"status":"pending"}` after commit.
   A conflict on the same normalized site URL returns `409 SITE_URL_EXISTS`, including while the existing row is in the trash.
   A favicon can be shared by multiple sites.
   If the database rejects an oversized URL, return `400 TOO_MANY_BYTES` with `params.max: 2048` for that field. [URL storage limits](DATABASE_SCHEMA.md#sites)

Before sending, the form rejects the target linkgrid delimiter in any of the four site fields.
It uses the default pipe character when it cannot detect a delimiter.
After submission the form shows the outcome and resets the widget on every attempt.
It clears the four site fields only after `201`.

### `GET /api/v1/sites`

Check the build bearer secret on every request, including cache hits.
A missing or invalid secret returns `401 UNAUTHENTICATED` with `WWW-Authenticate: Bearer`.
The service limits each running instance to 60 authenticated requests per minute by default.
Set `BLOGROLL_SITES_LIMIT_PER_MINUTE` to change that limit.
The service generates and persists its build secret. Copy it from Settings into `BLOGROLL_BUILD_SECRET` in the Hexo build environment. The build reads it at generation time.
A reset makes the old secret invalid for subsequent requests, including requests to other instances with a warm published list.

Return `200` with a bare array of approved, non-deleted sites in ascending database ID order.
An empty result is `[]`.
Each element contains exactly the four fields consumed by the plugin.

```json
[
  {
    "siteName": "Alice's blog",
    "siteUrl": "https://example.com/zh",
    "siteDescription": "Notes on Hexo",
    "faviconUrl": "https://example.com/favicon.ico"
  }
]
```

The generator makes one fetch per eligible build, including incremental builds.
A failed request, an unsuccessful HTTP status, invalid JSON or a JSON root other than an array fails the build.
Within a valid array, the generator logs a warning for each invalid or unrenderable row and skips it. Valid rows retain their order.
An empty array generates zero entries at the marker. Imported links can include HTTP or relative references. An empty description or favicon is emitted as an empty field so Hexo can apply the active NexT block defaults.

## Admin registration and sign-in

`GET /` redirects to `/admin`. The admin routes then select registration, login or link management based on the account and session.
The service derives the public origin from the platform request URL or the Node connection and validated host, using forwarded protocol only from a trusted reverse proxy.
Use HTTPS in production. Local development may use an HTTP loopback origin. The service checks browser writes against the derived origin and uses it for session cookie security and the WebAuthn relying party ID.
Use `http://localhost` with the development port to test passkeys. Passkey options return `503 PASSKEY_UNAVAILABLE` when the origin uses a literal IP address.

| Method and path                      | Request                                            | Success                                                                                           |
|--------------------------------------|----------------------------------------------------|---------------------------------------------------------------------------------------------------|
| `POST /api/v1/register`              | `{"username":"alice","password":"<new password>"}` | `201 {"username":"alice"}`. The portal then opens login.                                          |
| `POST /api/v1/login`                 | Password or passkey variant below                  | `200 {"username":"alice","recoveryCodeRotated":false}` and a fresh session cookie.                |
| `POST /api/v1/login/passkey/options` | `{}`                                               | `200` with `flowId` and WebAuthn `publicKey` request options.                                     |
| `GET /api/admin/v1/session`          | No body                                            | `200 {"username":"alice"}` for a valid session.                                                   |
| `POST /api/v1/logout`                | No body                                            | `204`. Destroy the current session and expire the cookie. Repeated logout also clears the cookie. |

Registration is open only while the admin table is empty.
Once occupied, return the ordinary `404 NOT_FOUND`, including for a concurrent request that encounters the newly created account.
When no admin exists, opening the login page redirects to registration.
Once an admin exists, opening the registration page redirects to login.
The login page redirects an authenticated admin to link management and otherwise shows the login form.
Deleting the admin row reopens registration.

Usernames are trimmed, case-sensitive and 1 to 64 Unicode code points.
New passwords accept 6 to 128 Unicode code points in one line, including spaces. The six-character minimum is a project requirement.
Preserve spaces and hash the password with Argon2id.
The same rules apply on password change.
[NIST password requirements](https://pages.nist.gov/800-63-4/sp800-63b.html#passwordver) · [Argon2](https://www.rfc-editor.org/rfc/rfc9106.html)

- **Password.** Send `{"method":"password","username":"alice","password":"…"}`.
  If the password is correct and TOTP is enabled, a missing second factor returns `401 SECOND_FACTOR_REQUIRED`.
  Resubmit the credentials with exactly one of `totpCode` (six decimal digits as a string) or `recoveryCode` (string).
  Invalid credentials return `401 INVALID_CREDENTIALS`.
- **Recovery.** Successful use of a recovery code both replaces it and creates the session in one transaction.
  Set `recoveryCodeRotated` to `true` so the portal directs the admin to view the replacement in settings.
- **Passkey.** Request options, call `navigator.credentials.get`, then post `method` (the string `passkey`), the returned `flowId` and `credential` to `/api/v1/login`.
  `credential` is the standard WebAuthn authentication response in JSON form.
  Keep the browser flow cookie from the options response through login.
  A verified passkey with user verification completes login independently of password and TOTP.
  Invalid assertions return `401 INVALID_CREDENTIALS`.
- **Session lifetime.** After 30 minutes of inactivity a session expires.
  An authenticated admin API call renews an unexpired session for 30 minutes.
  Expired or revoked sessions cannot be extended.
  Throttle login attempts.

## Site management

Every route under `/api/admin/v1` requires a valid admin session.

### `GET /api/admin/v1/sites`

| Query parameter | Meaning                                                   |
|-----------------|-----------------------------------------------------------|
| `status`        | `all` (default), `pending`, `approved` or `deleted`.      |
| `q`             | Optional search term for site name, description or URL.   |
| `page`          | Positive integer, default `1`.                            |
| `limit`         | Integer from `1` to `100`, default `10`.                  |

Omitting `status` or passing `status=all` returns pending and approved sites whose `deletedAt` is null.
The `pending` and `approved` filters each return only non-deleted sites in the selected state.
Only `status=deleted` returns sites in the trash, regardless of their previous approval state.
Exclude expired trash entries from all views.

Trim `q` and match it as a literal substring of the site name, description or site URL.
Ignore case for text search.
`%` and `_` are literal characters.
Apply both `status` and `q` before calculating `total` and paginating.
Order by ID descending.
An out-of-range page returns an empty `items` array and the filtered `total`.
Each item includes the four public site fields plus `id`, effective `status`, boolean `isApproved` and nullable `deletedAt`.
For a deleted item, `status` is `deleted` and `deletedAt` gives the deletion time.
Its retained `isApproved` value shows whether restoring it will publish it or return it to review.

In this example, one pending site and one site in the trash match `q=Hexo`.
The default request `GET /api/admin/v1/sites?q=Hexo` returns only the pending site.

```json
{
  "items": [
    {
      "id": 12,
      "siteName": "Alice's blog",
      "siteDescription": "Notes on Hexo",
      "siteUrl": "https://example.com/zh",
      "faviconUrl": "https://example.com/favicon.ico",
      "status": "pending",
      "isApproved": false,
      "deletedAt": null
    }
  ],
  "page": 1,
  "limit": 10,
  "total": 1
}
```

### Import NexT links

`POST /api/admin/v1/sites/import` accepts JSON with `source` containing one or more complete `linkgrid` or `lg` blocks. It reads the delimiter and comment marker from each block and skips `{% generate_linkgrid %}`. Each row supplies a name and site address, followed by an optional description and favicon. Import keeps field values as entered, with surrounding whitespace trimmed. Omitted fields stay empty, and addresses keep their original spelling and relative paths. The existing 32 KiB JSON request limit applies.

The route requires an admin session and the same origin. It validates the complete batch, then inserts new addresses as approved in one transaction. An exact, case-sensitive address match skips that pasted row, whether it occurs earlier in the same input or already exists in the database. Existing records keep their data and state, including pending and deleted records. Malformed input and other write failures abort the batch.

The response contains `changedCount`, `approvedListChanged` and a `skipped` array. Each skipped row contains the pasted `siteName` and `siteUrl`, in input order. The response is `201` when new rows were saved and `200` when every row was skipped. Only a committed addition increments the published revision and invalidates its cache.

```json
{
  "changedCount": 1,
  "approvedListChanged": true,
  "skipped": [{ "siteName": "Existing blog", "siteUrl": "https://example.com/" }]
}
```

`400 INVALID_LINKGRID` identifies malformed blocks or input with no importable rows. A missing name or address returns `400 REQUIRED`, a row with too many fields returns `400 TOO_MANY_COLUMNS`, and an oversized address returns `400 TOO_MANY_BYTES`. Row-level errors include a one-based `line` and the affected `field` when known. The portal shows skipped rows in a two-column table and waits for dismissal before offering deployment.

### Approve, delete and restore

| Operation   | One site (no body)                      | Several sites                                                                  |
|-------------|-----------------------------------------|--------------------------------------------------------------------------------|
| Approve     | `PATCH /api/admin/v1/site/approve/{ID}` | `POST /api/admin/v1/site/approve` with `{"ids":[12,15]}`                       |
| Soft-delete | `DELETE /api/admin/v1/site/{ID}`        | `DELETE /api/admin/v1/site?ids=12&ids=15` with repeated query keys and no body |
| Restore     | `PATCH /api/admin/v1/site/restore/{ID}` | `PATCH /api/admin/v1/site/restore` with `{"ids":[12,15]}`                      |

Require a nonempty set of distinct positive IDs for bulk requests.
Validate all targets and perform the operation in one transaction.
A missing or expired target returns `404 NOT_FOUND`.
Approving a deleted site returns `409 SITE_DELETED`.
Either error rolls back the entire batch.
Single and bulk approval are idempotent.
A batch of live pending and approved sites approves only the pending rows.
Deleting an already deleted site or restoring a live site also succeeds with no change.
Repeated deletion preserves the original deletion time.
Restoration before the 30-day deadline clears only `deleted_at`.

Single and bulk operations return `200` with `changedCount` and `approvedListChanged`.
For example, approving two pending sites returns `{"changedCount":2,"approvedListChanged":true}`.
Count only rows that actually changed.
Set the flag if any site entered or left the published list.
When all selected live sites are already approved, approval returns `changedCount: 0` and `approvedListChanged: false`.
After a change to the published list commits, invalidate its cache before the portal can offer deployment.
Offer deployment only when the flag is true, webhooks are enabled and at least one target is configured.
Keep the confirmation toast open until the admin confirms or dismisses it.
Confirmation calls the deploy endpoint.
Dismissal preserves the changes without dispatching.
The manual deploy button uses the same endpoint.

## Account settings

All routes in this section are relative to `/api/admin/v1`. Read the signed-in username from `GET /session`.

| Method and path | Request | Success |
| --- | --- | --- |
| `GET /settings/build-secret` | No body | `200 {"secret":"…"}`. Reveals the current build secret to the authenticated admin. |
| `POST /settings/build-secret/reset` | `{}` | `200 {"secret":"…"}`. Atomically replaces the current build secret. |
| `PATCH /settings/password` | `currentPassword`, `newPassword` | `204`. Verify the current password, update its hash and revoke other sessions. |

## TOTP management

All routes in this section are relative to `/api/admin/v1`. The service initializes the TOTP encryption key automatically and shares it between instances through the database.

| Method and path | Request | Success |
| --- | --- | --- |
| `GET /totp` | No body | `200 {"totpEnabled":false}`. Returns the current enrollment status. |
| `POST /totp/setup` | `{}` | `200` with `flowId` and `otpauthUri` for a QR code or manual entry. Enrollment is pending. |
| `POST /totp/confirm` | `flowId`, `totpCode` | `200 {"recoveryCode":"…"}`. Verify the code, activate TOTP and issue one recovery code atomically. |
| `POST /totp/disable` | `{"totpCode":"123456"}` | `204`. Verify the current TOTP code and remove the enrollment and recovery code atomically. |
| `GET /totp/recovery-code` | No body | `200 {"recoveryCode":"…"}` |
| `POST /totp/recovery-code` | `{}` | `200 {"recoveryCode":"…"}`. Replace the previous code. |

Use six-digit TOTP with a 30-second time step and HMAC-SHA-1 for authenticator app compatibility.
Accept at most one step of clock drift in either direction and consume each accepted step once.
A setup cannot replace an active enrollment (`409 TOTP_ALREADY_ENABLED`).
Disabling TOTP and recovery-code operations require active TOTP (`409 TOTP_DISABLED`).
To disable TOTP, send the current six-digit authenticator code in the JSON body.
A missing `totpCode` returns `400 REQUIRED` with `field: "totpCode"`.
An incorrect, expired or already used code returns `400 INVALID_TOTP`.
On failure, keep the enrollment and recovery code.
On success, also clear any pending TOTP setup for the admin.
An invalid or expired enrollment flow returns `400 INVALID_FLOW`.
An invalid confirmation code returns `400 INVALID_TOTP`.
[TOTP specification](https://www.rfc-editor.org/rfc/rfc6238.html)

## Passkey management

All routes in this section are relative to `/api/admin/v1`.
Successful WebAuthn options responses have the shape `{"flowId":"…","publicKey":{…}}`.
Use the WebAuthn JSON structures with unpadded base64url for binary fields.
Flows expire after five minutes, are single-use, and bind to their purpose and initiating session (or browser for login).
Verify the challenge, expected origin, RP ID, user verification and credential ownership.
[WebAuthn registration and authentication](https://www.w3.org/TR/webauthn-3/#sctn-rp-operations)

| Method and path | Request | Success |
| --- | --- | --- |
| `GET /passkeys` | No body | `200` with an array of `{"id":3,"name":"Laptop"}` objects. |
| `POST /passkeys/options` | `{}` | `200` with `flowId` and WebAuthn `publicKey` creation options. |
| `POST /passkeys` | `flowId`, `credential` from `navigator.credentials.create` in registration JSON form, optional `name` and `locale` | `201 {"id":3,"name":"1Password"}` |
| `PATCH /passkeys/{ID}` | `{"name":"Laptop"}` | `200 {"id":3,"name":"Laptop"}` |
| `DELETE /passkeys/{ID}` | No body | `204` |

A duplicate passkey returns `409 PASSKEY_EXISTS`.
A rename of a missing passkey returns `404`.
A supplied name is trimmed and must contain 1 to 32768 Unicode code points.
When registration omits the name, use the registration AAGUID's display name from the bundled catalog, a label identifying the browser used to add it, or a generic passkey label, in that order.
The optional locale controls generated names and accepts `en`, `zh-hans`, or `zh-hant`. The default is `en`.
The AAGUID and browser information serve only to generate the display name.
The [bundled catalog](packages/server/core/admin/passkey-provider-names.json) uses selected names from [FIDO display metadata](https://fidoalliance.org/metadata/) and the [community AAGUID snapshot](https://github.com/passkeydeveloper/passkey-authenticator-aaguids/blob/40e05b79b656d89798e41a0b6ed74eb37f2542f5/combined_aaguid.json). Registration resolves names locally.

## Deployment webhooks

All routes below are relative to `/api/admin/v1`.
`webhooksEnabled` is one installation-wide switch, initially `false`.
Enabling it with zero targets is valid and the settings page shows a warning.
Disable deployment controls while the switch is off or no targets are configured.
A webhook has a nonempty display `name` and an absolute HTTPS `url` without userinfo or fragment.
Preserve the path and query because they may carry a provider token.
Webhook management responses identify a target by `id`, `name` and `hostname`, keeping the full URL server-side.

| Method and path | Request | Success |
| --- | --- | --- |
| `GET /webhooks/status` | No body | `200 {"webhooksEnabled":false}`. Returns the current switch value. |
| `PATCH /webhooks/status` | `{"webhooksEnabled":true}` | `200 {"webhooksEnabled":true}` |
| `GET /webhooks` | No body | `200` with an array of `{"id":4,"name":"Publish blog","hostname":"deploy.example.com"}` objects. |
| `POST /webhooks` | `name`, `url` | `201` with the created target summary. |
| `PATCH /webhooks/{ID}` | `name` and/or `url` | `200` with the updated summary. Omitted fields retain their values. |
| `DELETE /webhooks/{ID}` | No body | `204` |
| `POST /webhooks/deploy` | `{}` | `200` with delivery results after all configured calls settle. |

Each deployment request accepts an empty JSON object and calls every target configured at the start of dispatch.
If the switch is off, return `409 WEBHOOKS_DISABLED`.
If it is on and there are no targets, return `409 NO_WEBHOOKS`.
Both errors occur before dispatch.

For each configured target, make an asynchronous HTTPS `POST` with an empty body and a 10-second timeout.
Keep the incoming request open until outcomes are available.
A target's `2xx` means it accepted the trigger.
Do not follow redirects or forward portal credentials.
Other HTTP statuses, timeouts and transport errors count as failed deliveries.
Each result identifies the target by `id` and `name`.
`httpStatus` is null when no response arrived.
Return all results, including on partial or total delivery failure.

```json
{
  "results": [
    {
      "id": 3,
      "name": "Publish blog",
      "ok": true,
      "httpStatus": 202
    },
    {
      "id": 4,
      "name": "Publish mirror",
      "ok": false,
      "httpStatus": null,
      "code": "TIMEOUT"
    }
  ]
}
```

Per-target failure codes are `HTTP_ERROR`, `TIMEOUT` and `NETWORK_ERROR`.
The portal shows a success toast when all targets accept the trigger.
On partial or total failure, the toast names the failed targets and uses each result code to select a plain-language message in the admin's language. Include any available HTTP status as a supporting detail.
Keep the retry prompt open until the admin retries or dismisses it.
Retry by sending `{}` to `POST /webhooks/deploy` again.
Each retry calls all currently configured targets, including targets that previously succeeded.
A timeout can leave the remote outcome unknown.
Webhook outcomes never roll back committed site changes.
