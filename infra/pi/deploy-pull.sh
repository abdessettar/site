#!/bin/bash
# Pull the latest GitHub Release of the site and switch to it (PLAN.md, phase 4).
# Run by site-deploy.timer every 5 minutes as the unprivileged user site-deploy.
#   1. ask GitHub for the latest release (ETag, so "nothing new" costs no rate limit)
#   2. download the tarball and its .sha256, verify the checksum
#   3. unpack to releases/<tag>, smoke test (key files, post pages listed in release.json)
#   4. switch releases/current atomically, check the site answers, roll back if it doesn't
#   5. keep the last 5 releases, ping healthchecks
# Config: /opt/site/deploy.env with SITE_REPO=<owner>/<repo> and optionally HC_DEPLOY_URL=<ping URL>.
set -euo pipefail
umask 022

. /opt/site/deploy.env
R=/opt/site/releases
STATE=${STATE_DIRECTORY:-/var/lib/site-deploy}
UA=site-deploy/1
KEEP=5
log() { echo "$*"; }
ping_hc() { [ -n "${HC_DEPLOY_URL:-}" ] && curl -fsS -m 10 --retry 3 -A "$UA" -o /dev/null "$HC_DEPLOY_URL$1" || true; }
# nothing new to deploy: still check in, so healthchecks knows the deploy loop is alive
idle() { ping_hc ""; exit 0; }

exec 9>"$STATE/lock"
flock -n 9 || exit 0

# 1. latest release
etag=$(cat "$STATE/etag" 2>/dev/null || true)
code=$(curl -sS -m 30 -A "$UA" -H 'Accept: application/vnd.github+json' ${etag:+-H "If-None-Match: $etag"} \
  -D "$STATE/headers" -o "$STATE/latest.new" -w '%{http_code}' "https://api.github.com/repos/$SITE_REPO/releases/latest")
case $code in
  304) idle ;;
  200) mv "$STATE/latest.new" "$STATE/latest.json"
       grep -i '^etag:' "$STATE/headers" | cut -d' ' -f2- | tr -d '\r' > "$STATE/etag" || true ;;
  *)   log "GitHub answered $code"; exit 1 ;;
esac

tag=$(jq -r .tag_name "$STATE/latest.json")
[[ $tag =~ ^r-[0-9a-f]{7,40}$ ]] || { log "unexpected tag '$tag'"; exit 1; }
[ "$(readlink "$R/current" 2>/dev/null)" = "$tag" ] && idle
if [ "$(cat "$STATE/hold" 2>/dev/null)" = "$tag" ]; then idle; fi   # rolled back from this one
rm -f "$STATE/hold"

trap 'ping_hc /fail' ERR
log "deploying $tag"
tgz_url=$(jq -r '.assets[] | select(.name|endswith(".tar.gz")) | .browser_download_url' "$STATE/latest.json")
sum_url=$(jq -r '.assets[] | select(.name|endswith(".tar.gz.sha256")) | .browser_download_url' "$STATE/latest.json")
[ -n "$tgz_url" ] && [ -n "$sum_url" ] || { log "release $tag has no tarball or checksum"; false; }

# 2. download + verify (inside releases/ so the final move is a rename on the same disk)
work="$R/.incoming-$tag"
rm -rf "$work" "$R/.new-$tag"
mkdir -p "$work"
trap 'rm -rf "$work" "$R/.new-$tag"' EXIT
curl -fsSL -m 300 -A "$UA" -o "$work/${tgz_url##*/}" "$tgz_url"
curl -fsSL -m 60 -A "$UA" -o "$work/${sum_url##*/}" "$sum_url"
(cd "$work" && sha256sum --quiet -c "${sum_url##*/}")

# 3. unpack + smoke test
new="$R/.new-$tag"
mkdir "$new"
tar -xzf "$work/${tgz_url##*/}" -C "$new" --no-same-owner --no-same-permissions
chmod -R a+rX "$new"
for f in index.html 404.html feed/index.xml feed/rss.xml release.json; do
  [ -s "$new/$f" ] || { log "smoke test: $f missing"; false; }
done
posts=$(jq -r .posts "$new/release.json")
found=0
for p in $(jq -r '.paths[]' "$new/release.json"); do
  [ -s "$new${p}index.html" ] || { log "smoke test: post page $p missing"; false; }
  found=$((found + 1))
done
[ "$posts" -ge 1 ] && [ "$found" -eq "$posts" ] || { log "smoke test: $found post pages, release.json says $posts"; false; }

# 4. switch atomically, then check the site answers with this release
mv -T "$new" "$R/$tag"
touch "$R/$tag"   # install time (the tarball carries 1970 dates); pruning sorts on it
prev=$(readlink "$R/current" 2>/dev/null || true)
ln -sfn "$tag" "$R/.current-new" && mv -T "$R/.current-new" "$R/current"
if ! curl -fsS -m 10 -H 'Host: abdessettar.xyz' http://127.0.0.1/release.json | cmp -s - "$R/$tag/release.json"; then
  log "site check failed after switching to $tag; back to ${prev:-nothing}"
  [ -n "$prev" ] && ln -sfn "$prev" "$R/.current-new" && mv -T "$R/.current-new" "$R/current"
  echo "$tag" > "$STATE/hold"
  false
fi
log "live: $tag (posts: $posts, previous: ${prev:-none})"

# 5. keep the newest $KEEP releases (never the current one)
cur=$(readlink "$R/current")
shopt -s nullglob
mapfile -t old < <(ls -1dt "$R"/r-* "$R"/manual-* | tail -n +$((KEEP + 1)))
for d in "${old[@]}"; do
  [ "${d##*/}" = "$cur" ] || rm -rf "$d"
done
ping_hc ""
