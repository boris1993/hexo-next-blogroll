# Hexo NexT blogroll

The plugin adds a link exchange form and build-time blogroll entries to a Hexo site using NexT. The server stores submissions, serves the approved list, and hosts the admin portal for moderation and deployment webhooks.

## Set up the server

Use an empty MySQL or PostgreSQL database for a new installation. The database account needs privileges to apply the schema and read or write its tables. The server applies pending migrations and creates its keys before serving requests. See [database requirements](DATABASE_SCHEMA.md#startup-and-migrations).

| Environment variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://user:password@host/database` or `mysql://user:password@host/database`. Add `?sslmode=verify-full` when the connection requires certificate-verified TLS. |
| `TURNSTILE_SECRET_KEY` | Secret key for the Cloudflare Turnstile widget used by NexT. |

For a local server, export the settings and run the following from the repository root with Node 24.22.1 or later in the 24.x series and pnpm 12.21.0.

```sh
pnpm install --frozen-lockfile
pnpm --dir packages/server build
pnpm --dir packages/server start
```

Open `http://localhost:3000` to create the first admin account. The portal prompts for sign-in after registration.

Before upgrading, stop all old server instances. Keep their `BLOGROLL_BUILD_SECRET` and `TOTP_ENCRYPTION_KEY` in place for the first successful startup so any existing build key and authenticator enrollment can be imported. Run the upgraded version everywhere before resetting the build key. You can remove those two server variables and `ADMIN_ORIGIN` after verifying sign-in and a Hexo build. Keep database backups private because they contain the automatically managed keys.

### Docker

Build and run the image from the repository root. Put the server settings in an environment file and use a database address the container can reach.

```sh
docker build -f packages/server/Dockerfile -t hexo-next-blogroll .
docker run --rm --env-file .env -e NODE_ENV=development -p 127.0.0.1:3000:3000 hexo-next-blogroll
```

If your Docker engine forwards the published port through its bridge gateway and the app returns `403`, add that gateway's IP to `TRUSTED_PROXY_IPS` for the local container. For native local development, run the server directly as shown above.

For production, keep the application port private and have your HTTPS proxy connect from a fixed address. Set `TRUSTED_PROXY_IPS` to the proxy address as seen by the application, for example `172.28.0.2` for a proxy at that address on the same private Docker network. For a dual-stack connection, list the proxy's exact IPv4 and IPv6 addresses separated by a comma. Configure the proxy to accept requests for your admin hostname and reject unmatched hostnames. The HTTPS server block in Nginx can use the following location, where `blogroll` is the application container name. The service runs trash and credential cleanup at startup and hourly.

```nginx
location / {
    proxy_pass http://blogroll:3000;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### Vercel

Set the project root to `packages/server` and choose Node 24.x. Set `ENABLE_EXPERIMENTAL_COREPACK=1` so the build uses pnpm 12.21.0 and the workspace lockfile. The project builds the portal, serves its assets, and routes the admin pages and APIs to one Node function. [Vercel configuration](packages/server/vercel.json) · [Vercel build settings](https://vercel.com/docs/builds/configure-a-build#corepack)

Add the server settings and a random `CRON_SECRET` to the project environment. The configuration runs daily maintenance against the same database. The maintenance route checks `CRON_SECRET` before purging expired rows.

### Cloudflare Workers

Build the portal with `pnpm --dir packages/server build`. Create a Hyperdrive configuration with query caching disabled for the external MySQL or PostgreSQL database, then put its ID in the Wrangler configuration. The Worker reads its connection from `HYPERDRIVE`. Wrangler binds the built portal as `ASSETS` and configures hourly cleanup. MySQL origins must enable `STRICT_TRANS_TABLES` or `STRICT_ALL_TABLES` globally. [Wrangler configuration](packages/server/cloudflare/wrangler.jsonc) · [Hyperdrive cache configuration](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/#disable-caching)

Set `TURNSTILE_SECRET_KEY` as a Worker secret. Deploy with `wrangler deploy --config packages/server/cloudflare/wrangler.jsonc`. The configuration uses a paid Workers CPU budget for Argon2id password hashing. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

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

In the admin portal, open **Settings → Build secret**, then click **Show** and **Copy**. Paste the value into a secret named `BLOGROLL_BUILD_SECRET` in your Hexo build environment. On GitHub Actions, add it under **Settings → Secrets and variables → Actions** and pass it to the build step as `BLOGROLL_BUILD_SECRET`. Run `pnpm exec hexo generate --bail` with that environment variable available to Hexo. Keep the key out of the theme configuration and published files. If you reset the key, copy the new value before building again.

## Run tests

Run `pnpm test`. To include the real database integration tests, set `TEST_MYSQL_URL` and `TEST_PG_URL` for disposable database instances. The test users need permission to create and drop isolated test databases.

To also exercise the Cloudflare runtime, build the admin UI and set `TEST_WRANGLER` to the path to the Wrangler executable before running the suite.
