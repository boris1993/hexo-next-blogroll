# Deploy with Docker

Have Docker, an empty MySQL or PostgreSQL database, and your blog's Turnstile widget secret ready. See [Getting started](../getting-started.md).

## Try it locally

Create a `.env` file in the repository root with `DATABASE_URL` and `TURNSTILE_SECRET_KEY`. Use a direct database connection URL the container can reach and the **Secret Key** of your Turnstile widget. Keep the credentials on your machine.

Build and run the container from the repository root.

```sh
docker build -f packages/server/docker/Dockerfile -t hexo-next-blogroll .
docker run --name blogroll-local --env-file .env -e NODE_ENV=development \
  -p 127.0.0.1:3000:3000 hexo-next-blogroll
```

The container applies database migrations before opening its port. Open [http://localhost:3000](http://localhost:3000), then register and sign in as the administrator. If the container fails to start, run `docker logs blogroll-local`. If Docker forwards local requests through its bridge gateway and the service returns `403`, set `TRUSTED_PROXY_IPS` in `.env` to the gateway IP the container sees, then recreate the container with the updated environment. See [Troubleshooting](../troubleshooting.md).

## Configure HTTPS for production

Join the application container and your HTTPS reverse proxy to the same private Docker network. This example uses an existing network named `blogroll-net`. Keep the application port private.

1. Give the reverse proxy a fixed address. In your production `.env`, set `TRUSTED_PROXY_IPS` to the address the application sees, for example `172.28.0.2`. If the proxy uses both IPv4 and IPv6, enter the two exact addresses separated by a comma.
2. Confirm that `.env` contains the production database URL and Turnstile secret, then start the container.

   ```sh
   docker run -d --name blogroll --restart unless-stopped \
     --network blogroll-net --env-file .env -e NODE_ENV=production hexo-next-blogroll
   ```

3. Enable HTTPS for your admin hostname at the proxy and reject requests for other hostnames. With Nginx, add the following location in the HTTPS server block for that hostname. The proxy sets `Host` and `X-Forwarded-Proto`.

   ```nginx
   location / {
       proxy_pass http://blogroll:3000;
       proxy_set_header Host $http_host;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```

4. Open your HTTPS URL, register and sign in as the administrator, then [connect your Hexo site](../connect.md).

## Run database migrations separately

To migrate with a separate database account, put its direct connection URL in `.env.migration` as `DATABASE_URL`. The migration container must be able to reach the database. Add the corresponding `--network` if the database is on a private Docker network. Keep the credentials on your machine.

```sh
docker run --rm --env-file .env.migration hexo-next-blogroll node scripts/db-migrate.js
```

After migration succeeds, put the runtime account's connection URL in the application's `.env` and set `BLOGROLL_AUTO_MIGRATE=false`. The application still checks database readiness at startup. See the [server setup requirements](https://github.com/boris1993/hexo-next-blogroll/blob/master/README.md#set-up-the-server) for runtime account permissions.
