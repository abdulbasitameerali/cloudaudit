#!/bin/sh
# Creates a client key for the test (shared through the /keys volume), a fake Redis on all interfaces, then runs sshd.
set -e
[ -f /keys/id_ed25519 ] || ssh-keygen -q -t ed25519 -N "" -C cloudaudit-test -f /keys/id_ed25519
chmod 644 /keys/id_ed25519
mkdir -p /home/cloudaudit/.ssh
cp /keys/id_ed25519.pub /home/cloudaudit/.ssh/authorized_keys
chown -R cloudaudit /home/cloudaudit/.ssh && chmod 700 /home/cloudaudit/.ssh && chmod 600 /home/cloudaudit/.ssh/authorized_keys
socat TCP-LISTEN:6379,fork,reuseaddr,bind=0.0.0.0 SYSTEM:'echo -ERR' &
exec /usr/sbin/sshd -D -e
