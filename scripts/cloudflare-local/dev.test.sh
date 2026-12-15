#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
fixture="$(mktemp -d)"
first_launcher=""
second_launcher=""
unrelated_pid=""

cleanup_fixture() {
  local pid
  for pid in "$first_launcher" "$second_launcher" "$unrelated_pid"; do
    [[ -z "$pid" ]] || kill -TERM "$pid" 2>/dev/null || true
  done
  for pid in "$first_launcher" "$second_launcher" "$unrelated_pid"; do
    [[ -z "$pid" ]] || wait "$pid" 2>/dev/null || true
  done
  rm -rf "$fixture"
}
trap cleanup_fixture EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

real_node="$(command -v node)"

sanitized_path=""
IFS=':' read -r -a path_entries <<<"$PATH"
for entry in "${path_entries[@]}"; do
  case "$entry" in
    "$HOME/.local/bin" | "$HOME/bin") continue ;;
  esac
  sanitized_path="${sanitized_path:+$sanitized_path:}$entry"
done
export LAUNCHER_PATH="$fixture/bin:$sanitized_path"
export MEDIAS_CLOUDFLARED_BIN="$fixture/bin/cloudflared"
export COMMAND_LOG="$fixture/commands.log"
printf 'fixture certificate material\n' >"$fixture/cert.pem"
export TUNNEL_ORIGIN_CERT="$fixture/cert.pem"

mkdir -p \
  "$fixture/bin" \
  "$fixture/node_modules/.bin" \
  "$fixture/scripts/cloudflare-local"
cp "$repo_root/scripts/cloudflare-local/dev.sh" \
  "$fixture/scripts/cloudflare-local/dev.sh"
cp "$repo_root/scripts/cloudflare-local/dev-tunnel.sh" \
  "$fixture/scripts/cloudflare-local/dev-tunnel.sh"
cp "$repo_root/scripts/cloudflare-local/quick-tunnel-url.mjs" \
  "$fixture/scripts/cloudflare-local/quick-tunnel-url.mjs"
cp "$repo_root/scripts/cloudflare-local/local-env.sh" \
  "$fixture/scripts/cloudflare-local/local-env.sh"
cp "$repo_root/scripts/cloudflare-local/container-runtime.sh" \
  "$fixture/scripts/cloudflare-local/container-runtime.sh"
cp "$repo_root/scripts/cloudflare-local/tunnel-config.sh" \
  "$fixture/scripts/cloudflare-local/tunnel-config.sh"
cp "$repo_root/scripts/cloudflare-local/tunnel-hostname.mjs" \
  "$fixture/scripts/cloudflare-local/tunnel-hostname.mjs"
cp "$repo_root/scripts/cloudflare-local/emulate.mjs" \
  "$fixture/scripts/cloudflare-local/emulate.mjs"
chmod +x "$fixture/scripts/cloudflare-local/"*.sh

cat >"$fixture/.env" <<'EOF'
ALLOWED_ORIGINS=
APP_URL=
PUBLIC_SITE_URL=
MEDIAS_DEV_TUNNEL=1
MEDIAS_TUNNEL_DOMAIN=medias.meltiply.com
TUNNEL_TRANSPORT_PROTOCOL=auto
EOF

cat >"$fixture/bin/node" <<EOF
#!/usr/bin/env bash
set -euo pipefail
if [[ "\${1:-}" == *quick-tunnel-url.mjs || "\${1:-}" == *tunnel-hostname.mjs ]]; then
  exec "$real_node" "\$@"
fi
if [[ "\${1:-}" == *emulate.mjs ]]; then
  printf 'emulate %s APP_URL=%s\n' "\$*" "\${APP_URL:-}" >>"\${COMMAND_LOG:?}"
  env_file=""
  previous=""
  for argument in "\$@"; do
    if [[ "\$previous" == "--write-env" ]]; then
      env_file=\$argument
    fi
    previous=\$argument
  done
  base="\${MEDIAS_EMULATE_PORT_BASE:-4110}"
  mkdir -p "\$(dirname "\$env_file")"
  cat >"\$env_file" <<EMULATE_ENV
