# Repository Guidelines

## Description

This is a Hexo plugin targeted to Hexo theme NexT. The project contains 2 components in the `packages` folder:
- server: a backend service providing versioned APIs (start from `v1`) for
  - submitting blog link exchange request (submitted links will be stored in a relational database);
  - fetching approved links;
  - admin APIs for approving / deleting blog exchange requests with an admin panel;
- plugin:
  - providing a form in your blogroll page, allowing the visitors submit their site for blogroll exchange;
  - providing a customized tag `{% generate_linkgrid %}`, site owner can add it between the `{% linkgrid %}...{% endlinkgrid %}` or `{% lg %}...{% endlg %}` block for indicating where the generated blogroll links should be inserted at;
  - fetching the approved blogroll links

By design, there should be only one site fetching from server, and should be only one person using the admin panel,
and no high concurrency required. Don't make it over-complicated.

## Project documents

- Read [APIS.md](APIS.md) for API definitions.
- Read [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) for database schemas.
- Read [PLANS.md](PLANS.md) when planning a milestone or checking its expected outcome.
- Consult [TASKS.md](TASKS.md) when picking up feature work. Update it when implementation status changes.

## Subagents

- The main agent owns planning, delegation, integration, and user communication.
  Read PLANS.md and TASKS.md, identify the next eligible milestone within the user's requested scope, and follow the ownership rules in TASKS.md.
- Delegate independent work to the named roles. Specify the goal, editable files,
  relevant contracts, dependencies, and acceptance checks.
  Repeat the escalation rule below in each assignment.
- Subagents resolve routine choices within their assignment.
  If a decision is outside their scope or blocks progress, they report it to the main agent with the evidence, options, and recommended choice.
  They do not ask the user directly.
  Pause the affected work and continue independent work where possible.
- The main agent checks the repository contracts and decides routine, reversible matters.
  Only the main agent asks the user when a material requirement or authorization cannot be resolved.
  It relays the answer to the affected agents.
- The main agent integrates the changes, verifies the milestone against its acceptance criteria, updates the plan and task status,
  and proceeds to the next milestone within the authorized scope.

### Task completion and commits

Each implementation subagent must create one local Git commit for its assigned task once all of the following conditions are met.

1. The assigned behavior is implemented and its acceptance criteria are met.
   Every code, configuration, migration, or asset dependency needed at runtime is either included in the commit or already present in its base.
2. The relevant tests and smoke checks pass with only the commit's intended changes and its committed dependencies.
   For server changes, start the service with a test configuration and verify the affected behavior.
   For plugin changes, verify the affected behavior through Hexo with NexT.
3. The staged diff contains only changes for the assigned task.
   Use a semantic commit message and report the commit SHA and verification results to the main agent.

When agents share a worktree, the main agent coordinates staging and committing so only one agent performs those operations at a time.
Preserve existing staged changes and other agents' edits.

If a required dependency is pending, a check fails, or a required check cannot run,
keep the task open and report the specific blocker to the main agent.
Commit as soon as the blocker is resolved and the checks pass.

## Design

### plugin

