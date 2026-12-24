#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  printf 'usage: perf-auth.sh BASE_URL OUTPUT_ENV\n' >&2
  exit 2
fi

base_url="${1%/}"
output="$2"
origin="${MEDIAS_PERF_ORIGIN:-$base_url}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT HUP INT TERM

mint_jwt() {
  local email=$1
  local cookie="$work/${email%%@*}.cookies"
  curl --fail --silent --show-error --cookie-jar "$cookie" \
    --request POST "$base_url/api/auth/sign-in/email" \
    --header 'content-type: application/json' \
    --header "Origin: $origin" \
    --data "{\"email\":\"$email\",\"password\":\"MediasLocal1!\"}" \
    --output /dev/null
  curl --fail --silent --show-error --include --cookie "$cookie" \
    "$base_url/api/auth/get-session" |
    sed -n 's/^[Ss]et-[Aa]uth-[Jj][Ww][Tt]: //p' |
    tr -d '\r' |
    tail -1
}

alpha="$(mint_jwt alpha@medias.local)"
beta="$(mint_jwt beta@medias.local)"
if [[ -z "$alpha" || -z "$beta" ]]; then
  printf 'could not mint local performance JWTs\n' >&2
  exit 1
fi

umask 077
cat >"$output" <<EOF
K6_ALPHA_JWT=$alpha
K6_BETA_JWT=$beta
EOF
printf 'wrote local performance credentials to %s\n' "$output"
