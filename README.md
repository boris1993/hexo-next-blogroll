# Hexo NexT blogroll

The plugin adds a link exchange form and build-time blogroll entries to a Hexo site using NexT. The server stores submissions, serves the approved list, and hosts the admin portal for moderation and deployment webhooks.

## Set up the server

Create an empty MySQL or PostgreSQL database for the first release. Use a migration account that can manage schema objects and initialize their rows. On MySQL, that includes `DROP` for verification tables and `REFERENCES` for foreign keys. A separate application account needs read and write access to application tables and read access to the migration ledger. On PostgreSQL, both accounts must use the same application schema in their search path, usually `public`. After the first migration, grant the application account `USAGE` on its application schema and sequences, `USAGE` on `drizzle`, and `SELECT` on `drizzle.__drizzle_migrations`. See [database requirements](DATABASE_SCHEMA.md#startup-and-migrations).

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

Local startup applies pending migrations and creates the installation keys. For a database that already has project tables from development before Drizzle, create a new empty database and point `DATABASE_URL` to it. Keep database backups private because they contain the automatically managed keys.

### Docker

Build and run the image from the repository root. Put the server settings in an environment file and use a database address the container can reach.

```sh
docker build -f packages/server/docker/Dockerfile -t hexo-next-blogroll .
docker run --rm --env-file .env -e NODE_ENV=development -p 127.0.0.1:3000:3000 hexo-next-blogroll
```

The container runs migrations before opening port 3000. Read `docker logs <container>` if it exits before startup. To run only migrations, use the same image with an environment file containing the migration account's connection.

```sh
docker run --rm --env-file .env.migration hexo-next-blogroll node scripts/db-migrate.js
```

After migrating separately, use the application account in the normal container and set `BLOGROLL_AUTO_MIGRATE=false`. The server will still check that the database is ready.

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

Under **Settings → Build and Deployment**, set **Root Directory** to `packages/server/vercel`, enable **Include source files outside of the Root Directory in the Build Step**, and choose Node 24.x. Clear any previous Build Command or Output Directory override. The wrapper uses `@vercel/node` to build `index.mjs` and runs its `vercel-build` script before packaging the function. Under **Settings → Environment Variables**, enable **Automatically expose System Environment Variables** and add `ENABLE_EXPERIMENTAL_COREPACK=1`. Set `DATABASE_URL` to the limited application account, then add `TURNSTILE_SECRET_KEY` and a random `CRON_SECRET`. The server uses `CRON_SECRET` to authorize daily cleanup. Set the Preview `DATABASE_URL` to a separate database and initialize it with `pnpm --dir packages/server db:migrate` from the repository root using its migration account. [Vercel configuration](packages/server/vercel/vercel.json) · [Vercel monorepo settings](https://vercel.com/docs/monorepos/monorepo-faq#can-i-share-source-files-between-projects-are-shared-packages-supported) · [Vercel build settings](https://vercel.com/docs/builds/configure-a-build#corepack)

The production build runs `db:migrate` with `BLOGROLL_MIGRATION_DATABASE_URL`, the migration account's direct connection. Vercel exposes ordinary project secrets to Functions too. For Git releases, use the production build hook with a source that injects this variable only into the build. If your project uses dashboard variables alone, run the following from a linked checkout or a protected CI job with the variable supplied by its secret store. Use this as the production release entry point so each commit triggers one production deployment. [Vercel environment variables](https://vercel.com/docs/environment-variables) · [Vercel build-only CLI variables](https://vercel.com/docs/cli/deploy#build-env)

```sh
vercel deploy --prod --build-env "BLOGROLL_MIGRATION_DATABASE_URL=$BLOGROLL_MIGRATION_DATABASE_URL"
```

Check the deployment's **Build Logs** if the production migration fails. The Vercel function checks that the database is ready and returns `503` when initialization is incomplete.

### Cloudflare Workers

Create a Hyperdrive configuration for the application account with query caching disabled. Paste its ID into `hyperdrive` in the Wrangler configuration. Set `TURNSTILE_SECRET_KEY` under **Settings → Variables & Secrets**. MySQL origins must enable `STRICT_TRANS_TABLES` or `STRICT_ALL_TABLES` globally. The Worker uses a paid CPU budget for Argon2id and runs cleanup hourly. [Wrangler configuration](packages/server/cloudflare/wrangler.jsonc) · [Hyperdrive cache configuration](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/#disable-caching) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

Connect the Git repository and open **Settings → Build**. Set these values for the production branch.

| Setting | Value |
| --- | --- |
| Root directory | `packages/server/cloudflare` |
| Build command | `pnpm --dir .. run build` |
| Deploy command | `sh deploy.sh` |
| Build variable | `NODE_VERSION=24.22.1` |
| Build secret | `BLOGROLL_MIGRATION_DATABASE_URL`, the migration account's direct connection |

The deploy command runs the migration before uploading the Worker. If migration fails, open the deployment's **Build logs** in Cloudflare. For previews, initialize a separate database and put its Hyperdrive ID in `previews.hyperdrive`. Set the Preview Command to `pnpm --dir .. exec wrangler preview --config cloudflare/wrangler.jsonc` and keep production migration credentials scoped to production builds. [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Preview configuration](https://developers.cloudflare.com/workers/previews/configuration/)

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
