#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: Docker is not installed or not on PATH." >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Error: Docker daemon is not running. Start Docker Desktop (or the Docker service) and try again." >&2
  exit 1
fi

if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "Error: Docker Compose is not available." >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "Error: .env file not found." >&2
  echo "Create it from .env.example and set DB_PASSWORD:" >&2
  echo "  cp .env.example .env" >&2
  exit 1
fi

"${COMPOSE[@]}" up --build -d "$@"
"${COMPOSE[@]}" ps
echo ""
echo "Blockhaven is starting at http://localhost:8080"
echo "Health check: http://localhost:8080/health"
echo "Stop with: ./stop.sh"
