#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="${VERCEL_ENV_FILE:-.env.vercel.local}"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE"
  echo "Create it from .env.vercel.local.example before deploying."
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

required_vars=("VERCEL_TOKEN" "VERCEL_PROJECT")
for required_var in "${required_vars[@]}"; do
  if [[ -z "${!required_var:-}" ]]; then
    echo "Missing $required_var in $ENV_FILE"
    exit 1
  fi
done

scope_args=()
if [[ -n "${VERCEL_SCOPE:-}" ]]; then
  scope_args=(--scope "$VERCEL_SCOPE")
fi

if [[ ! -f ".vercel/project.json" ]]; then
  echo "Linking directory to Vercel project '$VERCEL_PROJECT'..."
  npx vercel link \
    --yes \
    --non-interactive \
    --project "$VERCEL_PROJECT" \
    --token "$VERCEL_TOKEN" \
    "${scope_args[@]}"
fi

target_env="preview"
for ((i = 1; i <= $#; i++)); do
  arg="${!i}"
  if [[ "$arg" == "--prod" || "$arg" == "--target=production" ]]; then
    target_env="production"
    break
  fi
  if [[ "$arg" == "--target" ]]; then
    next_index=$((i + 1))
    next_arg="${!next_index:-}"
    if [[ "$next_arg" == "production" ]]; then
      target_env="production"
      break
    fi
  fi
done

branch_name="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")"
echo "Deploying $target_env from branch '$branch_name'..."

npx vercel deploy \
  --yes \
  --non-interactive \
  --token "$VERCEL_TOKEN" \
  --meta "gitBranch=$branch_name" \
  "${scope_args[@]}" \
  "$@"
