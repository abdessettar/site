#!/bin/sh
# Firewall: deny all incoming (IPv4 + IPv6) except SSH and mDNS from the LAN, and SSH over Tailscale.
# Idempotent: resets and rebuilds the rule set. Docker must not publish ports on 0.0.0.0 (it bypasses ufw).
set -eu
sed -i 's/^IPV6=.*/IPV6=yes/' /etc/default/ufw
ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing
ufw default deny routed
ufw allow from 192.168.0.0/24 to any port 22 proto tcp comment 'SSH from LAN'
ufw allow from 192.168.0.0/24 to any port 5353 proto udp comment 'mDNS from LAN'
ufw allow in on tailscale0 to any port 22 proto tcp comment 'SSH over Tailscale'
ufw --force enable
