# Hexo NexT blogroll

The plugin adds a link exchange form and build-time blogroll entries to a Hexo site using NexT. The server stores submissions, serves the approved list, and hosts the admin portal for moderation and deployment webhooks.

## Set up the server

Use an empty MySQL or PostgreSQL database. The database account needs privileges to apply the schema and read or write its tables. The server applies pending migrations before serving requests. See [database requirements](DATABASE_SCHEMA.md#startup-and-migrations).

| Environment variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://user:password@host/database` or `mysql://user:password@host/database`. Add `?sslmode=verify-full` when the connection requires certificate-verified TLS. |
| `ADMIN_ORIGIN` | Public HTTPS origin of the portal, including a port if applicable. For local development, use `http://localhost:3000`. |
| `BLOGROLL_BUILD_SECRET` | Random shared secret supplied to the server and to the Hexo build environment. |
| `TURNSTILE_SECRET_KEY` | Secret key for the Cloudflare Turnstile widget used by NexT. |
| `TOTP_ENCRYPTION_KEY` | Persistent base64 value from `openssl rand -base64 32`, shared by all service instances. |

For a local server, export the settings and run the following from the repository root with Node 24.22.1 or later in the 24.x series and pnpm 12.21.0.

```sh
pnpm install --frozen-lockfile
pnpm --dir packages/server build
pnpm --dir packages/server start
```

Open `/admin/login` on the configured origin to create the first admin account. The portal prompts for sign-in after registration.

### Docker

Build and run the image from the repository root. Put the server settings in an environment file and use a database address the container can reach.

```sh
docker build -f packages/server/Dockerfile -t hexo-next-blogroll .
docker run --rm --env-file .env -p 127.0.0.1:3000:3000 hexo-next-blogroll
```

For production, terminate HTTPS at a reverse proxy and set `ADMIN_ORIGIN` to that public origin. For an HTTP-only local smoke test, also pass `-e NODE_ENV=development` to `docker run`. The service runs trash and credential cleanup at startup and hourly.

### Vercel

Set the project root to `packages/server` and choose Node 24.x. Set `ENABLE_EXPERIMENTAL_COREPACK=1` so the build uses pnpm 12.21.0 and the workspace lockfile. The project builds the portal, serves its assets, and routes the admin pages and APIs to one Node function. [Vercel configuration](packages/server/vercel.json) · [Vercel build settings](https://vercel.com/docs/builds/configure-a-build#corepack)

Add the server settings and a random `CRON_SECRET` to the project environment. The configuration runs daily maintenance against the same database. The maintenance route checks `CRON_SECRET` before purging expired rows.

### Cloudflare Workers

Build the portal with `pnpm --dir packages/server build`. Create a Hyperdrive configuration with query caching disabled for the external MySQL or PostgreSQL database, then put its ID in the Wrangler configuration. The Worker reads its connection from `HYPERDRIVE`. Wrangler binds the built portal as `ASSETS` and configures hourly cleanup. MySQL origins must enable `STRICT_TRANS_TABLES` or `STRICT_ALL_TABLES` globally. [Wrangler configuration](packages/server/cloudflare/wrangler.jsonc) · [Hyperdrive cache configuration](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/#disable-caching)

Set `ADMIN_ORIGIN` to the Worker HTTPS origin and set `BLOGROLL_BUILD_SECRET`, `TURNSTILE_SECRET_KEY`, and `TOTP_ENCRYPTION_KEY` as Worker secrets. Deploy with `wrangler deploy --config packages/server/cloudflare/wrangler.jsonc`. The configuration uses a paid Workers CPU budget for Argon2id password hashing. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

## Connect a NexT site

Install the plugin package in the Hexo site. To test with a local checkout, run `pnpm add /path/to/hexo-next-blogroll-generator/packages/plugin` from the site directory.

Add the configuration to the site's `_config.next.yml`.

```yaml
blogroll:
  enable: true
  serverURL: https://blogroll.example.com
  blogrollPage: friends
  turnstileSiteKey: YOUR_TURNSTILE_SITE_KEY
  lang: en
```

Place the tags in `source/friends/index.md`. The generator inserts approved links at the marker and preserves manually written rows.

```liquid
{% linkgrid %}
Example | https://example.com/ | A manual link | https://example.com/favicon.ico
{% generate_linkgrid %}
{% endlinkgrid %}

{% blogroll_submit_form %}
```

Set the shared `BLOGROLL_BUILD_SECRET` in the Hexo build environment and run `pnpm exec hexo generate --bail`. Keep both server secrets and the build secret out of the theme configuration and published site files.

## Run tests

Run `pnpm test`. To include the real database integration tests, set `TEST_MYSQL_URL` and `TEST_PG_URL` for disposable database instances. The test users need permission to create and drop isolated test databases.

To also exercise the Cloudflare runtime, build the admin UI and set `TEST_WRANGLER` to the path to the Wrangler executable before running the suite.
