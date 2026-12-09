#!/bin/sh
set -e
echo "Running database migrations..."
node node_modules/prisma/build/index.js migrate deploy
if [ "$RUN_SEED" = "true" ]; then
  echo "RUN_SEED=true — seeding demo data..."
  node node_modules/prisma/build/index.js db seed || echo "Seed failed (data may already exist) — continuing."
fi
echo "Starting Foodies..."
exec node server.js
