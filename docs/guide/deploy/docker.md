# 使用 Docker 部署

准备 Docker、一个空的 MySQL 或 PostgreSQL 数据库，以及博客使用的 Turnstile 小组件密钥。见[快速开始](../getting-started.md)。

## 在本机试用

在仓库根目录创建 `.env`，写入 `DATABASE_URL` 和 `TURNSTILE_SECRET_KEY`。前者是容器可以访问的数据库直连地址，后者是 Turnstile 小组件的 **Secret Key**。请将凭据留在本机。

在仓库根目录构建并启动容器。

```sh
docker build -f packages/server/docker/Dockerfile -t hexo-next-blogroll .
docker run --name blogroll-local --env-file .env -e NODE_ENV=development \
  -p 127.0.0.1:3000:3000 hexo-next-blogroll
```

容器在开放端口前应用数据库迁移。打开 [http://localhost:3000](http://localhost:3000)，注册并登录管理员账号。容器启动失败时运行 `docker logs blogroll-local`。如果 Docker 通过桥接网关转发本机请求，导致服务返回 `403`，将容器看到的网关 IP 填入 `.env` 中的 `TRUSTED_PROXY_IPS`，再用更新后的环境变量创建容器。见[故障排查](../troubleshooting.md)。

## 配置生产 HTTPS

将容器和 HTTPS 反向代理接入同一私有 Docker 网络。下面以现有网络 `blogroll-net` 为例。应用端口只在私有网络内使用。

1. 给反向代理分配固定地址。在生产使用的 `.env` 中，将 `TRUSTED_PROXY_IPS` 设为应用实际看到的代理地址，例如 `172.28.0.2`。如果代理同时使用 IPv4 和 IPv6，填入两个确切地址，用逗号分隔。
2. 确认 `.env` 中配置的是生产数据库地址和 Turnstile 密钥，再启动容器。

   ```sh
   docker run -d --name blogroll --restart unless-stopped \
     --network blogroll-net --env-file .env -e NODE_ENV=production hexo-next-blogroll
   ```

3. 在代理上为管理域名启用 HTTPS，并拒绝其他主机名的请求。以 Nginx 为例，在该域名的 HTTPS 服务器配置中加入以下路由，由代理设置 `Host` 和 `X-Forwarded-Proto`。

   ```nginx
   location / {
       proxy_pass http://blogroll:3000;
       proxy_set_header Host $http_host;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```

4. 打开你的 HTTPS 地址，注册并登录管理员账号，然后[连接 Hexo 站点](../connect.md)。

## 单独运行数据库迁移

若要用单独的数据库账号迁移，创建 `.env.migration` 并填入拥有迁移权限的直连 `DATABASE_URL`。数据库必须能从迁移容器访问。如果数据库在私有 Docker 网络中，请给命令添加对应的 `--network`。请将凭据留在本机。

```sh
docker run --rm --env-file .env.migration hexo-next-blogroll node scripts/db-migrate.js
```

迁移成功后，在应用使用的 `.env` 中填写日常运行账号的连接地址，并设置 `BLOGROLL_AUTO_MIGRATE=false`。应用仍会在启动时检查数据库。运行账号所需的权限见[服务端设置](https://github.com/boris1993/hexo-next-blogroll/blob/master/README.md#set-up-the-server)。
