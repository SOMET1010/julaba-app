#!/usr/bin/env bash
set -euo pipefail

container="julaba_postgres_tests"

case "${1:-start}" in
  start)
    if ! docker container inspect "$container" >/dev/null 2>&1; then
      docker run -d --name "$container" \
        -e POSTGRES_USER=julaba_user \
        -e POSTGRES_PASSWORD=test \
        -e POSTGRES_DB=postgres \
        -p 127.0.0.1:55432:5432 \
        postgres:16-alpine >/dev/null
    elif [ "$(docker inspect -f '{{.State.Running}}' "$container")" != "true" ]; then
      docker start "$container" >/dev/null
    fi
    for _ in $(seq 1 30); do
      if docker exec "$container" pg_isready -U julaba_user -d postgres >/dev/null 2>&1; then
        exit 0
      fi
      sleep 1
    done
    echo "PostgreSQL de test indisponible après 30 secondes" >&2
    exit 1
    ;;
  stop)
    docker stop "$container" >/dev/null 2>&1 || true
    ;;
  *)
    echo "Usage: $0 {start|stop}" >&2
    exit 2
    ;;
esac
