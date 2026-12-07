# 接入 NexT

开始前，准备好服务的根地址，并登录后台。你还需要创建 Turnstile 时获得的 **Site Key**。如果尚未部署服务，请先完成[快速上手](./getting-started.md)的前两步。

## 安装并配置插件

把项目检出到电脑上。在 **Hexo 博客的目录**中执行以下命令，将示例路径替换为你电脑上 `packages/plugin` 的实际路径。如果博客在构建平台上生成，也要让该环境能够访问这份插件源码。

```sh
pnpm add /path/to/hexo-next-blogroll/packages/plugin
```

在博客的 `_config.next.yml` 中加入下方配置。把 `serverURL` 换成服务根地址，省略 `/admin`、`/api` 等路径。把 `blogrollPage` 换成友情链接页在 `source` 下的目录名。例如 `friends` 对应 `source/friends/index.md`。

```yaml
blogroll:
  enable: true
  serverURL: https://blogroll.example.com
  blogrollPage: friends
  turnstileSiteKey: YOUR_TURNSTILE_SITE_KEY
  lang: zh-hans
```

表单语言可选 `zh-hans`（简体中文，默认）、`zh-hant`（繁体中文）或 `en`（英文）。`turnstileSiteKey` 使用公开的站点密钥，Turnstile 私钥只放在服务端的 `TURNSTILE_SECRET_KEY` 中。

## 在友情链接页放置标签

如果还没有友情链接页，可以运行 `pnpm exec hexo new page friends`。打开 `source/friends/index.md`，添加下列内容。

```liquid
{% linkgrid %}
示例博客 | https://example.com/ | 这是一条手写链接 | https://example.com/favicon.ico
{% generate_linkgrid %}
{% endlinkgrid %}

{% blogroll_submit_form %}
```

已有手写链接可以留在原处。把 `{% generate_linkgrid %}` 单独放在选定的 `linkgrid` 或 `lg` 区块里，自动生成的链接就会出现在那里。把 `{% blogroll_submit_form %}` 放在希望呈现表单的位置。两个标签各用一次，并放在 `blogrollPage` 对应的页面。示例中的手写链接可以换成你自己的链接，也可以删掉。

## 设置 Hexo 构建密钥

在后台打开 **设置 → 构建密钥**，点击 **显示** 和 **复制**。将密钥保存到 **生成 Hexo 博客的环境**，变量名为 `BLOGROLL_BUILD_SECRET`。请让真实密钥留在构建环境的秘密变量中。

- **本地生成**：在当前终端设置环境变量后，在同一个终端运行 `pnpm exec hexo generate --bail`。例如在 Bash 或 zsh 中，可以先运行下面的命令，按提示粘贴密钥并回车，再生成博客。

  ```sh
  printf 'BLOGROLL_BUILD_SECRET: '
  stty -echo
  IFS= read -r BLOGROLL_BUILD_SECRET
  stty echo
  printf '\n'
  export BLOGROLL_BUILD_SECRET
  pnpm exec hexo generate --bail
  ```

- **GitHub Actions**：打开博客仓库的 **Settings → Secrets and variables → Actions**，点击 **New repository secret**，以 `BLOGROLL_BUILD_SECRET` 为名保存密钥。在现有工作流中，把密钥传给运行 Hexo 的步骤。如果你的工作流使用自定义构建命令，保留原命令并添加 `env` 即可。[GitHub Actions 密钥说明](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

  ```yaml
  - name: Generate Hexo
    run: pnpm exec hexo generate --bail
    env:
      BLOGROLL_BUILD_SECRET: ${{ secrets.BLOGROLL_BUILD_SECRET }}
  ```

构建后打开友情链接页检查表单。没有已批准链接时，生成位置会是空的。可以用[快速上手里的测试步骤](./getting-started.md#_3-接入博客并验证)确认提交、批准和发布都能走通。
