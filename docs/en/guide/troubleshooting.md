# Troubleshooting

## The submission form is missing

In your Hexo blog directory, confirm that the plugin is installed and the site uses NexT. Open `_config.next.yml` and check that `blogroll.enable` is `true`. If `blogrollPage` is `friends`, add `{% blogroll_submit_form %}` once to `source/friends/index.md`. Put it outside the `linkgrid` block and outside any Markdown code block.

Run `pnpm exec hexo generate --bail` from the blog directory and check the output for errors. Then publish the newly generated pages. See [Connect your NexT blog](connect.md).

## Turnstile fails to load or verify

1. If the browser reports that verification failed to load, refresh the page. Check that JavaScript is enabled and the browser can reach `challenges.cloudflare.com`. If the problem affects just one browser, check whether an extension is blocking the widget. [Turnstile client error codes](https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/)
2. In the Cloudflare Turnstile widget, check that **Hostname Management** allows the hostname visitors use to open your blog. Include any preview hostname that needs the form. [Turnstile hostname management](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/)
3. Check that `turnstileSiteKey` in the blog's `_config.next.yml` and `TURNSTILE_SECRET_KEY` in the server's deployment environment belong to the same widget. Rebuild the blog after changing the site key. After changing the secret key, apply the updated environment variable to your server using your usual deployment process. [Turnstile keys](https://developers.cloudflare.com/turnstile/get-started/)
4. If the form says **Verification failed. Complete the verification and try again**, complete a fresh challenge before resubmitting. If it repeatedly says **The verification service is unavailable**, check the server logs, its secret key and its connection to Cloudflare's verification service.

## The site URL has already been submitted

Search for the URL in **Manage links** under **All** and **Deleted**. You can review a pending submission directly. A deleted submission can be restored within 30 days. Confirm it appears under **Approved** if you want it published. The server also treats URLs that normalize to the same address as duplicates, such as URLs that differ only in the capitalization of the domain. See [Manage links](manage.md).

## Hexo reports a missing secret or HTTP 401

- If the log says `BLOGROLL_BUILD_SECRET is required`, set the secret as an environment variable available to the Hexo generation step. If you saved it in your hosting platform, check that the workflow also passes it to the build step.
- If the log shows `HTTP 401`, check that `serverURL` in `_config.next.yml` points to the intended server. In that server's admin portal, open **Settings**, find **Build secret** and click **Show**, then **Copy**. Update `BLOGROLL_BUILD_SECRET` with the current value. After a reset, update every environment that builds the blog.
- If the log says the approved links could not be requested, check whether the build environment can reach the server directly. Set `serverURL` to the server's base HTTPS URL, such as `https://blogroll.example.com`, without a path such as `/admin`.

Run the blog build again after updating the settings. See [Connect your NexT blog](connect.md) and [Manage your account and secrets](account.md).

## An approved link is missing from the live blog

1. Check that the link appears under **Approved** in **Manage links**. If it appears only under **Deleted**, restore it first.
2. Make sure `blogrollPage` points to the correct folder. The folder's `index.md` should contain one `{% generate_linkgrid %}` marker inside the intended `linkgrid` block.
3. Run the Hexo build and publishing workflow again after approving the link. Check the build log and deployment result at your blog host. Confirm the deployment reached the production site you are opening, then refresh the live page. See [Publish your blogroll](publish.md).

## The admin portal returns HTTP 503

If you see `DATABASE_UNAVAILABLE` or a message that the database is unavailable, try again. If the error persists, check the database configuration and migration status for the platform running the blogroll server.

- **Vercel**. Open **Build Logs** for the latest server deployment. Check that the migration succeeded and that `DATABASE_URL` points to the correct database for that environment. [Deploy to Vercel](deploy/vercel.md)
- **Cloudflare Workers**. Open the server Worker's build and deployment logs. Check that the D1 migration succeeded and the deployment is bound to the D1 database for the selected environment. Production and preview each use a separate database. [Deploy to Cloudflare Workers](deploy/cloudflare.md)
- **Docker or Node**. If the process exits or never starts listening, check the container or process startup logs for database connection, permission or migration errors. [Deploy with Docker](deploy/docker.md) · [Run with Node](deploy/node.md)

After fixing the connection or migration, reopen the portal and confirm you can sign in and load the links.

## A deployment webhook fails

- If **Deploy now** is unavailable, open **Settings**, find **Deployment webhooks**, turn on **Enable deployment webhooks** and add at least one hook.
- If the host did not accept the trigger, use the failed hook name and HTTP status to check the URL, branch and whether the hook is still active. To replace it, click **Edit** next to the hook, enter the new HTTPS URL and click **Save changes**.
- If the connection failed, check that the blog host is available and the server can reach the hook. If the trigger timed out, check whether the blog host already started a build before retrying.

After fixing the issue, click **Retry all webhooks** if needed. This calls every currently configured hook again. Once the triggers succeed, verify that the build and deployment finish at your blog host. See [Publish your blogroll](publish.md).
