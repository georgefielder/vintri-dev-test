# Take-down — `vintri-technologies.georgefielder.com`

The host is temporary. When the evaluation is finished it is removed completely — no
redirect left behind, no orphan record.

| # | What goes | Where |
|---|-----------|-------|
| 1 | `A vintri-technologies.georgefielder.com` DNS record | Cloudflare zone `georgefielder.com` |
| 2 | the `vintri-technologies.georgefielder.com { … }` block — no `redir` left behind | `/etc/caddy/Caddyfile` on `dvs-sites`; validate + count blocks, then `caddy reload` |
| 3 | `/opt/vintri-dev-test` | `dvs-sites` |
| 4 | `vintri-dev-test.service` — `systemctl disable --now`, remove the unit, `daemon-reload` | `dvs-sites` |
| 5 | `/var/lib/vintri-dev-test` (SQLite data — ratings and request logs) | `dvs-sites` |
| 6 | cached responses for the host | Cloudflare cache purge (URL/prefix or everything for the host) |

**Nothing else was created for this host** — no Google Analytics property, no Search Console
property, no Worker route, no Turnstile widget, no Access app, no apex card, no theme
register row. There is nothing to clean up in Google.

## Prove it is gone

```bash
dig +short vintri-technologies.georgefielder.com      # empty
curl -sS -o /dev/null -w '%{http_code}\n' https://vintri-technologies.georgefielder.com/   # no connection / error
ssh dvs-sites "ss -ltn | grep 4185 || echo 'port 4185 closed'; ls /opt/vintri-dev-test 2>&1"
```

The repository (`github.com/georgefielder/vintri-dev-test`) stays private and remains
George's to keep or publish.
