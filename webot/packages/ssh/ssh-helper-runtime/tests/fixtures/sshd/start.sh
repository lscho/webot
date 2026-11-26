#!/bin/sh
set -eu
ssh-keygen -q -t ed25519 -N '' -f /etc/ssh/ssh_host_ed25519_key
install -d -m 700 -o webot -g webot /home/webot/.ssh
install -m 600 -o webot -g webot /fixture-key.pub /home/webot/.ssh/authorized_keys
install -d -m 700 -o webot -g webot /home/webot/workspace
exec /usr/sbin/sshd -D -e -f /etc/ssh/sshd_config
