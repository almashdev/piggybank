#!/bin/sh
# Postgres archive_command (inside the postgres container): copy the finished WAL file to the spool, which wal-g on
# the host pushes to the backup bucket (`pb backup wal-push`, every minute). Until backups are configured there
# is no flag file and nothing is kept (a fresh server is not held up by WAL it cannot send anywhere).
[ -f /etc/pb-backup/enabled ] || exit 0
f=$(basename "$1")
[ -f "/wal-spool/$f" ] && exit 0
cp "$1" "/wal-spool/.$f.tmp" && mv "/wal-spool/.$f.tmp" "/wal-spool/$f"
