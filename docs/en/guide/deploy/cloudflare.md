# Deploy to Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fboris1993%2Fhexo-next-blogroll)

## Start with the deploy button

1. Click the deploy button and connect your Git account. Cloudflare copies the full repository, reads the root `wrangler.json`, creates a D1 database and binds it as `DB`. See the [Cloudflare deploy button documentation](https://developers.cloudflare.com/workers/platform/deploy-buttons/#automatic-resource-provisioning).
2. In the deploy form, confirm that **Root directory** is the repository root, **Build command** is `pnpm run build`, and **Deploy command** is `pnpm run deploy`. The deploy command migrates D1 before uploading the Worker. See [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).
3. Under **Settings → Build → Build variables and secrets** on the Worker, set `NODE_VERSION=24.22.1`. Under **Build → API token**, select a token that can deploy the Worker and has **Account → D1 → Edit** for the account. Check the token permissions because D1 migrations need write access. See the [build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) and [build API token](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token) documentation.
4. Under **Settings → Variables & Secrets** on the Worker, add the runtime secret `TURNSTILE_SECRET_KEY`. Use the **Secret Key** of your blog's Turnstile widget. See [Getting started](../getting-started.md).
5. When deployment succeeds, open the Worker's HTTPS URL, register and sign in as the administrator, then [connect your Hexo site](../connect.md).

In the button flow, the deploy script uses the D1 ID Cloudflare writes into the root Wrangler configuration for the production binding. If the first build runs before the token is configured or cannot find the database, fix the settings and redeploy. Check **Build Logs** for the error. If you need to provide the database manually, follow the manual setup below.

If registration or password sign-in exceeds the Workers Free CPU limit, use Workers Paid. See [Workers CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time) and [Troubleshooting](../troubleshooting.md).

## Optional isolated previews

Create a separate D1 database in the same Cloudflare account, for example `hexo-blogroll-preview`. Under **Settings → Build**, add its ID as the preview build secret `D1_PREVIEW_DATABASE_ID`, and set **Preview command** to `pnpm run preview`. The preview command migrates and binds only the designated preview database. Leave the preview ID blank to skip the preview deployment.

If the dashboard shows **Set up Worker Previews**, complete that setup first. If the preview site will accept link submissions, add its `TURNSTILE_SECRET_KEY` under **Settings → Variables & Secrets → Previews Base**. See [Worker preview configuration](https://developers.cloudflare.com/workers/previews/configuration/).

## Connect an existing Worker manually

To connect your repository to an existing Worker manually, open **Storage & databases → D1** in the same Cloudflare account, create an empty database and copy its ID. Set **Root directory** to `packages/server/cloudflare`. Under **Build variables and secrets**, paste the database ID as `D1_DATABASE_ID`, then use the build command, deploy command, Node.js version, token permissions, and runtime secret from the previous steps. This directory has its own Wrangler configuration. The deploy script reads the database ID from the build secret, migrates the database and binds it as `DB`. See [Create a D1 database](https://developers.cloudflare.com/d1/get-started/).
