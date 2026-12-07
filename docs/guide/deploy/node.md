# 在本机运行 Node.js 服务

安装 Node.js 24.22.1 或 24.x 系列的更新版本，以及 pnpm 12.21.0。准备一个空的 MySQL 或 PostgreSQL 数据库和博客使用的 Turnstile 小组件密钥。见[快速开始](../getting-started.md)。

## 构建并启动

在终端设置以下环境变量，并将示例值换成自己的配置。`DATABASE_URL` 使用允许修改表结构并读写数据的直连账号。`TURNSTILE_SECRET_KEY` 填写 Turnstile 小组件的 **Secret Key**。

```sh
export DATABASE_URL='postgresql://user:password@localhost/blogroll'
export TURNSTILE_SECRET_KEY='your-turnstile-secret'
```

在仓库根目录安装依赖、构建后台并启动服务。以下命令将 HTTP 服务限制在本机。

```sh
pnpm install --frozen-lockfile
pnpm --dir packages/server build
NODE_ENV=development HOST=127.0.0.1 pnpm --dir packages/server start
```

服务启动时会应用数据库迁移并初始化密钥。打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)，注册并登录管理员账号，再按[连接 Hexo 站点](../connect.md)配置插件。启动失败时，查看终端输出和[故障排查](../troubleshooting.md)。

## 单独运行数据库迁移

从仓库根目录运行以下命令。执行前，将 `DATABASE_URL` 设置为有迁移权限的数据库直连地址。

```sh
pnpm --dir packages/server db:migrate
```

迁移成功后，把 `DATABASE_URL` 换成日常运行账号的连接地址，并在启动时设置 `BLOGROLL_AUTO_MIGRATE=false`。服务仍会检查数据库是否就绪。
