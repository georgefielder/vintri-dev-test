# Deployment — `vintri-technologies.georgefielder.com`

One small Node process on the `dvs-sites` droplet (178.128.225.32), behind Caddy on
127.0.0.1:4185, with a Cloudflare-proxied A record.

This host is a **temporary private evaluation deployment**: no Google Analytics, no Search
Console, no cookies, `robots.txt` disallows crawling, and `X-Robots-Tag: noindex, nofollow`
is set at the proxy. It follows the deployment rules that apply: hashed assets immutable,
everything else `no-store`, no `www`, DNS created at deployment, `redir /index.html /`, and a
clean take-down.

## What was done (first deploy, 21 December 2026)

1. `deploy/deploy.sh` — builds both halves locally, rsyncs `dist/`, `web/dist/` and the
   manifests to `/opt/vintri-dev-test`, runs `npm ci --omit=dev` there, installs
   `deploy/vintri-dev-test.service`, enables and restarts it. Data directory:
   `/var/lib/vintri-dev-test` (SQLite `app.sqlite`).
2. The Caddy block from `deploy/Caddyfile.block` appended to `/etc/caddy/Caddyfile` on
   `dvs-sites`, then: `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`,
   count the site blocks before and after (must be +1), reload, read back this host AND
   one unrelated host.
3. Cloudflare DNS record created at the same moment (deployment, not before):
   `A vintri-technologies.georgefielder.com → 178.128.225.32`, proxied.

## Verify after any deploy

```bash
curl -sS -o /dev/null -w 'root %{http_code}\n' https://vintri-technologies.georgefielder.com/
curl -sS -D - -o /dev/null https://vintri-technologies.georgefielder.com/ | grep -i 'cache-control\|x-robots-tag'
curl -sS -o /dev/null -w 'no x-user %{http_code}\n' 'https://vintri-technologies.georgefielder.com/api/beers?name=punk'
curl -sS -H 'x-user: reviewer@example.com' 'https://vintri-technologies.georgefielder.com/api/beers?name=punk' | head -c 300; echo
curl -sS 'https://vintri-technologies.georgefielder.com/robots.txt'
```

Expected: root 200; `Cache-Control: no-store`; `X-Robots-Tag: noindex, nofollow`;
without the header 400 `INVALID_X_USER`; with it 200 and the beer list; robots disallow.

The live browser smoke: `E2E_URL=https://vintri-technologies.georgefielder.com/ npm run test:e2e`
(read-only against a non-localhost host unless `E2E_WRITE=1`).

## Environment the service runs with

See `deploy/vintri-dev-test.service`. The only state is
`/var/lib/vintri-dev-test/app.sqlite` (ratings + request log).
