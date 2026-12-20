#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../app"
# Fresh local storage for each CI job; no real cloud credentials or deployment.
state_dir=$(mktemp -d)
log="$state_dir/wrangler.log"
pid=""
cleanup() {
  if [[ -n "$pid" ]]; then
    kill -- "-$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  if [[ ${1:-0} != 0 ]]; then cat "$log" >&2 || true; fi
  rm -rf -- "$state_dir"
}
trap 'cleanup $?' EXIT
export CI=true WRANGLER_SEND_METRICS=false
setsid bun run dev --local --ip 127.0.0.1 --port 8787 --inspector-port 9229 --persist-to "$state_dir/storage" >"$log" 2>&1 &
pid=$!
ready=false
for _ in $(seq 1 40); do
  status=$(curl --noproxy '*' --max-time 2 -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/ws/ci-preflight || true)
  if [[ "$status" == 426 ]]; then ready=true; break; fi
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  echo "Local Worker did not become ready" >&2
  exit 1
fi
if (( $# > 0 )); then
  "$@"
else
  for players in 2 3 6; do
    bun ../e2e/multiplayer.mjs --base http://127.0.0.1:8787 --players "$players"
  done
fi
