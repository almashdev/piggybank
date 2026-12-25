# A server from an empty machine

For the first server, and to rebuild a lost one. Ubuntu 24.04, 4 GB memory or more, only this app on it. As root:

```
# from a computer with the repository
rsync -a infra/ root@<address>:/root/infra/

# on the server
PB_ADMIN_KEY='<the public SSH key line>' bash /root/infra/bootstrap.sh --up   # from now on sign in as user pb: ssh pb@<address>, then sudo -i
pb db create piggybank
pb up piggybank --domain piggybank.cards
pb secret set piggybank/TELEGRAM_BOT_TOKEN        # and the others `pb env piggybank` calls MISSING
pb env piggybank
pb backup configure < bucket.json && shred -u bucket.json
pb deploy-key piggybank --host <address>          # three values for GitHub
```

`bucket.json`: `{"endpoint":"https://...","region":"...","bucket":"...","access_key_id":"...","secret_access_key":"..."}`.

Then deploy (GitHub, Actions, `ci`, Run workflow, target `production`) and make the first account: `pb admin create piggybank <email> "<name>"`. It works once: later people are added at /admin/staff.

Check: a second `bootstrap.sh` ends with "0 changes"; `pb health` shows no FAULT.

Alerts about the server itself go to a Telegram chat: `pb secret set ops/ALERT_TELEGRAM_CHAT` (the chat's number). The bot must be in that chat.

## Rebuild after losing the server

1. Everything above up to `pb up piggybank`, with the saved keys in `bucket.json`: add `"walg_key":"<second backup key>"` and `"age_recipient":"<public key>"` (`age-keygen -y <file with the first backup key>` prints it), and run `pb backup configure` before anything is deployed. The new server then reads the old copies.
2. Settings: the bucket's `config/` folder holds the old env files, encrypted with the first backup key (`age -d -i <key file>`). Put `piggybank.env` back into `/opt/pb/env/` with mode 600. Keep `PB_KEY_ENC`: without the old value stored secrets cannot be read. Then run `pb db create piggybank` again, so the database accepts the saved password.
3. Deploy, then `pb backup restore piggybank <stamp> --identity <key file> --yes` and `pb backup restore-files piggybank --yes`.
4. Point the DNS records at the new address. New `pb deploy-key`, new GitHub values.

## Upgrades

- System security updates install by themselves. `pb health` says when a restart is pending: do it in a quiet hour with `reboot`; everything starts again by itself.
- Docker: `apt-get install --only-upgrade docker-ce docker-ce-cli containerd.io` in a quiet hour (the site is away for about a minute).
- These server files: copy `infra/` again, run `bootstrap.sh` again, then `pb up pg`, `pb up edge`, `pb up piggybank` when their files changed.
- Postgres: change `PG_IMAGE` in `infra/compose/pg/.env` and the same tag in the two workflows (a unit test compares them). Inside version 17 that is all. A new main version needs a dump, an empty data folder and a restore.
- A larger server: resize it, then `pb up pg` and `pb up piggybank` take the sizes for its memory.
