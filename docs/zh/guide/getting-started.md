# 快速上手

如果你的 Hexo 博客使用 NexT，就可以在友情链接页收集申请。你在后台批准申请后，下次生成博客时，批准的链接会出现在你指定的位置。

## 1. 为博客创建 Turnstile

1. 打开 Cloudflare 控制台的 **Turnstile**，点击 **Add widget**。
2. 输入一个便于辨认的名称，在 **Hostname management** 中添加访客打开友情链接表单时使用的博客域名，例如 `www.example.com`。根据访客所在地区选择区域，验证模式可以选 **Managed**。
3. 点击 **Create**，复制 **Site Key** 和 **Secret Key**。Site Key 稍后填入 NexT 配置，Secret Key 填入服务端的 `TURNSTILE_SECRET_KEY`。请私下保存 Secret Key。

需要查看控制台各字段的说明时，可参考 [Cloudflare 创建小组件指南](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/)。

## 2. 部署服务并注册管理员

选一个平台部署。服务负责保存申请，也提供审核和设置页面。

| 你想在哪里运行服务 | 部署指南 |
| --- | --- |
| 用 Vercel 托管，连接 MySQL 或 PostgreSQL | [部署到 Vercel](./deploy/vercel.md) |
| 用 Cloudflare Workers 托管，使用 D1 数据库 | [部署到 Cloudflare Workers](./deploy/cloudflare.md) |
| 在自己的服务器上用 Docker 运行 | [使用 Docker](./deploy/docker.md) |
| 在电脑上用 Node.js 试用 | [在本地运行](./deploy/node.md) |

部署完成后，打开服务地址。首次访问时，按照页面提示注册唯一的管理员账号，然后登录。记下服务的根地址，例如 `https://blogroll.example.com`，接入 NexT 时会用到。

## 3. 接入博客并验证

1. 按照[接入 NexT](./connect.md)配置插件、添加页面标签并设置构建密钥。构建博客后，在浏览器中打开友情链接页，确认表单可见。
2. 填写一个测试网站的名称、简介、HTTPS 地址和 HTTPS 图标地址，完成人机验证并提交。
3. 打开后台的 **友情链接管理**，切换到 **待审核**，找到刚提交的链接并点击 **批准**。
4. 重新构建博客。如果你在检查线上页面，还需要发布这次构建。刷新友情链接页，确认测试链接出现在生成标签所在的位置。

以后可以按同样的方式审核申请，或让后台通过部署 Webhook 启动你的博客构建。[管理友情链接](./manage.md) · [更新博客](./publish.md)
