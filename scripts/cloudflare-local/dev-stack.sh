#!/usr/bin/env bash
# Runs `alchemy dev` for the local stack:
#   full        API, automation, and state Workers plus the app and public site
#   backend     the three backend Workers only
#   acceptance  the backend with controlled Provider entrypoints
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# shellcheck source=local-env.sh
source "$repo_root/scripts/cloudflare-local/local-env.sh"
# shellcheck source=container-runtime.sh
source "$repo_root/scripts/cloudflare-local/container-runtime.sh"

scope="${1:-full}"
case "$scope" in
  full | backend | acceptance) ;;
  *)
    printf 'usage: dev-stack.sh [full|backend|acceptance]\n' >&2
    exit 2
    ;;
esac

cd "$repo_root"
load_local_env "$repo_root/.env"
configure_local_network "$repo_root"

export MEDIAS_DEV_ACCEPTANCE=false
export MEDIAS_DEV_CONTAINERS="${MEDIAS_DEV_CONTAINERS:-true}"
if [[ "$scope" == "acceptance" ]]; then
  export MEDIAS_DEV_ACCEPTANCE=true
  if [[ "$MEDIAS_DEV_CONTAINERS" != "true" ]]; then
    printf 'Acceptance publication runs need MEDIAS_DEV_CONTAINERS=true.\n' >&2
    exit 1
  fi
fi
case "$MEDIAS_DEV_CONTAINERS" in
  true)
    if ! require_container_runtime 'the local media processor'; then
      printf 'Set MEDIAS_DEV_CONTAINERS=false to boot without processing.\n' >&2
      exit 1
    fi
    ;;
  false) ;;
  *)
    printf 'MEDIAS_DEV_CONTAINERS must be true or false, got: %s\n' \
      "$MEDIAS_DEV_CONTAINERS" >&2
    exit 1
    ;;
esac

"$repo_root/scripts/cloudflare-local/database.sh" start
postgres_endpoint="$(node "$repo_root/scripts/cloudflare-local/postgres-endpoint.mjs")"
export MEDIAS_DEV_AUTHENTICATED_DATABASE_URL="${MEDIAS_DEV_AUTHENTICATED_DATABASE_URL:-postgres://medias_rls:medias-authenticated-local@${postgres_endpoint}/medias?sslmode=disable}"
export MEDIAS_DEV_SYSTEM_DATABASE_URL="${MEDIAS_DEV_SYSTEM_DATABASE_URL:-postgres://medias_system:medias-system-local@${postgres_endpoint}/medias?sslmode=disable}"
export MEDIAS_AUTHENTICATED_DATABASE_URL="$MEDIAS_DEV_AUTHENTICATED_DATABASE_URL"
export MEDIAS_SYSTEM_DATABASE_URL="$MEDIAS_DEV_SYSTEM_DATABASE_URL"

# Local development never holds cloud credentials, so no run can change a live
# Cloudflare account.
unset CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL ALCHEMY_PROFILE
export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
export CLOUDFLARE_API_TOKEN=local-development-has-no-cloud-credentials
export ALCHEMY_TELEMETRY_DISABLED=1
# Astro self-daemonizes in agentic shells unless this is set.
export ASTRO_DEV_BACKGROUND=1

stage_owner="$(id -un | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9' | cut -c1-30)"
arguments=(dev --stage "dev_${stage_owner:-local}" --env-file /dev/null --no-input)
if [[ "$scope" != "full" ]]; then
  arguments+=(--exclude FrontendApp --exclude PublicSite)
fi

if [[ "${MEDIAS_DEV_EMULATE:-0}" == "1" && -z "${PROVIDER_ORIGIN_TIKTOK_AUTH:-}" ]]; then
  emulate_log_dir="$repo_root/.alchemy/logs"
  emulate_env_file="$repo_root/.alchemy/dev-stack-emulate.$$.env"
  emulate_log="$emulate_log_dir/dev-stack-emulate.log"
  mkdir -p "$emulate_log_dir"
  rm -f "$emulate_env_file"
  : >"$emulate_log"

  setsid node "$repo_root/scripts/cloudflare-local/emulate.mjs" \
    --write-env "$emulate_env_file" >"$emulate_log" 2>&1 &
  emulate_pid=$!
  alchemy_pid=""
  cleanup_emulated_stack() {
    local status=$?
    trap - EXIT INT TERM
    if [[ -n "$alchemy_pid" ]]; then
      kill -TERM "$alchemy_pid" >/dev/null 2>&1 || true
      wait "$alchemy_pid" >/dev/null 2>&1 || true
    fi
    kill -TERM -- "-$emulate_pid" >/dev/null 2>&1 || kill -TERM "$emulate_pid" >/dev/null 2>&1 || true
    wait "$emulate_pid" >/dev/null 2>&1 || true
    rm -f "$emulate_env_file"
    exit "$status"
  }
  trap cleanup_emulated_stack EXIT
  trap 'cleanup_emulated_stack' INT TERM

  emulate_ready=0
  for _ in $(seq 1 300); do
    if [[ -s "$emulate_env_file" ]]; then
      emulate_ready=1
      break
    fi
    if ! kill -0 "$emulate_pid" 2>/dev/null; then
      break
    fi
    sleep 0.1
  done
  if ((emulate_ready == 0)); then
    printf 'Local social-media emulators did not become ready.\n' >&2
    cat "$emulate_log" >&2 2>/dev/null || true
    exit 1
  fi

  set -a
  # shellcheck disable=SC1090
  source "$emulate_env_file"
  set +a
  printf 'Social emulators: facebook=%s instagram=%s threads=%s tiktok=%s youtube=%s\n' \
    "${PROVIDER_ORIGIN_FACEBOOK_AUTH:-}" \
    "${PROVIDER_ORIGIN_INSTAGRAM_AUTH:-}" \
    "${PROVIDER_ORIGIN_THREADS_AUTH:-}" \
    "${PROVIDER_ORIGIN_TIKTOK_AUTH:-}" \
    "${PROVIDER_ORIGIN_YOUTUBE_AUTH:-}"
  printf 'Local backend using http://%s:%s\n' "$MEDIAS_API_HOST" "$MEDIAS_API_PORT"
  "$repo_root/node_modules/.bin/alchemy" "${arguments[@]}" alchemy.dev.run.ts &
  alchemy_pid=$!
  wait "$alchemy_pid"
  exit $?
fi

printf 'Local backend using http://%s:%s\n' "$MEDIAS_API_HOST" "$MEDIAS_API_PORT"
exec "$repo_root/node_modules/.bin/alchemy" "${arguments[@]}" alchemy.dev.run.ts
