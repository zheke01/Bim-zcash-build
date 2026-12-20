# Multiplayer acceptance tests

The harness drives the real WebSocket protocol, not the browser UI. It checks
new state broadcasts from each client after actions, private sealed bids,
turn ownership, reconnects, identity immutability, and room isolation within
one environment.

CI runs the 2-, 3-, and 6-player scenarios with a fresh **local** Worker and
temporary storage. To reproduce on Linux after `cd app && bun install --frozen-lockfile && bun run build`:

```bash
bash ../e2e/run-local.sh
```

For the deployed staging site (only after access is authorized):
```bash
bun e2e/multiplayer.mjs --base https://elka-auction-staging.higgsfield.app --players 3
```

The script refuses all targets except the designated staging origin and the
loopback dev server. It checks the HTTP preflight before creating rooms.
The full suite mutates fresh test rooms and does not delete remote storage.
Use one authorized staging run at a time; no production tests are included.
The staging visibility gate, cross-deployment namespace isolation, and
browser UI E2E still need separate verification.

## Browser and expanded regression coverage

The Chromium smoke suite starts independent browser contexts against a fresh
local Worker. It also checks artwork decoding, 390 px layout, audio gesture/mute,
timers, stale-client bounded reload, legacy refusal, and the **simulated**
testnet claim/confirmation/payout flow. It never opens a wallet link.

After installing the pinned browser dependencies (see root README):

```bash
bash e2e/run-local.sh node ../e2e/browser/smoke.cjs
```

Phase 9 adds a full-game seeded matrix over every player count and both modes,
UTF-8 frame/action size regressions and a Workerd cancellation/refund test
covering stale refs, address locks, token absence and
cross-room payment isolation. All are local; the live platform and on-chain
behavior are explicitly excluded.