export FACEBOOK_CLIENT_ID='facebook-local-app'
export FACEBOOK_CLIENT_SECRET='facebook-local-secret'
export FACEBOOK_LIVE_ACCEPTED='true'
export INSTAGRAM_CLIENT_ID='instagram-local-app'
export INSTAGRAM_CLIENT_SECRET='instagram-local-secret'
export INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED='true'
export INSTAGRAM_LIVE_ACCEPTED='true'
export PROVIDER_ORIGIN_FACEBOOK_AUTH="http://127.0.0.1:\$((base + 0))"
export PROVIDER_ORIGIN_FACEBOOK_GRAPH="http://127.0.0.1:\$((base + 0))"
export PROVIDER_ORIGIN_FACEBOOK_UPLOAD="http://127.0.0.1:\$((base + 0))"
export PROVIDER_ORIGIN_INSTAGRAM_API="http://127.0.0.1:\$((base + 1))"
export PROVIDER_ORIGIN_INSTAGRAM_AUTH="http://127.0.0.1:\$((base + 1))"
export PROVIDER_ORIGIN_INSTAGRAM_GRAPH="http://127.0.0.1:\$((base + 1))"
export PROVIDER_ORIGIN_THREADS_AUTH="http://127.0.0.1:\$((base + 2))"
export PROVIDER_ORIGIN_THREADS_GRAPH="http://127.0.0.1:\$((base + 2))"
export PROVIDER_ORIGIN_TIKTOK_API="http://127.0.0.1:\$((base + 3))"
export PROVIDER_ORIGIN_TIKTOK_AUTH="http://127.0.0.1:\$((base + 3))"
export PROVIDER_ORIGIN_YOUTUBE_ANALYTICS="http://127.0.0.1:\$((base + 4))"
export PROVIDER_ORIGIN_YOUTUBE_API="http://127.0.0.1:\$((base + 4))"
export PROVIDER_ORIGIN_YOUTUBE_AUTH="http://127.0.0.1:\$((base + 4))"
export PROVIDER_ORIGIN_YOUTUBE_TOKEN="http://127.0.0.1:\$((base + 4))"
export THREADS_CLIENT_ID='threads-local-app'
export THREADS_CLIENT_SECRET='threads-local-secret'
export THREADS_ENGAGEMENT_LIVE_ACCEPTED='true'
export THREADS_LIVE_ACCEPTED='true'
export TIKTOK_CLIENT_KEY='tiktok-local-app'
export TIKTOK_CLIENT_SECRET='tiktok-local-secret'
export TIKTOK_LIVE_ACCEPTED='true'
export TIKTOK_MEDIA_URL_PREFIX='https://media.medias.local/m/'
export YOUTUBE_LIVE_ACCEPTED='true'
export YOUTUBE_SHORTS_CLIENT_ID='youtube-local-app.apps.googleusercontent.com'
export YOUTUBE_SHORTS_CLIENT_SECRET='youtube-local-secret'
EMULATE_ENV
  printf '%s\n' "\$\$" >"\${MEDIAS_DEV_FIXTURE:?}/emulate.pid"
  trap 'exit 0' TERM
  while :; do
    sleep 1
  done
fi
if [[ "\${1:-}" == "-e" ]]; then
  if grep -q 'resolve4' <<<"\${2:-}"; then
    [[ "\${FIXTURE_DNS_OK:-1}" == "1" ]] && exit 0
    exit 1
  fi
  exec "$real_node" "\$@"
fi
printf '127.0.0.1\n'
EOF

cat >"$fixture/bin/cloudflared" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf 'cloudflared %s\n' "$*" >>"${COMMAND_LOG:?}"
printf 'transport=%s\n' "${TUNNEL_TRANSPORT_PROTOCOL:-auto}" >>"${COMMAND_LOG:?}"

