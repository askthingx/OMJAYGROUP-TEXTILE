#!/bin/bash
# Deploys with Docker. The PM2 way is still in deploy.sh; use one or the other, both need port 3001.
set -euo pipefail

# In a function, so bash has read the whole file before git pull can change it.
main() {
  cd "$(dirname "${BASH_SOURCE[0]}")"

  if ! docker compose version >/dev/null 2>&1; then
    echo "ERROR: Docker is missing. Install it: curl -fsSL https://get.docker.com | sh"
    exit 1
  fi

  if [ ! -f .env ]; then
    echo "ERROR: .env is missing"
    exit 1
  fi

  if command -v pm2 >/dev/null && [ "$(pm2 pid master-textile | tail -n 1)" -gt 0 ] 2>/dev/null; then
    echo "ERROR: the PM2 version is running. Stop it first: pm2 delete master-textile && pm2 save --force"
    exit 1
  fi

  git pull --ff-only
  docker compose build
  if ! docker compose up -d --wait; then
    docker compose logs --tail 50 web
    echo "ERROR: the app did not start, see the log above"
    exit 1
  fi
  docker compose ps
}

main "$@"
exit
