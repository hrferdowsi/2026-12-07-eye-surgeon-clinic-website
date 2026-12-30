#!/usr/bin/env bash
# Installs the Playwright browsers named as arguments, with their system packages, for CI.
# Run it in web/. What `playwright install --with-deps` does, in steps: now and then the runner's
# Ubuntu mirror gives 100 to 200 kB/s and apt alone takes over 8 minutes, so the downloads have a
# time limit and one more try, from Ubuntu's main archive.
#
# Only downloading is ever stopped: apt stopped while dpkg works leaves packages half installed,
# which the second try cannot use.
set -euo pipefail

[ "$#" -gt 0 ] || { echo "usage: $0 <browser>..." >&2; exit 2; }

# Seconds. Usually the whole step takes 20 to 70 seconds.
first_limit="${BROWSER_DEPS_FIRST_LIMIT:-180}"
second_limit=280
download_limit=90

download_only=/etc/apt/apt.conf.d/99ci-download-only

# fetch_packages <seconds> <browser>...: downloads the system packages into apt's cache.
# `timeout` runs as root: only then can it stop apt-get.
fetch_packages() {
  local limit="$1"
  shift
  sudo timeout --kill-after=10 "$limit" env "PATH=$PATH" npx playwright install-deps "$@"
}

fetch_browsers() {
  timeout --kill-after=10 "$download_limit" npx playwright install "$@"
}

echo 'APT::Get::Download-Only "true";' | sudo tee "$download_only" >/dev/null
if ! fetch_packages "$first_limit" "$@"; then
  echo "::warning::Downloading the system packages failed or passed its time limit; trying once more."
  if [ -f /etc/apt/apt-mirrors.txt ]; then
    sudo sed -i 's|//azure\.archive\.ubuntu\.com|//archive.ubuntu.com|g' /etc/apt/apt-mirrors.txt
  fi
  # What the first try downloaded stays in the cache.
  fetch_packages "$second_limit" "$@"
fi
sudo rm -f "$download_only"

# Installs from the cache; the step's own time limit in the workflow is the bound.
sudo env "PATH=$PATH" npx playwright install-deps "$@"

if ! fetch_browsers "$@"; then
  echo "::warning::Downloading the browsers failed or passed its time limit; trying once more."
  fetch_browsers "$@"
fi
