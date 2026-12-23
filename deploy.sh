#!/bin/bash
  set -euo pipefail

  APP_NAME="omjay-textile"
  APP_DIR="/home/OMJAYGROUP-TEXTILE"
  PORT=3001

  cd "$APP_DIR"

  if ! command -v node >/dev/null; then
    apt-get update
    apt-get install -y curl
    curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
    apt-get install -y nodejs
  fi

  if ! command -v pm2 >/dev/null; then
    npm i -g pm2
  fi

  if [ ! -f .env.production ]; then
    echo "ERROR: .env.production is missing"
    exit 1
  fi

  git pull --ff-only
  npm ci
  npm run build

  if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
    pm2 restart "$APP_NAME"
  else
    pm2 start npm --name "$APP_NAME" -- start -- -p "$PORT"
    pm2 startup systemd -u root --hp /root
  fi

  pm2 save
  pm2 status
