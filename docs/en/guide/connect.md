# Connect NexT

Before you start, have your service URL handy and sign in to its admin panel. You'll also need the Turnstile **Site Key**. If you haven't deployed the service, complete the first two steps in the [quick start](./getting-started.md).

## Install and configure the plugin

Check out the project on your computer. In **your Hexo blog directory**, run the following command with the actual path to the project's `packages/plugin` directory. If your blog builds on a hosted platform, make the plugin checkout available there too.

```sh
pnpm add /path/to/hexo-next-blogroll/packages/plugin
```

Add the following to your blog's `_config.next.yml`. Set `serverURL` to the base service URL without a path such as `/admin` or `/api`. Set `blogrollPage` to the folder for your blogroll page under `source`. For example, `friends` corresponds to `source/friends/index.md`.

```yaml
blogroll:
  enable: true
  serverURL: https://blogroll.example.com
  blogrollPage: friends
  turnstileSiteKey: YOUR_TURNSTILE_SITE_KEY
  lang: en
```

The form supports `zh-hans` (Simplified Chinese, the default), `zh-hant` (Traditional Chinese), and `en` (English). Use the public site key for `turnstileSiteKey`. Keep the private Turnstile secret in the server's `TURNSTILE_SECRET_KEY` setting.

## Add the tags to your blogroll page

If you need a new page, run `pnpm exec hexo new page friends`. Open `source/friends/index.md` and add the following.

```liquid
{% linkgrid %}
Example blog | https://example.com/ | A hand-written link | https://example.com/favicon.ico
{% generate_linkgrid %}
{% endlinkgrid %}

{% blogroll_submit_form %}
```

You can keep existing hand-written links where they are. Put `{% generate_linkgrid %}` on its own line inside the `linkgrid` or `lg` block where you want approved links to appear. Put `{% blogroll_submit_form %}` where you want the submission form. Use each tag once on the page named by `blogrollPage`. Replace the example row with your own link or remove it.

## Set the Hexo build secret

In the admin panel, go to **Settings → Build secret**, then click **Show** and **Copy**. Save the value as `BLOGROLL_BUILD_SECRET` in **the environment that builds your Hexo blog**. Store the actual key only as a secret in that environment.

- **Local builds**. Set the environment variable in your current terminal and run `pnpm exec hexo generate --bail` in that same terminal. For example, in Bash or zsh, run the following commands, paste the secret at the prompt, and press Enter to build.

  ```sh
  printf 'BLOGROLL_BUILD_SECRET: '
  stty -echo
  IFS= read -r BLOGROLL_BUILD_SECRET
  stty echo
  printf '\n'
  export BLOGROLL_BUILD_SECRET
  pnpm exec hexo generate --bail
  ```

- **GitHub Actions**. In your blog repository, open **Settings → Secrets and variables → Actions** and choose **New repository secret**. Add `BLOGROLL_BUILD_SECRET` and pass it to the Hexo step in your existing workflow. If your workflow already has a custom build command, keep it and add the `env` mapping. [GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

  ```yaml
  - name: Generate Hexo
    run: pnpm exec hexo generate --bail
    env:
      BLOGROLL_BUILD_SECRET: ${{ secrets.BLOGROLL_BUILD_SECRET }}
  ```

After building, open the blogroll page and look for the form. If you have no approved links, the generated list will be empty. Use the [quick start test](./getting-started.md#_3-connect-your-blog-and-test-it) to check submission, approval, and publication.
