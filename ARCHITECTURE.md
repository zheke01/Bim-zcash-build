# Build-a-Tree architecture — integrated Phases 1–8

## Topology and trust boundary

```text
Browser: index.html + bundled client.js + local art
    | same host WebSocket /ws/<room>
    v
Worker (worker.ts): validate path and browser Origin
    |
    v
Room Durable Object (one object per code)
    | parse protocol, authenticate seat, validate and apply intention
    |-- logic.js: deterministic rules + per-player view
    |-- timers.ts / alarm.ts: absolute decision deadline and idle expiry
    |-- payments.ts / zcash.ts: separate testnet request lifecycle
    v
SQLite-backed Durable Object storage: game + socket connections
```

The server is the authority; the browser only sends intents and renders views.
There is no general-purpose database, KV, R2, wallet custody, RPC or chain access.
The manifest declares one Durable Object class, Room. The hosting platform
generates the deployment configuration; the checked-in wrangler.jsonc is local
development configuration, not production infrastructure.

## File map and contracts

| Module | Responsibility |
| --- | --- |
| `logic.js` / `logic.d.ts` | Six pure exports: meta, setup, validateAction, applyAction, isGameOver, viewFor |
| `room.ts` | Routing within a room, seat authorization, state writes and individualized broadcasts; all side effects isolated from rules |
| `worker.ts` | Room route, origin, validated room code, static assets and HTML fallback |
| `protocol.ts` | JSON envelope parser, 16 KiB frame and 4 KiB serialized action limits |
| `timers.ts` / `alarm.ts` | Clock and wake-up scheduling helper functions |
| `payments.ts` / `zcash.ts` | Pot state transitions, testnet checksums, integer awards, ZIP-321 |
| `public/client.js` | Views, events, SVG + image layering, reconnect and version handling |
| `public/audio.js` | Local WebAudio, gesture gating and persistent mute |
| `public/payment-ui.js` / `public/vendor/qr/` | Testnet-only screens, locally rendered request QR; no signing |
| `public/room-code.js` | Crypto-random generation and shared route validation |
| `scripts/build.mjs` | Bundle worker/client, stamp build version and manifest, copy assets and license notices |

## Persisted state and room lifecycle

Room state includes status (waiting/playing/over), seats, deterministic game
state, result, protocol generation (currently 3), lastActivity, absolute
turnEndsAt, opaque turnId, and optional payment pot. A separate conns map binds
socket connection identifiers to public seat IDs. Cloudflare hibernation
attachments keep the connection ID and frame-rate counters across eviction.
In-memory mutable game data is not authoritative.

The rules are pure JSON transitions: lobby → auction → voting → done.
The game starts with 2–6 local player names or registered online participants;
the runtime can create its lobby with one seated socket. Host-only settings:
2–4 lots/player, default budgets 14/20/26, optional integer 10–30, timer
0/10/15/20/30 s. Seeded deterministic lot selection is for replay, not a
cryptographic fairness guarantee. Open rounds rotate turn ownership; every
third lot uses sealed bidding, equal top bids use the predefined turn order,
and unaffordable lots are skipped. Money never intentionally goes negative;
inventory is additive. All online trees stay private until voting; unrevealed
sealed amounts stay private. Self-votes are refused, highest worst-tree votes
loses (less cash breaks equal counts), and exact ties remain ties.

One alarm slot schedules the earlier of the decision deadline and idle expiry.
Turn decisions carry turnId; a stale/missing identifier cannot advance a new
turn. Deadline and serverNow are broadcast; the client countdown is visual only.
Online sealed rounds share double duration; timeout runs zero seals or pass via
the same rule validation. Reconnect does not reset the clock. After 24 hours
without sockets and saves, a room is eligible for deletion; a live connection
prevents idle removal. Legacy occupied rooms (unmarked or incompatible generation)
are refused without rewriting game data. Deploys do not erase storage.

## Protocol / identity

Client frames:
- join: { type: "join", token } — random 64 lowercase hex characters.
- action: { type: "action", action } — validated against the authenticated seat,
  phase, host/turn authority and payment reference as applicable.
- reset: { type: "reset" } — host only after completion, and requires a reported
  payment settlement when applicable.

Server sends individualized state with status, seats, you, connected, view,
result and meta, or error. Public seat ID = "p" + SHA-256(token); tokens live
in browser localStorage under the room key, not in the URL or game state.
A joined socket cannot change identity. The host is the first seat; each room
has six seats and at most 24 sockets. Spectators cannot act. Eight-letter
generated codes use 23 characters and crypto rejection sampling; local codes
have a leading l, legacy formats remain temporarily accepted. Room codes are
invitations, not access credentials; anyone knowing a code can try to join.
Browser Origin is checked, but non-browser clients may omit it. 80 application
frames/10 s/socket are allowed; this is not global or per-IP rate limiting.

## Payment model

Free play does not need an address. Testnet pots are online-only and use their
own session ref, independent of player identity and the game budget.
Only a registered host configures the pot; guests save testnet receiving
addresses, manually claim, and the host manually verifies/rejects. Claims do not
themselves qualify; unresolved claims block start/cancel. Eligibility freezes
on start. The server ranks the best trees by fewest worst votes and most cash,
applies integer fee/split and derives payment requests, withholding other
players' destinations from guests. Refund/cancel and final settlement are also
manual; no transaction occurred merely by clicking a report button.
See [Zcash testnet](docs/ZCASH-TESTNET.md) and [security review](docs/SECURITY-REVIEW.md).
Never interpret a manually marked status as on-chain verification.

## Build / deployment

`bun run build` typechecks and bundles into dist/worker/index.js and dist/client/.
Version fingerprint includes unstamped HTML and every shipped client asset;
version.json enables bounded reload when an old open tab detects a new release.
Client modules are bundled; local WebP art and notices are shipped separately.
Production and staging have separate platform Workers/ROOMS namespaces and
same-origin client sockets. GitHub is source of truth, not an automatic deploy
service. The runtime isolation of staging and production has not been exercised
because staging access is gated. Local room isolation is tested.
See [release checklist](docs/RELEASE-CHECKLIST.md) and [demo](docs/DEMO.md).
