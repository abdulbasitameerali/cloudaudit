#!/usr/bin/env bash
# Resets the Moto server and seeds deliberately misconfigured AWS resources.
# Usage: AWS_ENDPOINT=http://localhost:5000 bash scripts/seed-moto.sh
set -euo pipefail

export AWS_ENDPOINT="${AWS_ENDPOINT:-http://localhost:5000}"
cd "$(dirname "$0")/.."

echo "Waiting for Moto at $AWS_ENDPOINT ..."
for i in $(seq 1 30); do
  if curl -fsS "$AWS_ENDPOINT/moto-api/" >/dev/null 2>&1; then break; fi
  if [ "$i" -eq 30 ]; then echo "Moto is not reachable at $AWS_ENDPOINT" >&2; exit 1; fi
  sleep 1
done

# Clear any state left from a previous run (Moto's own reset endpoint).
curl -fsS -X POST "$AWS_ENDPOINT/moto-api/reset" >/dev/null

node scripts/seed-moto.mjs
