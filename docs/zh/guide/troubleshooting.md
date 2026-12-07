# 常见问题排查

## 友情链接页没有申请表单

在 Hexo 博客目录确认已安装插件，且主题为 NexT。打开 `_config.next.yml`，检查 `blogroll.enable` 是否为 `true`。如果 `blogrollPage` 是 `friends`，请在 `source/friends/index.md` 中添加一次 `{% blogroll_submit_form %}`，放在 `linkgrid` 标签块外且不要放在代码块中。

从博客目录运行 `pnpm exec hexo generate --bail`，查看输出是否报错，随后发布本次生成的页面。详见[连接 NexT 博客](connect.md)。

## Turnstile 无法加载或验证失败

1. 如果浏览器提示验证码加载失败，刷新页面，确认已启用 JavaScript 且能访问 `challenges.cloudflare.com`。如果只有某个浏览器遇到这个问题，检查扩展是否拦截了验证组件。[Turnstile 浏览器错误说明](https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/)
2. 在 Cloudflare 的 Turnstile 小组件中，确认 **Hostname Management** 已允许访客打开博客时使用的主机名，包括需要使用表单的预览域名。[Turnstile 主机名管理](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/)
3. 核对博客 `_config.next.yml` 中的 `turnstileSiteKey` 与后台部署环境中的 `TURNSTILE_SECRET_KEY` 来自同一个小组件。改了站点密钥后重新构建博客。改了服务端密钥后按部署方式应用新的环境变量。[Turnstile 密钥说明](https://developers.cloudflare.com/turnstile/get-started/)
4. 如果提交时提示 **验证失败，请重新验证后重试**，重新完成验证再提交。如果反复提示 **验证服务暂时不可用，请稍后重试**，检查后台日志、服务端密钥和后台到 Cloudflare 验证服务的连通性。

## 提示此网站地址已提交过申请

用网址在 **友情链接管理** 的 **全部** 和 **已删除** 中搜索。待审核的链接可以直接审核。已删除的链接可在 30 天内恢复，需要上线时再确认其状态为 **已批准**。后台也会将按规则整理后相同的网址视为重复，例如域名大小写不同的网址。详见[管理友情链接](manage.md)。

## Hexo 构建提示缺少密钥或返回 401

- 日志显示 `BLOGROLL_BUILD_SECRET is required` 时，将密钥设置为 Hexo 生成步骤可以读取的环境变量。仅在平台上创建密钥时，还应确认工作流把它传给构建步骤。
- 日志显示 `HTTP 401` 时，核对 `_config.next.yml` 中的 `serverURL` 是否指向正确的后台。在同一个后台打开 **设置** 中的 **构建密钥**，点击 **显示** 和 **复制**，用当前值更新 `BLOGROLL_BUILD_SECRET`。重置密钥后尤其需要更新每个构建环境。
- 日志显示无法请求已批准链接时，检查 Hexo 构建环境能否直接连接后台地址。将 `serverURL` 设为后台的 HTTPS 根地址，例如 `https://blogroll.example.com`，去掉 `/admin` 等路径。

更新后重新运行博客构建。详见[连接 NexT 博客](connect.md)和[账号与密钥](account.md)。

## 已批准的链接在博客上没有出现

1. 在 **友情链接管理** 的 **已批准** 中确认链接存在。如果只在 **已删除** 中找到它，请先恢复。
2. 核对 `blogrollPage` 指向正确的目录，并确认该目录的 `index.md` 在目标 `linkgrid` 标签块里包含一次 `{% generate_linkgrid %}`。
3. 在后台批准之后，重新运行博客的 Hexo 生成和发布流程。检查构建日志和博客平台的部署结果。确认发布到了正在访问的正式站点，再刷新线上页面。详见[发布友情链接](publish.md)。

## 后台返回 503

如果看到 `DATABASE_UNAVAILABLE` 或后台提示暂时无法访问数据库，先重试一次。反复出现时，按后台的部署方式检查数据库配置与迁移是否完成。

- **Vercel**：打开后台项目最近一次部署的 **Build Logs**，确认迁移成功且对应环境的 `DATABASE_URL` 指向正确的数据库。[Vercel 部署](deploy/vercel.md)
- **Cloudflare Workers**：查看后台 Worker 的构建和部署日志，确认 D1 迁移成功，部署绑定到了所选环境的 D1 数据库。正式环境和预览环境各用独立数据库。[Cloudflare Workers 部署](deploy/cloudflare.md)
- **Docker 或 Node**：如果进程退出或一直没有开始监听，查看容器或进程的启动日志，检查数据库连通性、账号权限和迁移结果。[Docker 部署](deploy/docker.md) · [Node 部署](deploy/node.md)

解决连接或迁移问题后，再打开后台确认可以登录和加载链接。

## 部署 Webhook 失败

- 如果 **立即部署** 不可用，在 **设置** 的 **部署 Webhook** 中打开 **启用部署 Webhook**，并添加至少一个钩子。
- 如果提示对方服务未接受触发，按提示中的名称和 HTTP 状态核对博客项目的钩子地址、分支和有效性。如需替换，点击该钩子的 **编辑**，输入新的 HTTPS 地址并点 **保存更改**。
- 如果提示连接失败，检查博客平台是否可用以及后台是否能访问该地址。如果触发超时，先看博客平台有没有启动对应的构建，再决定是否重试。

修正问题后，按需点击 **重试全部 Webhook**。它会再次调用所有当前配置的钩子。收到成功提示后，还需在博客平台确认构建和发布完成。详见[发布友情链接](publish.md)。