case "$*" in
  *tunnel\ list*)
    if [[ "${FIXTURE_TUNNEL_EXISTS:-0}" == "1" ]]; then
      printf '[{"id":"11111111-2222-3333-4444-555555555555","name":"%s"}]\n' \
        "${MEDIAS_TUNNEL_NAME:-medias-dev}"
    else
      printf '[]\n'
    fi
    exit 0
    ;;
  *tunnel\ ingress\ validate*)
    # Reject a config with no catch-all, the way cloudflared does.
    if grep -q 'http_status:404' "$2"; then
      printf 'OK\n'
      exit 0
    fi
    printf 'catch-all rule is required\n' >&2
    exit 1
    ;;
  *tunnel\ ingress\ rule*)
    exit 0
    ;;
  *tunnel\ create*|*tunnel\ route\ dns*)
    printf 'created\n'
    exit 0
    ;;
esac

url=""
previous=""
for argument in "$@"; do
  if [[ "$previous" == "--url" ]]; then
    url=$argument
  fi
  previous=$argument
done
if [[ -n "$url" ]]; then
  printf 'INF Requesting new quick Tunnel on trycloudflare.com...\n'
  printf 'INF |  https://fixture-%s.trycloudflare.com  |\n' "${url##*:}"
else
  printf 'INF Starting named tunnel\n'
fi
printf 'connector online\n'
trap 'exit 0' TERM
while :; do
  sleep 1
done
EOF

cat >"$fixture/bin/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
for argument in "$@"; do
  case "$argument" in
    https://fixture-*.trycloudflare.com/* | https://dev-tunnel.medias.meltiply.com/*)
      if [[ "${FIXTURE_ACCESS_REDIRECT:-0}" == "1" ]]; then
        printf '302 https://fixture.cloudflareaccess.com/cdn-cgi/access/login'
      else
        printf '200 '
      fi
      exit 0
      ;;
  esac
done
exit 7
EOF

cat >"$fixture/scripts/cloudflare-local/dev-stack.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
{
  printf 'scope=%s\n' "${1:-}"
  printf 'MEDIAS_API_PORT=%s\n' "${MEDIAS_API_PORT:-}"
  printf 'ALLOWED_ORIGINS=%s\n' "${ALLOWED_ORIGINS:-}"
  printf 'APP_URL=%s\n' "${APP_URL:-}"
  printf 'PUBLIC_SITE_URL=%s\n' "${PUBLIC_SITE_URL:-}"
  env | grep -E '^(PROVIDER_ORIGIN_[A-Z0-9_]+|FACEBOOK_LIVE_ACCEPTED|INSTAGRAM_LIVE_ACCEPTED|INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED|THREADS_LIVE_ACCEPTED|THREADS_ENGAGEMENT_LIVE_ACCEPTED|TIKTOK_LIVE_ACCEPTED|TIKTOK_MEDIA_URL_PREFIX|YOUTUBE_LIVE_ACCEPTED)=' | sort || true
} >"$MEDIAS_DEV_FIXTURE/stack.env"
sleep 60 &
printf '%s\n' "$!" >"$MEDIAS_DEV_FIXTURE/service.pid"
exit 17
EOF
chmod +x \
  "$fixture/bin/node" \
  "$fixture/bin/cloudflared" \
  "$fixture/bin/curl" \
  "$fixture/scripts/cloudflare-local/dev-stack.sh"

fail() {
  printf '%s\n' "$1" >&2
  local captured
  for captured in "$fixture"/dev-*.log; do
    [[ -f "$captured" ]] || continue
    printf -- '--- %s ---\n' "$(basename "$captured")" >&2
    cat "$captured" >&2 2>/dev/null || true
  done
  exit 1
}

expect_contains() {
  local file=$1 needle=$2 label=$3
  [[ -f "$file" ]] || fail "$label: $file was never written"
  grep -Fq -- "$needle" "$file" || fail "$label: $file does not contain '$needle'"
}

