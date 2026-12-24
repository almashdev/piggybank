# The site is down

Start with `pb health` on the server: each line is ok, note or FAULT, with the reason.

| What you see | Do |
|---|---|
| It broke right after a deploy | `pb rollback piggybank`: the version before serves again in seconds. The database keeps its new shape; migrations only add, so the older version runs on it |
| `piggybank-web` unhealthy | `docker logs --tail 100 piggybank-web-$(cat /opt/pb/state/web-piggybank.color)`, then `pb up piggybank` |
| Database not healthy | `docker logs --tail 100 postgres`, then `pb up pg`. Disk full: see below |
| Disk nearly full | `docker system df`, `du -sh /opt/pb/*`. Old images: `docker image prune -a`. Change files waiting for the bucket: `pb backup wal-push`. Never delete inside `/opt/pb/data/pg` |
| Certificate fault | `docker logs --tail 100 caddy`. The DNS record must point at this server and port 80 must be open |
| Cloudflare error 521 or 522 | The server does not answer: check it at the provider's console, then `ufw status` (22, 80 and 443 open) |
| Cloudflare error 526 | No valid certificate on the server: the line above; for the moment switch the DNS record to "DNS only" |
| The server is gone | docs/runbooks/bootstrap.md, "Rebuild after losing the server" |
| Wrong or deleted data | docs/runbooks/restore.md. First stop the site from writing: `docker stop piggybank-web-$(cat /opt/pb/state/web-piggybank.color)` |
| "drift" stops a deploy | Someone changed the live database by hand. The message lists what differs: put it into a numbered migration or undo it |

Tell people: /admin/status opens an incident on the status page. That page is on the same server, so in a full outage post in the Telegram channel.

A deploy that fails changes nothing for visitors: the version before keeps serving. It makes a dump first (docs/runbooks/restore.md).
