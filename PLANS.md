# Blogroll v1 milestones

A visitor submits a site from a NexT page, the owner approves it in the admin panel, and the next Hexo build publishes it alongside the owner's manually maintained links.

Use this roadmap when choosing or verifying a milestone.
A focused fix can go straight to its regression test.
The repository rules and implementation status live in [AGENTS.md](AGENTS.md) and [TASKS.md](TASKS.md).
The HTTP and database contracts are already written.
Implement against [APIS.md](APIS.md) and [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

## 1. Start the service with persistent storage

Create the service in `packages/server/` and give it a package-scoped test command.
Select MySQL or PostgreSQL from the supplied connection settings and apply pending migrations before serving requests.

Verify against a fresh database of each kind.
Start the service twice and check that the second startup preserves the data and migration history.
Conflicting connection settings or a failed migration must leave the service unready.
Check that the database rejects duplicate normalized site URLs and accepts paths that differ in case.

## 2. Accept submissions and serve approved links

Build the two public API routes on milestone 1.
Call `POST /api/v1/submit` with the form payload and a valid Turnstile token.
Expect `201` and a pending row.
Malformed site fields fail before Siteverify.
If Siteverify rejects the token or is unavailable, verify the corresponding error and the absence of a new row.
Submitting the same normalized URL again returns `409`, including while the row is in the trash.

Seed approved, pending and deleted rows.
An authenticated `GET /api/v1/sites` returns only live approved rows in ascending ID order, or `[]` when none qualify.
Warm the cache and repeat with an invalid bearer token to verify `401`.
Exercise the configured throttle as well.

## 3. Connect the NexT form and generator

The two plugin entry points can be developed against the HTTP contract while milestone 2 is in progress.
Verify both against the running service when it is ready.

- The form already renders and handles PJAX.
  Wire its submit handler to `POST /api/v1/submit`.
  In jsdom, test the active linkgrid delimiter and the default pipe when the delimiter cannot be detected.
  Exercise a successful submission, a duplicate and a network failure.
  Check the localized alert, field clearing only on success, and Turnstile reset after each request. [Form client](packages/plugin/src/form/client.js)
- The generator currently reads a fixture.
  Fetch the approved list with a build-time bearer secret.
  Generate twice without cleaning or editing the page, changing the API result between builds.
  Each eligible build must fetch once and render the new list at the marker, preserving manual entries and source Markdown.
  Cover both `linkgrid` and `lg` blocks on the configured page.
  A disabled plugin or a target page without the generation marker makes no request.
  An empty array produces no generated entries.
  Verify that a failed request, an unsuccessful HTTP status, invalid JSON and a non-array root each fail the build.
  Check the rendered files for accidental inclusion of the build secret. [Link source](packages/plugin/src/sources/link-source.js) and [Hexo lifecycle tests](packages/plugin/test/integration/lifecycle.test.js)

## 4. Give the owner access to the admin panel

Build the admin panel with React and RSuite in `packages/server/`, served from the API origin.
On a fresh database, opening login must lead to registration.
After registration, opening the registration page must lead to login, and a second registration request must return `404`.
With a valid session, opening login must lead to link management.
The server serving these pages can check account and session state directly.

On registration, login and the main admin page, exercise both the theme and language selectors.
In a fresh browser profile, expect the light theme and a language matched from the browser's preferences (`zh-hans`, `zh-hant` or `en`), with English as the fallback.
Choose dark mode and a different language, then navigate and reload.
Verify that both choices persist and that the controls and application messages use the selected language.

Sign in using a password manager to fill the username and current password.
Verify logout and session renewal or expiry on either side of the 30-minute inactivity limit.
Sign in from two browsers and change the password in one.
Verify that its session still works and the other browser's session is revoked. [1Password form guidance](https://www.1password.dev/web/compatible-website-design)

Enroll in TOTP from settings, then exercise password login with an authenticator code and with a recovery code.
After recovery login, verify that the owner is directed to the replacement code in settings.
An attempt to disable TOTP with a missing or incorrect code must leave the enrollment and recovery code intact.
Disable TOTP with a current authenticator code and verify that password login then succeeds without a second factor.
Exercise passkey enrollment, sign-in and removal independently.
After deleting the admin row in a test database, check that registration reopens, prior credentials and sessions lose access, and the blogroll survives.

## 5. Moderate sites and recover deletions

With the public list and admin session available, add the paginated management table and its trash view.
Use the [admin list contract](APIS.md#site-management) for filtering, search and pagination.
Seed one pending, one approved and one recently deleted site.
With a page size of one, omitting `status` and sending `status=all` must each yield the two live sites across two pages, with `total: 2`.
The `deleted` filter must return the third site.
Apply the status filter and literal substring search on site name, description or URL before counting and paginating.

Select all on a page with more matches on the next page.
Verify that only visible rows are selected and that changing the page, status filter or search clears the selection.
Exercise an empty result and a failed fetch separately and check that each displays a distinct localized message.

Verify single and bulk approval, deletion and restoration.
Approve a selection containing both pending and already approved live sites.
Only the pending sites should count as changed.
Repeat approval of the same selection and of one approved site.
Each repeat should report zero changes and leave the published-list revision untouched.
A batch containing an unknown ID must roll back all changes.
In the trash, verify that each row displays both deletion and the retained approval state.
Restore a formerly pending site and a formerly approved site and check their respective visibility.
Verify that deletion becomes irreversible at 30 days and that cleanup removes the expired row.

Warm the public cache before approving a site.
The next authenticated build request must see the committed change.
Verify that a failed batch leaves the published list and its revision intact.

## 6. Trigger deployment from the panel

Add webhook management to the settings page.
With webhooks enabled and a target configured, a committed change to the published list must invalidate the cache before the panel offers deployment.
Keep the confirmation toast visible until the admin confirms or uses its close button.
Closing it preserves the change and sends no deploy request.
Confirming it or using the manual deploy button invokes the authenticated deploy endpoint.
With webhooks disabled, the same moderation action must complete without a deployment prompt.

Use two test webhook targets and let only one accept the first deployment request.
Verify that the toast identifies the failed target, explains the failure and offers a retry until used or closed.
Retry and confirm that both targets are called again, including the one that already accepted the trigger.
Change the target configuration between attempts and verify that a later retry uses the current set.
After all targets accept, the toast should report success.
Every outcome preserves the moderation decision.
With webhooks enabled and zero targets, expect a settings warning, disabled deployment controls and no outgoing calls.

## 7. Verify the complete flow on deployment targets

Package the admin panel and API together for Docker, Vercel and Cloudflare Workers using an external database.
Exercise migrations, cache visibility and scheduled trash cleanup in the applicable runtime.
Treat the D1 binding as a separate follow-up with the same transaction guarantees required by the schema.

From a NexT test site, submit a link, approve it in the panel and run `pnpm exec hexo generate --bail` from the site root.
Delete the link and generate again without cleaning, then restore it and repeat.
Check that only the generated entry disappears and reappears.

## 8. Simplify admin setup and link moderation

Open the service root in each runtime and follow the redirects through registration, login and link management. Verify password length boundaries and that proxy metadata from an untrusted peer cannot affect admin origin checks.

Exercise a fresh database and a legacy upgrade on both engines. Verify automatic key initialization under concurrent startup, preserved authenticator enrollment, and rejection of the previous build key after a reset even when another instance has cached links. Generate the NexT site with the new key and check that the published files omit it.

Check localized titles, eligible row and batch actions, and operation-specific bottom-right messages. Show a moderation result and a persistent deployment prompt together.

## 9. Adopt Drizzle for database access and migrations

Use Drizzle queries and transactions and commit separate MySQL and PostgreSQL schemas and migration histories. Start the first release from an empty database. Exercise repeat runs, concurrent initialization, legacy database rejection, and interrupted MySQL migrations on real databases.

Run one migration command from local Node startup, Docker startup or an explicit deployment step. Gate Vercel and Workers releases on migration with `DATABASE_URL`. Vercel also uses it at runtime. Workers use Hyperdrive at runtime. Verify Docker, local cloud runtime packaging, preview isolation, and live Hyperdrive where credentials are available.

## 10. Simplify the admin portal frontend

Bundle the three admin translation catalogs with i18next and use react-i18next for language changes, interpolation, and plurals. Keep locale detection and browser preferences consistent across admin pages.

Organize the portal into focused components and use the existing React and RSuite providers for shared state. Use RSuite controls and its default light and dark palettes. Verify Settings and Manage links use the same content width. Exercise sign-in, form validation, moderation controls, deployment feedback and language switching in the admin UI tests and check the layout in a browser.

## 11. Move Cloudflare Workers to D1

Bind a fresh D1 database as `DB`. Maintain the SQLite Drizzle schema and reviewed Wrangler migrations alongside MySQL and PostgreSQL. Preserve API contracts, guarded atomic writes, primary reads for build-key validation and scheduled cleanup. Keep Argon2id parameters and track Free plan authentication CPU separately.

Gate the production upload on the D1 migration. An unset or blank preview ID skips preview publication. A configured preview ID always targets its own D1 database. Verify locally with Wrangler, both SQL engine regression suites and the admin build. Verify hosted Workers Builds when platform credentials are available.

## Working with subagents

Delegate an independent outcome with its file ownership, contract section and acceptance check.
For example, one agent can implement the two public routes in `packages/server/` while another connects their consumers in `packages/plugin/` using stub responses.
The lead coordinates changes to shared files, integrates the real client and service, and resolves any contract discrepancy.
A read-only reviewer can check the diff and test evidence against the milestone.

Run `pnpm --dir packages/plugin test` for plugin changes, the server's scoped suite once added, and `pnpm test` from the root for the integrated change.
Verify at least 80% branch coverage.
At handoff, report the checks run and any remaining failure.
Update [TASKS.md](TASKS.md) when implementation status changes.
Revise this roadmap when a dependency or acceptance condition changes.
