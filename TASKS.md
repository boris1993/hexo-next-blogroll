# Project Tasks

Track implementation and review against the milestones in [PLANS.md](PLANS.md).
Follow the design in [AGENTS.md](AGENTS.md).
The contracts cover [HTTP behavior](APIS.md) and [storage](DATABASE_SCHEMA.md).

## Current state

- [x] Define the v1 API and database contracts.
- [x] Render the localized submission form with Turnstile and handle NexT PJAX navigation. [Form code](packages/plugin/src/form/)
- [x] Insert fixture-backed links at the marker in `linkgrid` and `lg` while preserving manual entries. [Link source](packages/plugin/src/sources/link-source.js)
- [x] Validate plugin configuration and cover rendering and regeneration in the [Hexo lifecycle tests](packages/plugin/test/integration/lifecycle.test.js).

The service starts with persistent storage on MySQL and PostgreSQL.
The public API accepts verified submissions and serves the approved list to authenticated builds.
The NexT clients have passed integration tests with the running service.
The React and RSuite admin portal supports first registration, session management, TOTP, recovery codes and passkeys.
The owner can search, approve, delete and restore links from the moderation table. Both database engines enforce the same trash deadline.
The portal can dispatch deployment webhooks after confirmation or through the manual control, with per-target errors and retry.
The admin portal and API are packaged together for Docker, Vercel and Cloudflare Workers.

## Ownership and handoff

- `server_fullstack` owns `packages/server/`, including its database adapters, APIs, admin UI, deployment adapters and tests.
  Verify database changes against MySQL and PostgreSQL.
- `hexo_plugin` owns `packages/plugin/`, including form translations, jsdom tests and Hexo lifecycle tests.
- `reviewer` reviews each milestone's actual diff and test evidence in read-only mode as soon as they are available.
  Report the file location, triggering condition and impact for each finding, and identify any acceptance check that remains unverified.
- The main agent coordinates shared workspace files, resolves contract questions, integrates the packages and updates this checklist.
  Implementation owners hand off the changed files, checks run and outstanding issues.

## 1. Start the service with persistent storage

- [x] `server_fullstack` Create the server package and its scoped test command.
  Select MySQL or PostgreSQL from the connection settings and fail startup on conflicting values.
