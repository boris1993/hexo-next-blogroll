# 部署到 Vercel

[![部署到 Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fboris1993%2Fhexo-next-blogroll&root-directory=packages%2Fserver%2Fvercel&env=DATABASE_URL,TURNSTILE_SECRET_KEY,CRON_SECRET,ENABLE_EXPERIMENTAL_COREPACK&envDefaults=%7B%22ENABLE_EXPERIMENTAL_COREPACK%22%3A%221%22%7D)

## 部署前准备

创建一个空的 MySQL 或 PostgreSQL 数据库，复制数据库提供商给出的直连地址。Vercel 在生产构建时用它迁移数据库，运行时也用同一个账号访问数据。请给该账号修改表结构、读写数据的权限。准备博客使用的 Turnstile 小组件密钥，见[快速开始](../getting-started.md)。

## 创建项目

1. 点击部署按钮，将项目复制到你的 Git 账号。
2. 在 **Settings → Build and Deployment** 确认 **Root Directory** 为 `packages/server/vercel`，启用 **Include source files outside of the Root Directory in the Build Step**，选择 Node.js **24.x**。使用默认 **Build Command** 和 **Output Directory**，由项目自带的 `vercel-build` 脚本构建后台并执行生产迁移。见 [Vercel 的仓库配置说明](https://vercel.com/docs/monorepos/monorepo-faq#can-i-share-source-files-between-projects-are-shared-packages-supported)。
3. 在 **Settings → Environment Variables** 启用 **Automatically expose System Environment Variables**，确认已为生产环境填写以下变量。

| 变量 | 填写内容 |
| --- | --- |
| `DATABASE_URL` | 空数据库的直连地址。 |
| `TURNSTILE_SECRET_KEY` | Turnstile 小组件的 **Secret Key**。 |
| `CRON_SECRET` | 用 `openssl rand -hex 32` 生成一个随机值，供 Vercel 每日清理任务使用。 |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1`，让 Vercel 使用项目指定的 pnpm 版本。 |

保存设置后部署。如果首次构建已经开始，可以在 **Deployments** 中选择 **Redeploy**。部署成功后打开分配的 HTTPS 地址，注册并登录管理员账号，然后[接入 NexT](../connect.md)。

构建失败时，从该次部署的 **Build Logs** 查看迁移错误。访问服务返回 `503` 时，确认生产迁移已完成，并查看[常见问题](../troubleshooting.md)。

## 可选：预览环境

在 Vercel 的 **Preview** 环境中配置单独的 `DATABASE_URL`。预览构建会跳过迁移。先在本地把该变量设置为预览数据库的直连地址，从仓库根目录执行以下命令，再部署预览。

```sh
pnpm --dir packages/server db:migrate
```

预览站点需要接收友情链接申请时，在 **Preview** 环境中另填对应的 `TURNSTILE_SECRET_KEY`。见 [Vercel 环境变量](https://vercel.com/docs/environment-variables)。

## 手动导入已有仓库

如果你已经有项目的仓库副本，可以在 Vercel 选择 **Add New → Project**，找到该仓库并点击 **Import**，参照上面的设置创建项目。
