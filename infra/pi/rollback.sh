#!/bin/bash
# Point the site at the previous release, or at a given one (PLAN.md, phase 4):
#   sudo /opt/site/bin/rollback.sh            # the release before the current one
#   sudo /opt/site/bin/rollback.sh r-1a2b3c4  # a given release (ls /opt/site/releases)
# The release rolled back from is put on hold: the deploy timer won't bring it back, but deploys the next
# new release as usual.
set -euo pipefail
R=/opt/site/releases
STATE=/var/lib/site-deploy
cur=$(readlink "$R/current")
if [ $# -ge 1 ]; then
  target=$1
else
  shopt -s nullglob
  target=$(ls -1dt "$R"/r-* "$R"/manual-* | xargs -rn1 basename | grep -vx "$cur" | head -1 || true)
fi
[ -n "$target" ] && [ -d "$R/$target" ] && [ "$target" != "$cur" ] || {
  echo "No such release '$target' (current: $cur). Available:"; ls -1t "$R" | grep -v current; exit 1; }
exec 9>"$STATE/lock"; flock 9            # wait for a running deploy
ln -sfn "$target" "$R/.current-new" && mv -T "$R/.current-new" "$R/current"
chown -h site-deploy:site-deploy "$R/current"
echo "$cur" > "$STATE/hold"; chown site-deploy:site-deploy "$STATE/hold"
touch "$R/$target"                       # newest by date, so pruning keeps it
curl -fsS -m 10 -H 'Host: abdessettar.xyz' http://127.0.0.1/ -o /dev/null && echo "live: $target (was $cur; $cur on hold)"
