# 部署到 Cloudflare Workers

[![部署到 Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fboris1993%2Fhexo-next-blogroll)

## 从部署按钮开始

1. 点击部署按钮并连接 Git 账号。Cloudflare 会复制整个仓库，读取根目录的 `wrangler.json`，创建 D1 数据库并将它绑定为 `DB`。见 [Cloudflare 部署按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/#automatic-resource-provisioning)。
2. 在部署表单中确认 **Root directory** 为仓库根目录，**Build command** 为 `pnpm run build`，**Deploy command** 为 `pnpm run deploy`。部署命令先迁移 D1，再发布 Worker。见 [Workers Builds 配置](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)。
3. 在 Worker 的 **Settings → Build → Build variables and secrets** 设置 `NODE_VERSION=24.22.1`。在 **Build → API token** 选择能部署该 Worker 且具有该账号 **Account → D1 → Edit** 权限的令牌。请核对所选令牌的权限，D1 迁移需要写入数据库。见 [构建镜像](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)和[构建令牌](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token)。
4. 在 Worker 的 **Settings → Variables & Secrets** 添加运行时密钥 `TURNSTILE_SECRET_KEY`，值为博客使用的 Turnstile 小组件 **Secret Key**。见[快速开始](../getting-started.md)。
5. 部署成功后打开 Worker 的 HTTPS 地址，注册并登录管理员账号，然后[连接 Hexo 站点](../connect.md)。

使用按钮时，部署脚本从 Cloudflare 写入根目录 Wrangler 配置的真实 D1 ID 读取生产绑定。如果首次构建未配置令牌或找不到数据库，在修正设置后重新部署。可以在 **Build Logs** 查看错误。如果需要手动提供数据库，请使用本文末尾的手动配置。

若 Workers Free 的 CPU 限额导致密码注册或登录失败，请使用 Workers Paid。见 [Workers CPU 限额](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)和[常见问题](../troubleshooting.md)。

## 可选：隔离预览数据库

在同一个 Cloudflare 账号下另建一个 D1 数据库，例如 `hexo-blogroll-preview`。在 **Settings → Build** 下把该数据库的 ID 填入预览构建密钥 `D1_PREVIEW_DATABASE_ID`，将 **Preview command** 设为 `pnpm run preview`。预览命令只会迁移并绑定指定的预览数据库。预览 ID 留空时跳过预览发布。

如果控制台显示 **Set up Worker Previews**，先完成该设置。预览环境需要接受友情链接申请时，在 **Settings → Variables & Secrets → Previews Base** 添加预览用的 `TURNSTILE_SECRET_KEY`。见 [Worker 预览配置](https://developers.cloudflare.com/workers/previews/configuration/)。

## 手动连接已有 Worker

如果要手动将仓库连接到已有的 Worker，请在同一个 Cloudflare 账号的 **Storage & databases → D1** 创建空数据库并复制它的 ID。将 **Root directory** 设为 `packages/server/cloudflare`。在 **Build variables and secrets** 粘贴数据库 ID 为 `D1_DATABASE_ID`，然后沿用前面的构建命令、部署命令、Node.js 版本、令牌权限和运行时密钥设置。该目录自带 Wrangler 配置。部署脚本会从构建密钥读取数据库 ID，再迁移并绑定 `DB`。见 [D1 创建步骤](https://developers.cloudflare.com/d1/get-started/)。