reset_run_state() {
  rm -rf "$fixture/.alchemy"
  rm -f "$fixture"/*.pid "$fixture/stack.env"
}

log_file="$fixture/dev.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    PUBLIC_SITE_DEV_PORT=9913 \
    MEDIAS_DEV_TUNNEL_MODE=quick \
    TUNNEL_TRANSPORT_PROTOCOL=http2 \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "17" ]] || fail "expected backend exit status 17, got $status"

app_tunnel="https://fixture-9912.trycloudflare.com"
public_tunnel="https://fixture-9913.trycloudflare.com"

expect_contains "$log_file" "$app_tunnel" app-url-summary
expect_contains "$log_file" "$public_tunnel" public-url-summary
expect_contains "$COMMAND_LOG" "transport=http2" quick-container-transport
if grep -q 'transport=auto' "$COMMAND_LOG"; then
  fail "root .env overwrote the container's Quick Tunnel transport"
fi
expect_contains "$log_file" "app=http://127.0.0.1:9912" local-app-origin
expect_contains "$log_file" "api=http://127.0.0.1:9911" local-api-origin

[[ ! -e "$fixture/frontend/app/.dev.vars" ]] ||
  fail "dev.sh must not write frontend/app/.dev.vars"

if grep -qE 'tunnel (create|route dns)' "$COMMAND_LOG"; then
  fail "the default quick-tunnel run provisioned account resources"
fi
if [[ -f "$fixture/.dev-tunnel/config.yml" ]]; then
  fail "the default quick-tunnel run wrote a named-tunnel config"
fi
expect_contains "$log_file" "deletes this tunnel and its DNS record" cleanup-promise

expect_contains "$fixture/stack.env" "scope=full" full-stack-launch
expect_contains "$fixture/stack.env" "MEDIAS_API_PORT=9911" api-port
expect_contains "$fixture/stack.env" "APP_URL=$app_tunnel" app-canonical-origin
expect_contains "$fixture/stack.env" \
  "PUBLIC_SITE_URL=$public_tunnel" public-canonical-origin
expect_contains "$fixture/stack.env" \
  "ALLOWED_ORIGINS=http://127.0.0.1:9912,$app_tunnel" worker-allowed-origins

read -r pid <"$fixture/service.pid"
! kill -0 "$pid" 2>/dev/null || fail "service $pid survived a stack failure"
if pgrep -f "$fixture/bin/cloudflared" >/dev/null 2>&1; then
  fail "a quick tunnel survived a stack failure"
fi
[[ -s "$fixture/.alchemy/logs/quick-tunnel-app.log" ]] || fail "app tunnel log missing"
[[ -s "$fixture/.alchemy/logs/quick-tunnel-public.log" ]] ||
  fail "public tunnel log missing"

reset_run_state
: >"$COMMAND_LOG"
export FIXTURE_TUNNEL_EXISTS=0
log_file="$fixture/dev-named.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    PUBLIC_SITE_DEV_PORT=9913 \
    MEDIAS_DEV_TUNNEL_MODE=named \
    TUNNEL_TRANSPORT_PROTOCOL=http2 \
    MEDIAS_TUNNEL_BRANCH=dev-tunnel \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "17" ]] || fail "expected backend exit 17 in named mode, got $status"
expect_contains "$log_file" "opts out of Cloudflare's automatic cleanup" named-leak-warning

expect_contains "$log_file" "Using this branch's named Cloudflare Tunnel" named-mode-notice
expect_contains "$log_file" "Tunnel live: app and API reachable" named-health-probe
expect_contains "$COMMAND_LOG" "transport=http2" named-container-transport
if grep -q 'transport=auto' "$COMMAND_LOG"; then
  fail "root .env overwrote the container's named tunnel transport"
fi
expect_contains "$log_file" "Creating tunnel medias-dev-dev-tunnel" tunnel-created
expect_contains "$log_file" "app + api  https://dev-tunnel.medias.meltiply.com" named-app-url
expect_contains "$fixture/stack.env" \
  "APP_URL=https://dev-tunnel.medias.meltiply.com" named-api-base
expect_contains "$fixture/stack.env" \
  "ALLOWED_ORIGINS=http://127.0.0.1:9912,https://dev-tunnel.medias.meltiply.com" \
  named-allowed-origins
if grep -q 'trycloudflare' "$COMMAND_LOG"; then
  fail "named mode still launched a quick tunnel"
fi

expect_contains "$COMMAND_LOG" "tunnel create medias-dev-dev-tunnel" tunnel-create-argv
expect_contains "$COMMAND_LOG" \
  "tunnel route dns medias-dev-dev-tunnel dev-tunnel.medias.meltiply.com" route-app
expect_contains "$COMMAND_LOG" \
  "tunnel route dns medias-dev-dev-tunnel dev-tunnel-public.medias.meltiply.com" route-public
if grep -q 'route dns.*\*' "$COMMAND_LOG"; then
  fail "a per-branch tunnel must not create a wildcard DNS record"
fi

config="$fixture/.dev-tunnel/config.yml"
[[ -f "$config" ]] || fail "named mode did not write a tunnel config"
expect_contains "$config" "tunnel: 'medias-dev-dev-tunnel'" ingress-tunnel-name
expect_contains "$config" "http://127.0.0.1:9912" ingress-app-port
expect_contains "$config" "http://127.0.0.1:9913" ingress-public-port
expect_contains "$config" "http_status:404" ingress-catchall
if grep -q "'\*\.dev" "$config"; then
  fail "a per-branch tunnel must not use a wildcard ingress rule"
fi
public_line="$(grep -n "dev-tunnel-public.medias.meltiply.com" "$config" | cut -d: -f1)"
app_line="$(grep -n "'dev-tunnel.medias.meltiply.com'" "$config" | cut -d: -f1)"
[[ "$public_line" -lt "$app_line" ]] ||
  fail "the public ingress rule must precede the app rule"

reset_run_state
: >"$COMMAND_LOG"
export FIXTURE_TUNNEL_EXISTS=0
log_file="$fixture/dev-named-access.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    PUBLIC_SITE_DEV_PORT=9913 \
    MEDIAS_DEV_TUNNEL_MODE=named \
    TUNNEL_TRANSPORT_PROTOCOL=http2 \
    MEDIAS_TUNNEL_BRANCH=dev-tunnel \
    MEDIAS_DEV_FIXTURE="$fixture" \
    FIXTURE_ACCESS_REDIRECT=1 \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "17" ]] || fail "expected backend exit 17 in Access run, got $status"
expect_contains "$log_file" \
  "Tunnel live: https://dev-tunnel.medias.meltiply.com is reachable behind Cloudflare Access (HTTP 302)" \
  access-health-probe
if grep -q "did not answer /api/v1/health" "$log_file"; then
  fail "an Access login redirect was reported as a failed health probe"
fi
unset FIXTURE_ACCESS_REDIRECT

reset_run_state
log_file="$fixture/dev-nolunnel.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    PUBLIC_SITE_DEV_PORT=9913 \
    MEDIAS_DEV_TUNNEL=0 \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "17" ]] || fail "expected backend exit 17 with tunnel disabled, got $status"
expect_contains "$log_file" "Dev tunnel disabled" opt-out-notice
expect_contains "$fixture/stack.env" "APP_URL=http://127.0.0.1:9912" local-app-origin
expect_contains "$fixture/stack.env" \
  "ALLOWED_ORIGINS=http://127.0.0.1:9912" local-allowed-origins
if grep -q '^PROVIDER_ORIGIN_' "$fixture/stack.env"; then
  fail "plain dev.sh unexpectedly exported PROVIDER_ORIGIN_* with MEDIAS_DEV_EMULATE=0"
fi
[[ ! -e "$fixture/emulate.pid" ]] || fail "plain dev.sh unexpectedly launched emulate.mjs"

reset_run_state
: >"$COMMAND_LOG"
log_file="$fixture/dev-emulate.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    PUBLIC_SITE_DEV_PORT=9913 \
    MEDIAS_DEV_TUNNEL=0 \
    MEDIAS_DEV_EMULATE=1 \
    MEDIAS_EMULATE_PORT_BASE=4210 \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "17" ]] || fail "expected backend exit 17 with MEDIAS_DEV_EMULATE=1, got $status"
expect_contains "$COMMAND_LOG" "emulate.mjs" emulate-launcher-started
expect_contains "$COMMAND_LOG" "APP_URL=http://127.0.0.1:9912" emulate-launcher-app-url
expect_contains "$log_file" \
  "Social emulators: facebook=http://127.0.0.1:4210 instagram=http://127.0.0.1:4211 threads=http://127.0.0.1:4212 tiktok=http://127.0.0.1:4213 youtube=http://127.0.0.1:4214" \
  emulate-summary
for expected_var in \
  "PROVIDER_ORIGIN_FACEBOOK_AUTH=http://127.0.0.1:4210" \
  "PROVIDER_ORIGIN_FACEBOOK_GRAPH=http://127.0.0.1:4210" \
  "PROVIDER_ORIGIN_FACEBOOK_UPLOAD=http://127.0.0.1:4210" \
  "PROVIDER_ORIGIN_INSTAGRAM_API=http://127.0.0.1:4211" \
  "PROVIDER_ORIGIN_INSTAGRAM_AUTH=http://127.0.0.1:4211" \
  "PROVIDER_ORIGIN_INSTAGRAM_GRAPH=http://127.0.0.1:4211" \
  "PROVIDER_ORIGIN_THREADS_AUTH=http://127.0.0.1:4212" \
  "PROVIDER_ORIGIN_THREADS_GRAPH=http://127.0.0.1:4212" \
  "PROVIDER_ORIGIN_TIKTOK_API=http://127.0.0.1:4213" \
  "PROVIDER_ORIGIN_TIKTOK_AUTH=http://127.0.0.1:4213" \
  "PROVIDER_ORIGIN_YOUTUBE_ANALYTICS=http://127.0.0.1:4214" \
  "PROVIDER_ORIGIN_YOUTUBE_API=http://127.0.0.1:4214" \
  "PROVIDER_ORIGIN_YOUTUBE_AUTH=http://127.0.0.1:4214" \
  "PROVIDER_ORIGIN_YOUTUBE_TOKEN=http://127.0.0.1:4214" \
  "FACEBOOK_LIVE_ACCEPTED=true" \
  "INSTAGRAM_LIVE_ACCEPTED=true" \
  "INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED=true" \
  "THREADS_LIVE_ACCEPTED=true" \
  "THREADS_ENGAGEMENT_LIVE_ACCEPTED=true" \
  "TIKTOK_LIVE_ACCEPTED=true" \
  "YOUTUBE_LIVE_ACCEPTED=true"; do
  expect_contains "$fixture/stack.env" "$expected_var" "emulate-env-$expected_var"
done
read -r emulate_pid <"$fixture/emulate.pid"
! kill -0 "$emulate_pid" 2>/dev/null || fail "emulate process $emulate_pid survived stack exit"

reset_run_state
: >"$COMMAND_LOG"
log_file="$fixture/dev-emulate-tunnel.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    PUBLIC_SITE_DEV_PORT=9913 \
    MEDIAS_DEV_TUNNEL=1 \
    MEDIAS_DEV_TUNNEL_MODE=quick \
    MEDIAS_DEV_EMULATE=1 \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "1" ]] || fail "expected exit 1 for MEDIAS_DEV_EMULATE=1 with tunnel, got $status"
expect_contains "$log_file" "MEDIAS_DEV_TUNNEL=0 make dev-emulate" emulate-tunnel-hint
[[ ! -e "$fixture/emulate.pid" ]] || fail "emulate.mjs started despite active tunnel"

cat >"$fixture/bin/cloudflared" <<'EOF'
#!/usr/bin/env bash
printf 'ERR failed to request quick Tunnel: connection refused\n' >&2
exit 1
EOF
chmod +x "$fixture/bin/cloudflared"
reset_run_state
log_file="$fixture/dev-failed.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    MEDIAS_DEV_TUNNEL_MODE=quick \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "1" ]] || fail "expected exit 1 when the tunnel cannot publish, got $status"
expect_contains "$log_file" "Could not publish a quick tunnel" tunnel-failure
expect_contains "$log_file" "MEDIAS_DEV_TUNNEL=0 make dev" opt-out-hint
[[ ! -e "$fixture/stack.env" ]] ||
  fail "services booted even though the tunnel could not be published"

export MEDIAS_CLOUDFLARED_BIN="$fixture/bin/no-cloudflared"
reset_run_state
log_file="$fixture/dev-missing.log"
set +e
(
  cd "$fixture"
  PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    MEDIAS_DEV_TUNNEL_MODE=quick \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "17" ]] || fail "expected backend exit 17 without a connector, got $status"
expect_contains "$log_file" "cloudflared is not installed" install-hint
expect_contains "$log_file" "serving local origins only" local-only-notice

cat >"$fixture/bin/cloudflared" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf 'cloudflared %s\n' "$*" >>"${COMMAND_LOG:?}"
case "$*" in
  *tunnel\ list*) printf '[{"id":"abc","name":"medias-dev-dev-tunnel"}]\n' ;;
  *tunnel\ route\ dns*) printf 'INF Added CNAME which will route to this tunnel\n' ;;
  *tunnel\ ingress\ validate*) printf 'OK\n' ;;
  *) exit 0 ;;
esac
exit 0
EOF
chmod +x "$fixture/bin/cloudflared"
export MEDIAS_CLOUDFLARED_BIN="$fixture/bin/cloudflared"
export FIXTURE_DNS_OK=0
mkdir -p "$fixture/dns-bin"
cat >"$fixture/dns-bin/sleep" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf 'dns-retry-delay %s\n' "$*" >>"${COMMAND_LOG:?}"
EOF
chmod +x "$fixture/dns-bin/sleep"
reset_run_state
: >"$COMMAND_LOG"
log_file="$fixture/dev-dns-missing.log"
set +e
(
  cd "$fixture"
  PATH="$fixture/dns-bin:$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 \
    MEDIAS_FRONTEND_PORT=9912 \
    MEDIAS_DEV_TUNNEL_MODE=named \
    MEDIAS_TUNNEL_BRANCH=dev-tunnel \
    MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh" >"$log_file" 2>&1
)
status=$?
set -e
[[ "$status" == "1" ]] || fail "expected exit 1 when the hostname does not resolve, got $status"
expect_contains "$log_file" "does not" dns-not-resolving
expect_contains "$log_file" "cloudflared tunnel login" dns-remedy
expect_contains "$log_file" "propagate" dns-propagation-hint
retry_delays="$(grep -c '^dns-retry-delay ' "$COMMAND_LOG")"
[[ "$retry_delays" == "15" ]] || fail "expected 15 DNS retry delays, got $retry_delays"
[[ ! -e "$fixture/stack.env" ]] || fail "services booted with an unresolvable tunnel"
[[ ! -e "$fixture/.alchemy/logs/named-tunnel.log" ]] ||
  fail "the connector was started despite the hostname not resolving"

reset_run_state
cat >"$fixture/scripts/cloudflare-local/dev-stack.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
sleep 60 &
printf '%s\n' "$!" >"$MEDIAS_DEV_FIXTURE/service.pid"
printf '%s\n' "$$" >"$MEDIAS_DEV_FIXTURE/stack.pid"
trap 'exit 0' TERM
while :; do sleep 0.1; done
EOF

launch_replacement_fixture() {
  exec env PATH="$LAUNCHER_PATH" \
    MEDIAS_API_PORT=9911 MEDIAS_FRONTEND_PORT=9912 \
    PUBLIC_SITE_DEV_PORT=9913 \
    MEDIAS_DEV_TUNNEL=0 MEDIAS_DEV_FIXTURE="$fixture" \
    "$fixture/scripts/cloudflare-local/dev.sh"
}

wait_for_stack() {
  for _ in $(seq 1 200); do
    if [[ -s "$fixture/stack.pid" && -s "$fixture/service.pid" ]]; then
      return 0
    fi
    sleep 0.05
  done
  fail "replacement stack did not start"
}

sleep 60 &
unrelated_pid=$!
mkdir -p "$fixture/.alchemy"
printf '%s\n' "$unrelated_pid" >"$fixture/.alchemy/dev.pid"
launch_replacement_fixture >"$fixture/dev-replace-first.log" 2>&1 &
first_launcher=$!
wait_for_stack
old_services=()
for service in stack service; do
  read -r pid <"$fixture/$service.pid"
  old_services+=("$pid")
done
rm -f "$fixture"/{stack,service}.pid
launch_replacement_fixture >"$fixture/dev-replace-second.log" 2>&1 &
second_launcher=$!
wait_for_stack
set +e
wait "$first_launcher"
status=$?
set -e
first_launcher=""
[[ "$status" == 143 ]] || fail "replaced launcher exited $status, expected 143"
for pid in "${old_services[@]}"; do
  ! kill -0 "$pid" 2>/dev/null || fail "replacement left old service $pid alive"
done
kill -0 "$unrelated_pid" || fail "replacement killed an unrelated stale PID"
read -r active_launcher <"$fixture/.alchemy/dev.pid"
kill -TERM "$active_launcher"
set +e
wait "$second_launcher"
status=$?
set -e
second_launcher=""
[[ "$status" == 143 ]] || fail "replacement shutdown exited $status, expected 143"
for service in stack service; do
  read -r pid <"$fixture/$service.pid"
  ! kill -0 "$pid" 2>/dev/null || fail "shutdown left replacement service $pid alive"
done
kill -TERM "$unrelated_pid"
wait "$unrelated_pid" 2>/dev/null || true
unrelated_pid=""

cp "$repo_root/scripts/cloudflare-local/dev-stack.sh" \
  "$fixture/scripts/cloudflare-local/dev-stack.sh"
cat >"$fixture/scripts/cloudflare-local/database.sh" <<'EOF'
#!/usr/bin/env bash
printf 'database %s\n' "$*" >>"${COMMAND_LOG:?}"
EOF
cat >"$fixture/node_modules/.bin/alchemy" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf 'alchemy %s\n' "$*" >>"${COMMAND_LOG:?}"
for name in CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY \
  CLOUDFLARE_EMAIL ALCHEMY_PROFILE MEDIAS_DEV_ACCEPTANCE \
  MEDIAS_DEV_SYSTEM_DATABASE_URL; do
  printf '%s=%s\n' "$name" "${!name-unset}" >>"$COMMAND_LOG"
done
EOF
chmod +x \
  "$fixture/scripts/cloudflare-local/database.sh" \
  "$fixture/node_modules/.bin/alchemy"
cat >>"$fixture/.env" <<'EOF'
CLOUDFLARE_API_TOKEN=live-token-from-env-file
CLOUDFLARE_API_KEY=live-key-from-env-file
ALCHEMY_PROFILE=production
EOF

run_stack() {
  : >"$COMMAND_LOG"
  (
    cd "$fixture"
    env PATH="$LAUNCHER_PATH" CLOUDFLARE_ACCOUNT_ID=live-account-from-shell \
      MEDIAS_DEV_CONTAINERS="$2" \
      "$fixture/scripts/cloudflare-local/dev-stack.sh" "$1" \
      >"$fixture/dev-stack.log" 2>&1
  )
}

run_stack backend false || fail "backend scope failed"
expect_contains "$COMMAND_LOG" "database start" database-first
expect_contains "$COMMAND_LOG" "--exclude FrontendApp --exclude PublicSite" backend-scope
expect_contains "$COMMAND_LOG" "alchemy.dev.run.ts" local-stack-file
expect_contains "$COMMAND_LOG" \
  "CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000" placeholder-account
expect_contains "$COMMAND_LOG" \
  "CLOUDFLARE_API_TOKEN=local-development-has-no-cloud-credentials" placeholder-token
expect_contains "$COMMAND_LOG" "CLOUDFLARE_API_KEY=unset" no-api-key
expect_contains "$COMMAND_LOG" "ALCHEMY_PROFILE=unset" no-profile
expect_contains "$COMMAND_LOG" "MEDIAS_DEV_ACCEPTANCE=false" product-entrypoints
expect_contains "$COMMAND_LOG" \
  "MEDIAS_DEV_SYSTEM_DATABASE_URL=postgres://medias_system:" system-database
if grep -q 'live-' "$COMMAND_LOG"; then
  fail "a cloud credential reached alchemy dev"
fi

run_stack full false || fail "full scope failed"
if grep -q -- '--exclude' "$COMMAND_LOG"; then
  fail "the full stack excluded a resource"
fi

for rejected in "acceptance false" "backend sometimes" "everything false"; do
  read -r scope containers <<<"$rejected"
  ! run_stack "$scope" "$containers" || fail "dev-stack.sh accepted: $rejected"
  [[ ! -s "$COMMAND_LOG" ]] || fail "side effects before rejecting: $rejected"
done

printf 'cloudflare local development lifecycle tests passed\n'
