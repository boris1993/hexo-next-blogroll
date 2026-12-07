# Deploy to Vercel

[![Deploy to Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fboris1993%2Fhexo-next-blogroll&root-directory=packages%2Fserver%2Fvercel&env=DATABASE_URL,TURNSTILE_SECRET_KEY,CRON_SECRET,ENABLE_EXPERIMENTAL_COREPACK&envDefaults=%7B%22ENABLE_EXPERIMENTAL_COREPACK%22%3A%221%22%7D)

## Before you deploy

Create an empty MySQL or PostgreSQL database and copy its direct connection URL from your database provider. Vercel uses the same account to migrate the database during production builds and to access the data at runtime. Give the account permission to change the schema and read and write data. Have your blog's Turnstile widget secret ready. See [Getting started](../getting-started.md).

## Create the project

1. Click the deploy button to copy the project to your Git account.
2. In **Settings → Build and Deployment**, confirm that **Root Directory** is `packages/server/vercel`, enable **Include source files outside of the Root Directory in the Build Step**, and choose Node.js **24.x**. Leave **Build Command** and **Output Directory** on their defaults so the project's `vercel-build` script builds the admin portal and runs production migrations. See [Vercel's monorepo settings](https://vercel.com/docs/monorepos/monorepo-faq#can-i-share-source-files-between-projects-are-shared-packages-supported).
3. In **Settings → Environment Variables**, enable **Automatically expose System Environment Variables** and confirm that the following variables are set for Production.

| Variable | What to enter |
| --- | --- |
| `DATABASE_URL` | The direct connection URL of the empty database. |
| `TURNSTILE_SECRET_KEY` | Your Turnstile widget's **Secret Key**. |
| `CRON_SECRET` | A random value generated with `openssl rand -hex 32` for Vercel's daily cleanup job. |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` so Vercel uses the pnpm version specified by the project. |

Save the settings and deploy. If the first build has already started, choose **Redeploy** in **Deployments**. When deployment succeeds, open the assigned HTTPS URL, register and sign in as the administrator, then [connect your Hexo site](../connect.md).

If the build fails, check that deployment's **Build Logs** for migration errors. If the service returns `503`, confirm that the production migrations ran and see [Troubleshooting](../troubleshooting.md).

## Optional preview environment

Set a separate `DATABASE_URL` in the Vercel **Preview** environment. Preview builds skip migrations. Set the variable locally to the preview database's direct connection URL and run the following command from the repository root before deploying a preview.

```sh
pnpm --dir packages/server db:migrate
```

If the preview site will accept link submissions, also set its `TURNSTILE_SECRET_KEY` in **Preview**. See [Vercel environment variables](https://vercel.com/docs/environment-variables).

## Import an existing repository manually

If you already have a copy of the project repository, choose **Add New → Project** in Vercel. Find your repository, click **Import**, and use the same settings above to create the project.
