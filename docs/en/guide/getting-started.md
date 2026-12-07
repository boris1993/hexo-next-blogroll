# Quick start

If your Hexo blog uses NexT, you can accept link exchange requests on your blogroll page. After you approve a request in the admin panel, the link appears in the location you choose the next time you build your blog.

## 1. Create a Turnstile widget for your blog

1. Open **Turnstile** in the Cloudflare dashboard and click **Add widget**.
2. Give the widget a name. Under **Hostname management**, add the blog hostname where visitors will open the form, such as `www.example.com`. Select the region for your visitors. You can choose **Managed** for the widget mode.
3. Click **Create** and copy the **Site Key** and **Secret Key**. You'll put the site key in NexT and the secret key in the server's `TURNSTILE_SECRET_KEY` setting. Keep the secret key private.

See the [Cloudflare widget setup guide](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/) for details about the dashboard fields.

## 2. Deploy the service and register an administrator

Choose where to deploy the service. It stores submissions and gives you an admin panel to review them.

| Where you want to run the service | Deployment guide |
| --- | --- |
| Vercel with a MySQL or PostgreSQL database | [Deploy to Vercel](./deploy/vercel.md) |
| Cloudflare Workers with a D1 database | [Deploy to Cloudflare Workers](./deploy/cloudflare.md) |
| Your own server with Docker | [Use Docker](./deploy/docker.md) |
| Your computer with Node.js for a local trial | [Run locally](./deploy/node.md) |

Open the service URL after deploying. Follow the registration prompt to create the administrator account, then sign in. Save the base URL, such as `https://blogroll.example.com`, for the NexT setup.

## 3. Connect your blog and test it

1. Follow [Connect NexT](./connect.md) to configure the plugin, add the page tags, and set your build secret. Build your blog, then open the blogroll page in your browser and check that the form appears.
2. Enter a test site name, description, HTTPS address, and HTTPS icon address. Complete the Turnstile check and submit the form.
3. In the admin panel, open **Manage links**, switch to **Pending review**, and click **Approve** on your submission.
4. Build the blog again. If you're checking the live site, publish this build too. Refresh the blogroll page and check that the test link appears where you placed the generation tag.

You can review future requests the same way or use a deployment webhook to start your blog build from the admin panel. [Manage links](./manage.md) · [Publish changes](./publish.md)
