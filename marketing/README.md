# Shopline public website

A standalone preview for prospective shops. The sample estimate runs entirely in the browser. Refreshing or resetting it makes no API calls to Shopline. The site uses local fonts, artwork and example screenshots. The overview and closeout videos are local with English captions. The intake tutorial opens YouTube. There is no tracking script, mailing list, login or subscription checkout.

## Preview locally

From this directory with Docker Compose installed, run

```sh
docker compose up -d
curl -I http://127.0.0.1:4173/
```

Open [Shopline preview](http://127.0.0.1:4173/). Only the local computer can connect by default. Use `docker compose down` here to stop the preview. This Compose project is independent of the app and its PostgreSQL service.

## Deploy to life-org

[Deployment instructions and rollback](../deploy/life-org/README.md) cover the existing Apache host at https://shopline.life-org.xyz. Send website changes through a pull request to main.

## Other Hetzner hosting options

**Existing web server** — Serve only the contents of `public/` under a dedicated hostname. If your existing reverse proxy runs on the host, you can instead run the local Compose setup unchanged and proxy the hostname to `127.0.0.1:4173`. Keep TLS termination at the existing proxy. Leave the app's frontend, API, database and environment files out of this web root.

**Dedicated VM** — A small Linux VM with Docker Engine and Compose can serve these static files. No Node or Rust build is needed. This setup assumes ports 80 and 443 are unused.

1. Choose a hostname. Point its A record to the server. Only add an AAAA record if IPv6 reaches the same server. Allow inbound TCP 80 and 443 in the [Hetzner firewall](https://docs.hetzner.com/cloud/firewalls/overview/). Keep administrative access limited to your own network.
2. From this directory, set the SSH destination and copy just the deployment files. Keep the previous public directory for rollback.

```sh
host=deploy@YOUR_SERVER
ssh "$host" 'mkdir -p shopline-site && cd shopline-site && if test -d public; then cp -a public "backup-$(date +%Y%m%d-%H%M%S)"; fi'
scp -r public Caddyfile compose.yaml "$host:shopline-site/"
```

3. On the VM, in `~/shopline-site`, create a new `.env` with these three settings. Replace the example hostname with yours. Never copy the application .env.

```dotenv
SITE_ADDRESS=shopline.example.com
HTTP_BIND=80
HTTPS_BIND=443
```

4. Run the following in that directory. [Caddy handles certificate issuance and renewal](https://caddyserver.com/docs/automatic-https). Keep its data volume across deployments.

```sh
docker compose config --quiet
docker compose run --rm web caddy validate --config /etc/caddy/Caddyfile
docker compose up -d
docker compose logs --tail 40 web
curl -I https://shopline.example.com/
```

5. Verify the HTTP redirect, HTTPS page, sample decisions and video destinations from another network. To roll back, copy the saved files back into the mounted public directory. Restart the container if changing the Caddy configuration.

## Content checks

- At 320px and desktop widths, check that the vehicle illustration and calls to action fit.
- Approve the brakes and decline the belt. The approved total should be $240. Approving both gives $350. Start over returns to $0.
- Open all three product tour steps and enlarge each screenshot. These are static examples from the repo's docs/screenshots directory. Review any replacements for private information.
- Check both video players and the intake tutorial link before launch. The FAQ intentionally leaves pricing open. Future Shopline subscriptions should have a separate checkout from repair invoices.
- The garage illustration was generated for this page. Barlow Condensed and Manrope are self-hosted from Fontsource with licenses in public/fonts.

For automated checks, run `node check.mjs` with Playwright Core and Chromium available, or use the same `PLAYWRIGHT_MODULE` and `CHROME_BIN` variables as Shopline's app tests. Use a browser build with H.264 playback. Set `TEST_WEB_URL` to override the default preview address.
