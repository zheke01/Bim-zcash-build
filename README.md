# Bim-zcash-build — Собери ёлку (Build-a-Tree)

A Russian-language Christmas tree auction party game for **2–6 players**.
Play together on one device or online with an eight-character room code.
Bid with fictional in-game dollars, decorate a tree, and vote for the worst
tree at the end. Every third auction lot is sealed; bought decorations remain
owned. Optional Zcash **TESTNET** prize requests are separate from game cash.

## Play / submission

Existing production URL: https://elka-auction.higgsfield.app/

The URL is a deployment target, **not proof that the newest revision is live**.
See the [release checklist](docs/RELEASE-CHECKLIST.md) for deployment evidence.
To play online, create a room, share the code, register names, set the number
of lots and timer, and start. For one device, select the local mode and enter
the players' names. The host controls the lobby and can end the auction.
Free play is the default and requires no wallet.

The optional testnet pot is strictly non-custodial and manually reconciled.
The game never sends a transaction or checks the chain. Do not use real ZEC.
See [testnet flow, prize rules and limitations](docs/ZCASH-TESTNET.md).

## Local development / verification

Prerequisites: Git, Bun 1.5.0 (pinned in package.json/CI), Linux for the
automated local Worker harness; Node/npm for Playwright browser tests.

```bash
cd app
bun install --frozen-lockfile
bun run build
bun run test
bun audit
# Optional local interactive server (stop before running the automated harness):
bun run dev --local --ip 127.0.0.1 --port 8787
```

From the repo root, after building (no running server on port 8787):

```bash
bash e2e/run-local.sh
cd e2e/browser
npm ci --ignore-scripts
npm exec --offline -- playwright install --with-deps chromium
cd ../..
bash e2e/run-local.sh node ../e2e/browser/smoke.cjs
```

CI builds and tests the actual Worker bundle on localhost with temporary storage.
It never deploys or sends transactions. The production URL is explicitly blocked
by scripted multiplayer tests. A green test is not evidence of a production deployment.

## Repository map

| Path | Purpose |
| --- | --- |
| `app/src/logic.js` | Deterministic auction, inventory, voting and individualized view |
| `app/src/room.ts` | Durable Object: authentication, sockets, storage, timers and payment actions |
| `app/src/worker.ts` / `protocol.ts` | Routing and bounded untrusted wire inputs |
| `app/src/timers.ts` / `alarm.ts` | Server decision deadlines and idle retirement |
| `app/src/payments.ts` / `zcash.ts` | Optional testnet ledger, allocation and ZIP-321 request generation |
| `app/public/` | Browser app, original WebP artwork, WebAudio and QR rendering |
| `app/scripts/` | Worker/client bundling, release fingerprint and contract verification |
| `app/tests/` / `e2e/` | Workerd, multiplayer and Chromium regression tests |
| [Architecture](ARCHITECTURE.md) | State, trust boundaries, build and release model |
| [Game rules](docs/GAME.md) | Catalogue, auction, design and audio |
| [Security review](docs/SECURITY-REVIEW.md) | Controls, evidence, known unresolved risks |
| [Release checklist](docs/RELEASE-CHECKLIST.md) | Exact revision, manual staging, cutover and rollback |
| [Demo guide](docs/DEMO.md) | Hackathon demo sequence, safe testnet simulation and recovery |

## Contribution / deployment

`main` is reviewed source of truth; `staging` is a separately mirrored candidate.
Use topic branches and PRs. Never edit platform deployment repositories by hand.
A platform deployment requires separate owner authorization and exact revision
verification. Keep the app free/testnet-only. Do not commit credentials, wallet
secrets, local storage exports or build output.
