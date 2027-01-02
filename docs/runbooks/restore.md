# Backups and restore

| What | When | Where | Kept |
|---|---|---|---|
| Each database: a dump, restored into a scratch database and counted before it is kept | Every night, and before every deploy | The bucket, encrypted with our own key | All of the last 7 days, 4 Sundays, the first of the month for 3 months |
| Every change to the database (WAL) | Every minute | The bucket, encrypted | Back to the older of the two newest weekly base copies |
| Uploaded files | Every night | The bucket, encrypted (contents and file names) with a key made from the second saved key (`walg_key`), then every file compared with what the bucket holds. Changed and deleted versions are kept by day | 30 days |
| Settings and keys of the server | Every night and with every deploy | The bucket, encrypted | The newest 14 |

A second bucket at another company gets a copy of the first, third and fourth line every night (`pb backup configure-second`). A closed account or a deleted bucket never takes the only copy along. Changes by the minute (WAL) are only in the first one.

Without a bucket the newest three dumps and three file copies stay on the server, unencrypted and readable by root only, and `pb` warns each time. That is not a backup: a lost server takes them along.

## Look

`pb backup report` (sizes), `pb health` (a copy older than a day is a FAULT), `ls /opt/pb/backup/local/piggybank` (copies on the server, only while there is no bucket).

## Bring one database back

Replaces the live database. The replaced one is kept beside it under the name the command prints.

```
pb backup restore piggybank 2026-12-24T0710Z --local --yes                     # a copy on this server (no bucket yet)
pb backup restore piggybank 2026-12-24T0710Z --identity /root/key --yes        # from the bucket; delete /root/key afterwards
```

The dump is restored and counted in a scratch database first; only then does the site stop for the switch (about a minute). Without `--yes` nothing is changed.

## Bring uploaded files back

```
pb backup restore-files piggybank --yes                       # the newest copy
pb backup restore-files piggybank --day 2026-12-20 --yes      # what was changed or deleted that day
```

Files added since stay where they are. A copy made before the files were encrypted is read as it is. While both are in the bucket (the first encrypted night did not finish), the older one goes in first and the encrypted one on top, so no file is missed.

## To one moment in time

`pb backup pitr-test` replays the newest base copy and every change after it in a scratch server and prints the row counts. Use `pb backup pitr-test --keep --target '2026-12-24 14:05:00+00'` to look inside and copy out what was lost.

## The first bucket is gone

`pb backup configure` with the settings of the second bucket, and with the two saved keys (`walg_key`, `age_recipient`): the layout is the same, so every command on this page works. Then make a new second bucket.

## Proof

- Every dump is restored before it counts as a backup.
- GitHub, Actions, `restore-test`, Run workflow: restores the newest copy of every database from the bucket without the server, and the uploaded files when the secret `BACKUP_WALG_KEY` (the second saved key) is in the environment `restore-test`. Run it once after setup, then once a month and after any change to the backups.
- CI runs all commands on this page on every change (`infra/tests/server.test.sh`).
