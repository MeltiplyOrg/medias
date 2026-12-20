#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$repo_root"

if ! command -v safe-anything >/dev/null 2>&1; then
  echo "safe-anything is not installed; run ./scripts/ci/install-quality-tool.sh safe-anything" >&2
  exit 2
fi

canary_dir=$(mktemp -d)
trap 'rm -rf -- "$canary_dir"' EXIT
canary_prefix='const password = "Safe'
canary_body='AnythingCanary123!";'
printf '%s%s\n' "$canary_prefix" "$canary_body" >"$canary_dir/canary.ts"
set +e
safe-anything "$canary_dir" --offline --severity medium --fail-on medium >"$canary_dir/report" 2>&1
canary_status=$?
set -e
if [[ $canary_status -eq 0 ]] || ! grep -q 'secret\.hardcoded-password' "$canary_dir/report"; then
  cat "$canary_dir/report" >&2
  echo "safe-anything canary was not detected" >&2
  exit 1
fi

safe-anything . --offline --severity medium --baseline .safe-anything-baseline.json --fail-on medium
