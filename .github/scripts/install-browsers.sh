#!/usr/bin/env bash
# Installs the Playwright browsers named as arguments, with their system packages, for CI.
# Run it in web/. What `playwright install --with-deps` does, in its two halves, each with a
# time limit, and one more try when either fails: now and then the runner's Ubuntu mirror gives
# 100 to 200 kB/s and apt alone takes over 8 minutes. The second try uses Ubuntu's main archive;
# the packages the first one downloaded stay in apt's cache.
set -euo pipefail

[ "$#" -gt 0 ] || { echo "usage: $0 <browser>..." >&2; exit 2; }

# Seconds. Usually the whole step takes 20 to 70 seconds.
first_limit="${BROWSER_DEPS_FIRST_LIMIT:-180}"
second_limit=280
download_limit=90

# attempt <seconds for apt> <browser>...
attempt() {
  local limit="$1"
  shift
  # `timeout` runs as root: only then can it stop apt-get.
  sudo timeout --kill-after=10 "$limit" env "PATH=$PATH" npx playwright install-deps "$@" &&
    timeout --kill-after=10 "$download_limit" npx playwright install "$@"
}

if attempt "$first_limit" "$@"; then
  exit 0
fi

echo "::warning::The browser install failed or passed its time limit; trying once more."
# Stopping apt can leave dpkg at work, holding its lock, and packages half set up. Both are
# seen to before the second try: dpkg finishes them once the lock is free.
echo 'DPkg::Lock::Timeout "60";' | sudo tee /etc/apt/apt.conf.d/99ci-lock-timeout >/dev/null
for _ in 1 2 3 4 5 6; do
  sudo dpkg --configure -a && break
  sleep 5
done
if [ -f /etc/apt/apt-mirrors.txt ]; then
  sudo sed -i 's|//azure\.archive\.ubuntu\.com|//archive.ubuntu.com|g' /etc/apt/apt-mirrors.txt
fi
attempt "$second_limit" "$@"