This plugin is targeted for [Hexo theme NexT](https://github.com/next-theme/hexo-theme-next) only, coded with vanilla JavaScript, no framework allowed.

It provides a form in the specified blogroll page, allowing the visitors submit their site for exchange.
The plugin providing a customized tag `{% blogroll_submit_form %}` for indicating where the form should be injected.
Only one form can be injected in the page, throw error if duplicated.
The form must be in the page specified by `blogrollPage`, otherwise ignored.
The form collects the site's name, description, URL, and favicon, and protected by CloudFlare Turnstile.
Accept single-line text of up to 20 Unicode code points for a site name and 100 for a description.
Site URL and favicon shouldn't contain username and password, only accepts HTTPS URL.
Block the submission if any of the site-related field contains the linkgrid delimiter (check with the default delimiter if not detected).
Notify the user about the submission result with an user-friendly message in an alert.
Clear the form when successful. Reset the Turnstile both when succeeded or error.

It is also providing a customized tag `{% generate_linkgrid %}`,
which can be placed in the `{% linkgrid %}...{% endlinkgrid %}` or `{% lg %}...{% endlg %}` block for indicating where the generated blogroll links should be inserted at.
Only one tag is allowed in the page even when multiple linkgrid blocks exist.
Placing the tag outside the block is acceptable. This is a known misuse that can easily be noticed and fixed.
Each link will be rendered into a `Site name | Site URL | Site description | Site favicon` line.
Links generated should only be inserted to the designated location. Existing links in the page shouldn't be touched.
The tag can be placed anywhere, but only the one in the `blogrollPage` specified page will be processed.
Only perform the link generation when the plugin is enabled and the tag is inserted.
When generating, fetch only once and replace the tag with generation result in memory, leave the source file untouched.
Should always fetch from the remote API when generating even when `hexo clean` is not called or the blogroll page source code has no change.
The generator should fail when failed to fetch from server. Stop the build when the root of response is not an array, or when the response can't be parsed.
The service generates the build secret. In the admin settings, the site owner copies it into `BLOGROLL_BUILD_SECRET` in the Hexo build environment, such as a GitHub Actions secret. Keep the value out of theme configuration and published files.
During the development phase, `fixture.json` can be used as a mocked data source.

Site links to be generated will be fetched from the API provided by the `server` package.

Site owner can provide the configurations under section `blogroll` in `_config.next.yml`.
Default configuration located in `packages/plugin/default.yml`.
Description of each configuration item:
- enable: boolean indicating if the plugin is enabled, default false
- serverURL: base URL of the server side API, e.g. `https://www.example.com`;
  accepts HTTPS URL optionally with port (allow HTTP only for local development);
  trailing slash is accepted and will be removed automatically;
  non-root path, credentials, query params and fragments are not allowed;
  required when enabled with no default value
- blogrollPage: Name of the folder containing the targeted Hexo page,
  e.g. `friends` matches `source/friends` and will look for `source/friends/index.md`,
  required when enabled with no default value
- turnstileSiteKey: Cloudflare Turnstile Site Key, required when enabled with no default value
- lang: Display language of the form, default `zh-hans`, accepted are `zh-hans`, `zh-hant`, `en`

### server

The server package is a monolithic web application that includes the admin panel and the versioned APIs.
It serves the admin panel, their static assets, and the APIs from the same origin.
Opening `/` redirects to `/admin`, which routes to registration, login, or link management according to account and session state.
Derive the public origin from trusted request information. Use the platform request URL on Vercel and Cloudflare, and use the connection and validated host on Node.
Trust reverse proxy headers only from explicitly trusted peers using headers overwritten by the proxy. Allow HTTP only on development loopback addresses.
Use the derived origin for same-origin write checks, HTTPS session cookies and Passkey verification.
Automate configuration that the service can safely handle. When someone must act, say where to click, what to copy and where to paste it. Use terms a first-time site owner can understand.
For each supported deployment target, the admin panel and the APIs are released and deployed together as one application.

It will provide the following versioned APIs:
- `POST /api/v1/submit`: receives the blog submitted by the form.
  - Site name, description, URL, favicon are not empty
  - Accept single-line text of up to 20 Unicode code points for a site name and 100 for a description.
  - Site URL and favicon is a valid HTTPS URL without credentials (only validate statically, DO NOT TRY TO ACCESS for preventing SSRF)
  - Call CloudFlare Turnstile Site Verify with the secret key configured against the Turnstile token in the request
  - Should perform basic checks first (Turnstile token, site name, description, URL, favicon are not empty) and fail fast
  - Return HTTP 400 Bad Request when there are line breaks in any of 4 site-related fields
  - Before inserting to database, the record should be normalized
    - Trim the leading and trailing spaces
    - URLs must begin with `https://`
    - Validate URL with Node.js WHATWG, use the `url.href` as the final result
    - Turn scheme and domain in URL lower-case
    - Keep the path as the site might be multilingual (`https://example.com/zh` for example)
  - Return HTTP 409 Conflict when attempting to insert a duplicated record (even when the existing record is pending delete)
- `GET /api/v1/sites`: returns the approved and not deleted links.
  - Should return an empty array when no eligible record found
  - Links should be cached for reducing database operations
  - Links returned should be ordered by ID ascending
  - This API should be protected by a shared secret, secret is passed as a bearer token in the `Authorization` header
  - Check the current database-backed build secret before serving every request, including cache hits. A reset takes effect across instances after commit.
  - This API should be throttled (by the backend service itself, or leverage the deployment platform)
  - When cache should be invalidated, strictly invalidates cache before calling webhooks
- `POST /api/v1/register`: admin API for registering the admin user.
  - Only available when there's no user in the database, otherwise return HTTP 404 as disguise
  - Password must be hashed with a recommended and up-to-date algorithm like argon2id
- `POST /api/v1/login`: admin API for logging in.
  - Once the user is logged in, this API should return a session or cookie for maintaining the user's login state
  - Should support username + password (and with TOTP / recovery code if enabled) and login with Passkeys
  - Invalidates and re-generate the recovery code once used, and ask the admin user check the new one in the settings page
  - User's login state can expire automatically in 30 minutes, and can be extended on any admin API call
- `POST /api/v1/logout`: admin API for logging out and destroying the current session.
- `PATCH /api/admin/v1/site/approve/{ID}`: admin API for approving a site.
  - Idempotent. Approving already approved sites result in no change.
- `POST /api/admin/v1/site/approve`: admin API for approving sites in bulk.
  - Same as above.
- `DELETE /api/admin/v1/site/{ID}`: admin API for deleting a site.
- `DELETE /api/admin/v1/site`: admin API for deleting sites in bulk.
- `PATCH /api/admin/v1/site/restore/{ID}`: admin API for restoring a deleted site.
- `PATCH /api/admin/v1/site/restore`: admin API for restoring deleted sites in bulk.
- `POST /api/admin/v1/webhooks/deploy`: admin API for triggering a deployment.
- `GET /api/admin/v1/sites?status={all,approved,pending,deleted}&page=1&limit=10`: admin API for listing all sites with filter and pagination.

There are only 3 states for each blog link exchange request: approved, pending, deleted (also means rejected).

Execute bulk operations in an atomic database operation.
For bulk or single database operation, rollback when error occurred, and display a user-friendly error message explaining the reason why.
When the list of approved links changed, strictly confirms the transaction submitted successfully,
then invalidating the cache, finally ask for triggering webhook.

On the first time startup, the admin panel should ask for the initial username & password combination for the admin user.
Registration and password changes accept 6 to 128 Unicode code points on one line, including spaces. Apply the same length rules in the UI and API and preserve password-manager autofill.
The admin register page should only appear when there's no user in the database, otherwise redirect to the login page.
This can also be used as a way to recover access when the admin forgot the credentials - ask the user delete the user from database to trigger the admin user initialization.
Delete the registered TOTP, recovery code, Passkeys and revoke all sessions when there's no user found in database.
The login page should redirect the user to the main page when the current session is still valid, otherwise shows the login page.
Should check if the admin user has been created when login page appears. Redirect to register page if the admin user does not exist.
The login form should be compatible with autofill with password managers (1Password, etc.).
By design, there should be only one user in the database, which is the admin.

There should be 2 pages in the admin panel, one is the link management, another one is the settings page.
Use “Manage links” and “Settings” in English, “友情链接管理” and “设置” in Simplified Chinese, and “友情連結管理” and “設定” in Traditional Chinese. Apply these labels to navigation, headings and browser titles.
Enable approval only for pending live rows, deletion for live rows, and restoration for trash rows. Bulk controls act on the eligible subset of the selection.
Show a short bottom-right result toast using the operation and actual changed count. Keep persistent deployment confirmation and retry prompts separate from these results so neither replaces the other.
Show settings operation success messages as short bottom-right RSuite Message toasts. Keep errors next to the form or in the dialog where the user can retry. Use a specific API error code and include the affected field, import line and numeric bounds when known. Format the error in the client’s language from these structured values. Keep the API message readable for direct calls.
Use everyday language in toasts to explain what happened and what to do next. Keep recognizable terms such as “timed out” and “connection failed”, with diagnostic details in a supporting role. Describe a successful webhook trigger separately from deployment completion.
In the link management page, admin can view links stored in the database. Links should be displayed in a table with pagination.
Offer link import in an RSuite Modal. Follow NexT's linkgrid row format and tokenize tag arguments without executing templates. Keep addresses and optional fields as pasted, without applying rendering defaults or public-form limits to imports. Validate the whole batch, then insert new addresses as approved in one transaction. Skip exact duplicates, including URLs in the trash. Report the actual imported count and show skipped rows in a dialog with just the pasted site name and URL. Refresh the approved list only after additions, and wait for the results dialog to close before offering deployment.
Support fuzzy search and filters for all live links, pending review, approved links, and deleted links. Label the `all` and `deleted` filters “All” and “Deleted” in English, “全部” and “已删除” in Simplified Chinese, and “全部” and “已刪除” in Traditional Chinese.
Reset to page one on a search edit and fetch with the latest filters after 500 ms without input, including when the search is cleared. Wait for input method composition to finish before starting the timer. Apply any status change during that wait to the same request.
Show an RSuite `Placeholder.Grid` with an accessible localized loading status while waiting for search input or a list response. Keep the search and status controls available while loading, and ignore responses for superseded requests.
In the settings page, admin can update the password, setup or remove TOTP and Passkeys, and can manage the webhooks.
Keep TOTP, Passkey, and Webhook management under `/api/admin/v1/totp`, `/api/admin/v1/passkeys`, and `/api/admin/v1/webhooks` respectively, as defined in [APIS.md](APIS.md).
Load TOTP status, the Passkey list, the Webhook switch, and the Webhook list independently. Keep settings panels and forms visible. Use RSuite placeholders and localized loading status for pending data, and enable dependent actions once their data is ready. Retry a failed section independently.
Add passkeys without asking the admin for a name. Use a supplied API name first, then a known registration AAGUID display name, then the browser used to add the key, then a localized generic name.
The bundled lookup uses selected names from the [FIDO display metadata](https://fidoalliance.org/metadata/) and the [community transition snapshot](https://github.com/passkeydeveloper/passkey-authenticator-aaguids/blob/40e05b79b656d89798e41a0b6ed74eb37f2542f5/combined_aaguid.json).
Resolve names locally during registration and use them for display only. In the list, place the ghost Rename button in the theme's primary color immediately before the red ghost Remove button.
Keep password changes available while the username loads from `GET /api/admin/v1/session`. Use the username when available to support password-manager autofill.
Generate and persist independent installation-level keys for Hexo builds and TOTP encryption. Reuse them across restarts and replicas. Authenticated settings can reveal, copy and reset only the build key. A reset replaces it immediately and the interface explains how to update the build environment.
Encrypt TOTP seeds with the installation key using AES-256-GCM. Protect database backups as sensitive data because they contain both the key and ciphertext.
During authenticator setup, render the enrollment URI as a QR code in the browser above the manual setup key. Show both only while setup is in progress.
A recovery code should be generated when TOTP is enabled and stored as plain text in database.
Admin user must provide the current TOTP code when removing TOTP, and only remove TOTP when the code is correct.
Admin can view and re-generate the recovery code in the settings page.
Revoke all sessions except the current one when the password is successfully updated.

The table for storing the links should at least contain the following fields:
- ID as the auto incremental primary key
- Site name in text
- Site description in text
- Site URL in text (or URL format if supported), and should be unique (DB level constraint) and case-sensitive
- Site favicon in text (or URL format if supported), should be case-sensitive
- Is approved in boolean, false by default
- Deleted at in timestamp when deleted, null by default

Auditing is not needed.

Server should support calling external webhooks asynchronously.
And there should be a page in the admin panel for managing the webhooks, and a database table for them.
In the webhook settings section in the admin panel, should allow admin toggle if webhook is enabled.
When enabled, notify user in the admin panel when there's no webhook added.
Admin panel should ask if a deployment can be triggered with a toast when the list of approved links changed.
Should notify the admin if the call is successful with a toast.
When the webhook call failed, keep the previous changes untouched, notify the error message and which webhooks failed with a toast and prompt for retry.
There should be a button allowing the admin user manually trigger a deployment.
Triggering deployment manually requires a valid session.
Disable webhook call when no webhook configured.
Retrying a deployment calls all currently configured webhooks again.

On the UI side, admin panel should support both light and dark mode. Theme selection should be persisted in the browser. Fallback to light theme when not set.
Admin panel should support multi-language(`zh-hans`, `zh-hant`, `en`).
Use i18next and react-i18next with the bundled admin catalogs for translation, interpolation, and plural forms.
Language selection should be persisted in the browser. Detect automatically when the language setting is not persisted. Fallback to `en` when language detection failed.
Show the language control and theme switch side by side in the shared header on registration, login, link management, and settings.
Use an RSuite Dropdown with `appearance="subtle"` for the trigger button, a Font Awesome language icon, and a checkmark on the current language. Align its menu with the right edge of the button.
Use an RSuite Toggle for dark mode. The blue on state shows the solid Font Awesome moon, and the off state shows the regular sun.
Give both controls localized accessible names, support keyboard operation, and expose the selected language and switch state to assistive technology.
In the link management page, `select all` should only select items displayed on the current page. Clear selection when filter updated or another page is chosen.
The list showing the links should display both is approved and is deleted, in case the admin user want to confirm which state this record will turn to when recovering the deleted items.
Should use appropriate descriptive text in the list showing the links when there's no link can be displayed or when failed to fetch.
Confirmation toast should stay appeared until the admin user executed the action prompted on it or closed the toast manually with the close button on the toast.
Implement the admin panel with focused React components and shared context where components need the same state.
Under `packages/server/admin/src`, group route views in `pages/`, UI components in `components/`, providers in `context/`, and hooks in `hooks/`. Keep the HTTP client in `api/` and translation resources in `i18n/`.
Prefer RSuite controls and the default light and dark themes. Keep custom CSS for layout and details that require it.
Give Settings and Manage links the same content width.

Blogroll submissions should be soft-deleted, and hard-delete after 30 days.
In the admin page, there should be a Trash Bin-like section allowing the site owner revert any non-expired deletions.
Only remove the `deleted_at` when restoring, keep the approved status untouched.

Server should be able to support various databases (MySQL and PostgreSQL must be supported in the current phase) with pluggable approach,
and should be able to determine the database driver upon startup.
Database connection details can be provided by a connection string
or by environment variables (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_SCHEMA`, etc., prefixed by database type like `MYSQL` or `PG`).
Throw error when the database connection details has conflict (for example, providing `MYSQL_HOST` with `PG_DB_USER`).
Database connection should be pooled if possible.
Use Drizzle for database queries, transactions, and migrations. For a structure change, update the MySQL, PostgreSQL and D1 schemas, generate and review their migrations, and test all three engines. See [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) for the schema design, source locations, and initialization rules.
Apply reviewed migrations with `db:migrate` using a direct database connection. Docker and local Node run migrations at startup by default. Vercel uses `DATABASE_URL` for production migrations and at runtime. Cloudflare Workers use the native D1 binding `DB` and apply committed SQLite migrations with Wrangler before upload. Both runtimes check database readiness before serving requests. Use atomic D1 batches with SQL preconditions for writes that depend on earlier reads. Read the current build key and authentication state from D1 primary before serving cached data or granting access.
After the first release, keep deployment-time migrations compatible with the previous running version. Remove old columns in a later release after the previous version is gone.

Keep platform-specific entry points, configuration, and release scripts in the corresponding wrapper under `packages/server/`.

- `docker/` holds the Dockerfile and its matching ignore file. Build from the repository root.
- `vercel/` is the Vercel project root. Its configuration builds `index.mjs` with `@vercel/node` and rewrites requests to that entry point. The builder runs the wrapper's `vercel-build` script.
- `cloudflare/` is the Workers Builds root and holds its Wrangler configuration, Worker entry point, and package scripts. Run the `build` script for the admin assets, the `deploy` script for production migration followed by Worker upload, and the `preview` script to migrate and upload with an independent preview database.
  Read the required production ID from `D1_DATABASE_ID`. If `D1_PREVIEW_DATABASE_ID` is unset or blank, skip preview migration and upload successfully. Validate the selected ID and use it in a temporary Wrangler configuration. Preview must never fall back to the production database.

Keep the application core, admin sources, and database migrations shared. See the [deployment guide](README.md) for each platform's root and commands.

## Testing

- Use `node:test`
- Name files `*.test.js` and place them in the matching feature directory under `test/`
- Use jsdom for browser behavior and `test/integration/lifecycle.test.js` for Hexo and NexT generation behavior
- Add focused regression cases for behavior changes
- Verify empty installs, repeated and concurrent migrations, readiness, and interrupted MySQL DDL on both real database engines where applicable. Verify Docker startup, both cloud release gates, and D1 migrations and atomic batches in local Wrangler. Cover missing migrations, preview isolation, concurrent authentication and key reset across warmed instances.
- Exercise fresh and upgraded databases on both engines, concurrent startup, safe origin detection on each adapter, key reset across warmed instances, and TOTP without manual key setup. Include rejected proxy spoofing, password length boundaries, three-language UI and a NexT build with a reset key.
- Tests should cover at least 80% of the branches
- Tests should be scoped (e.g. `plugin:test`, `server:test`)
- Design tests based on situations that might occur in real life, don't over-design, don't over-protect
- If lifecycle tests report `Cannot find module 'css'`, check whether the workspace install supplies NexT 8.29.1 with its undeclared `css` dependency
- For a manual rendering check, install the local plugin in a Hexo site using NexT. Set `enable: true`, `blogrollPage`, `serverURL`, and `turnstileSiteKey` under `blogroll` in `_config.next.yml`. From the site root, run `pnpm exec hexo generate --bail` to generate pages or `pnpm exec hexo server` to preview the site. [Hexo commands](https://hexo.io/docs/commands.html)

## Setup commands

- Install deps: `pnpm install`
- Run tests: `pnpm test`

## Code style

- Respect .editorconfig
- JavaScript strict mode
- Single quotes
- Always semicolons
- Always add trailing comma when multiline
- Always add the final new line
- Use functional patterns when possible
- Keep plugin modules in CommonJS (`require`, `module.exports`)
- Kebab-case for filenames, camelCase for identifiers, SCREAMING_SNAKE_CASE for constants
- Update `en`, `zh-hans`, and `zh-hant` together when adding a translation key
- Prioritize reusing functions available in the Hexo framework and the NexT theme, as well as mature libraries that are still under active development; implement your own code only when absolutely necessary

## Commits and Pull Requests

- Use semantic commit message
- Keep changes focused
- In the pull request, explain the behavior change, report the checks you ran, link any related issue, and include screenshots when the rendered form or linkgrid changes visually