- [x] `server_fullstack` Implement the [schema and startup migrations](DATABASE_SCHEMA.md#startup-and-migrations).
  Start twice on each database and verify that rows and migration history survive the restart.
  Exercise migration failure, uniqueness of normalized site URLs and paths that differ only in case.
- [x] `reviewer` Check startup failure handling and compare the constraint and migration test results from both databases.

The scoped suite ran against MySQL 8.4 and PostgreSQL 17 with no skips. Both engines also passed a separate CLI startup from an empty database.

## 2. Accept submissions and serve approved links

Requires the working storage layer from milestone 1. Both public routes follow the [submission and generation contract](APIS.md#submission-and-generation).

- [x] `server_fullstack` Implement `POST /api/v1/submit` with local validation, URL normalization and Turnstile Siteverify.
  Verify a pending row on success, no write on verification failure and a conflict for a duplicate URL even in the trash.
- [x] `server_fullstack` Implement the cached, throttled `GET /api/v1/sites`.
  Require the build bearer secret on every request and return live approved sites in ascending ID order.
  Return an empty array when none qualify.
  Hand both running routes to `hexo_plugin` for integration.
- [x] `reviewer` Compare both routes to the wire contract and check that an invalid bearer token cannot read a warmed cache.

The scoped suite passed on MySQL and PostgreSQL with Siteverify responses controlled at the external HTTP boundary.

## 3. Connect the NexT form and generator

The two client tasks can start with stubbed responses. The live integration check depends on milestone 2.

- [x] `hexo_plugin` Wire the [form client](packages/plugin/src/form/client.js) to the submission route.
  Use jsdom to test the active delimiter and its default pipe fallback.
  Exercise success, duplicate submission and network failure. Update all three form translations together.
  Check the localized alert, field clearing only on success and Turnstile reset after each attempt.
- [x] `hexo_plugin` Connect the link source to the approved-list route using the secret supplied at build time.
  Generate twice with different responses and unchanged source, and verify one fetch per eligible build and none for ineligible builds.
  Cover both tag aliases, an empty list, failed requests, unsuccessful HTTP responses, invalid JSON and a non-array root.
- [x] `hexo_plugin` Exercise both clients against the milestone 2 service with a submitted site and a seeded approved site.
  Verify the published HTML preserves manual links, the source Markdown is unchanged and the build secret is absent from browser assets.
- [x] `reviewer` Check the real request and response shapes, credential handling and incremental-build evidence against the two public endpoints.

The plugin suite passed 351 tests with 97.32% branch coverage. Chromium and the NexT CLI passed a separate cross-origin submission and rebuild against the service with PostgreSQL. The external Turnstile response was controlled for the test.

## 4. Give the owner access to the admin panel

Build on milestone 1 storage and the [account and sign-in contracts](APIS.md#admin-registration-and-sign-in).

- [x] `server_fullstack` Serve the React and RSuite panel with its APIs on one origin.
  Implement first registration, page redirects, password-manager-compatible login, logout and the 30-minute sliding session.
  Verify that a second registration returns `404` and that changing the password keeps only the initiating session.
- [x] `server_fullstack` Implement TOTP enrollment and removal, recovery-code viewing and rotation, and passkey enrollment, login and removal.
  Verify that only a current valid TOTP code disables TOTP and that recovery login points the owner to the replacement code.
  Delete the admin row in a test database and verify that registration reopens, old credentials lose access and the blogroll survives.
- [x] `server_fullstack` Add theme and language selection on registration, login and the main admin pages.
  Verify the light default, browser language detection with English fallback, all three supported languages and persistence after reload.
- [x] `reviewer` Trace first registration, account recovery and authentication through the UI, HTTP responses and database state.
  Check expiry and revocation using two sessions.

Chromium exercised the actual portal against both database engines, including passkey enrollment and sign-in with a virtual authenticator. Firefox's built-in password manager filled the actual login form from an isolated profile and the session endpoint confirmed sign-in.

## 5. Moderate sites and recover deletions

Requires the public list from milestone 2 and authenticated admin access from milestone 4.

- [x] `server_fullstack` Implement the [paginated management list](APIS.md#site-management) and trash view.
  Apply search and status before counting and paging. The default list excludes trash.
  Show the retained approval state in the trash and distinguish an empty list from a failed load.
  Clear selection when the search, status filter or page changes.
  Verify that selecting all affects only the current page.
- [x] `server_fullstack` Connect single and atomic bulk approval, soft deletion and restoration to the panel.
  Verify idempotent approvals, rollback on a missing ID, restoration to the original state and hard deletion after 30 days.
  Invalidate the cache after a committed change to the published list.
- [x] `server_fullstack` Schedule Node maintenance for expired trash, authentication flows and sessions. Verify cleanup preserves live rows and unexpired credentials.
- [x] `reviewer` Check filtering and pagination with mixed states and trace a moderation change through a warmed cache.
  Verify that a repeated approval or a rolled-back batch leaves the published list and its revision intact.

The scoped API tests ran on MySQL and PostgreSQL. Chromium verified real page-scoped selection, moderation, empty results and network errors against PostgreSQL.

## 6. Trigger deployment from the panel

Requires admin settings from milestone 4 and the published-list change result from milestone 5.

- [x] `server_fullstack` Implement [webhook settings and deployment](APIS.md#deployment-webhooks), including the global switch and manual trigger.
  When enabled with zero targets, show the warning and disable dispatch.
- [x] `server_fullstack` Connect moderation to the confirmation toast after cache invalidation.
  Keep confirmation and retry prompts visible until acted on or dismissed.
  Report failed targets and their errors, preserve moderation changes and retry all currently configured targets.
- [x] `reviewer` Check that dismissing the prompt sends no request and manual dispatch requires an admin session.
  Review a partial failure and a retry after editing the targets, including a previously successful target that remains configured.

The scoped API suite ran on both databases. Chromium used real portal and service requests, with controlled outbound webhook responses, to verify dismissal, partial failure, configuration edits, retry and manual dispatch.

## 7. Verify the complete flow on deployment targets

Packaging requires the completed admin panel and APIs. The end-to-end check also requires the integrated plugin from milestone 3.

- [x] `server_fullstack` Package the admin UI and APIs together for Docker, Vercel and Cloudflare Workers with an external database.
  Exercise migrations, cache visibility and scheduled trash cleanup on the applicable runtimes.
  The D1 adapter is a separate follow-up.
- [x] `hexo_plugin` Run the NexT flow against the packaged service.
  Submit through the form, approve in the panel and run `pnpm exec hexo generate --bail` from the site root.
  Delete, generate, restore and generate again without cleaning. Verify that only the generated link disappears and returns.
- [x] `reviewer` Compare the platform checks and generated output to milestone 7 and identify any untested target or flow.

The Docker image passed restart, cache and cleanup checks against PostgreSQL. Chromium and five NexT CLI builds verified submission, approval, deletion and restoration against the image with a controlled Siteverify response. The generated entry followed the moderation state and the manual entries and source stayed intact.

Vercel CLI local mode and the standalone production function passed asset, API, revision and protected cleanup checks against MySQL. Wrangler local workerd passed the corresponding checks against both database engines, including the scheduled handler. These checks exercised local runtimes and production packaging. Hosted Vercel suspension and hosted Hyperdrive were outside the test environment.

## 8. Simplify admin setup and link moderation

- [x] `server_fullstack` Route from the service root, derive trusted origins, and accept 6 to 128 Unicode code points for new passwords.
- [x] `server_fullstack` Generate and store installation keys, migrate legacy keys, and expose authenticated build key controls with cross-instance invalidation.
- [x] `server_fullstack` Update localized labels, build key controls, eligible moderation actions and bottom-right results.
- [x] `reviewer` Verify the deployment trust boundary, upgrade behavior, browser workflows and an actual NexT build with the reset key.

The integrated suite passed 396 tests with 95.65% branch coverage and no skips, including MySQL, PostgreSQL and local Wrangler runs. Docker with HTTPS Nginx and Vercel local mode exercised the root redirect, sign-in, trusted origin and key reset. Chromium covered localized moderation and key controls, and Firefox's built-in password manager filled a six-character password. NexT builds verified the new key and rejection of the old key on a separate warmed instance and after restart.

## 9. Adopt Drizzle for database access and migrations

- [x] `server_fullstack` Convert service queries and transactions for MySQL and PostgreSQL, including the Hyperdrive MySQL text protocol.
- [x] `server_fullstack` Generate both dialect baselines and implement serialized, resumable migration and idempotent initialization. Reject existing legacy project tables without modifying them.
- [x] `server_fullstack` Wire Docker, local Node, Vercel and Cloudflare startup or release commands and database readiness checks. Use `DATABASE_URL` for production migrations on both cloud platforms.
- [x] `reviewer` Review the diff and the database and local deployment results.
- [ ] Verify hosted Vercel releases with platform credentials. Workers release verification is tracked in milestone 11.

The integrated suite passed 402 tests with 95.62% branch coverage and no skips. MySQL 8.4 and PostgreSQL 17 passed empty-database initialization, repeat and concurrent migration, readiness, legacy rejection and ORM regression checks. The MySQL tests also simulated a disconnect during DDL and recovered after verifying table definitions. The Docker image passed one-command startup and standalone migration on both engines, and it started with application accounts that only have read access to the migration ledger. Wrangler local mode exercised registration, sign-in, cached list refresh and scheduled cleanup on both engines. Vercel local mode verified startup before and after migration, registration and sign-in.

## 10. Simplify the admin portal frontend

- [x] Compare i18next, React Intl and Lingui. Use i18next and react-i18next for the bundled admin catalogs, interpolation, and plurals.
- [x] Split the header, settings sections, moderation table, and deployment UI into focused components. Group pages, components, context providers, hooks, the API client, and translations in dedicated directories.
- [x] Use RSuite controls for dropdowns, text inputs, and other visible form elements.
- [x] Use RSuite's default light and dark palettes and default component styles. Keep custom CSS for layout and overflow handling.
- [x] Use the same content width for Settings and Manage links.

Chromium connected to the local service and PostgreSQL to verify both pages have the same content width. At 390 px, the status and page-size menus remained keyboard operable, and a long passkey name left its Remove button usable.
The integrated suite passed 409 tests with 95.68% branch coverage and no skips, including MySQL, PostgreSQL, and local Wrangler.

Run `pnpm --dir packages/plugin test` for plugin changes and the server package's scoped tests once available.
The main agent runs `pnpm test` for the integrated change and checks the 80% branch coverage target.

## 11. Move Cloudflare Workers to D1

- [x] Add the D1 schema, migrations, readiness checks and database binding. Preserve MySQL and PostgreSQL for Node, Docker and Vercel.
- [x] Gate production and optional isolated preview uploads on Wrangler D1 migrations. Skip previews when no preview ID is configured.
- [x] Verify local Wrangler, D1 moderation and authentication, and existing MySQL, PostgreSQL and admin UI regressions.
- [ ] Verify the hosted Workers production and optional preview releases with Cloudflare credentials.
- [ ] Investigate Cloudflare Free CPU limits for password registration and login separately.

Local Wrangler verified readiness under concurrent requests, repeated migrations, portal assets, password sign-in, cron dispatch, and D1 maintenance. Integration tests covered single-use authentication, atomic moderation with more than 100 targets, and key reset across warmed instances. Workers release tests verified the migration gate and preview isolation with a local Wrangler stub.

The integrated suite reached 95.96% branch coverage. A repeat exposed an intermittent recovery-code button focus assertion in the existing admin UI suite, which passed when run separately. Local Wrangler processes sharing the same database can report a SQLite lock if migrations run simultaneously. Retrying a single process succeeded.

## Follow-up: Import NexT link grids

- [x] Import both NexT link-grid tags using NexT’s row format and save the original addresses and optional fields as approved links.
- [x] Verify atomic imports, duplicate skips and cache refresh on MySQL, PostgreSQL and local Wrangler D1. Show skipped names and URLs in a localized result dialog.
- [x] Use structured request errors with localized field names and bounds in the public form and admin portal.
