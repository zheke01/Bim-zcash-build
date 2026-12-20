<p align="center">
  <img src="app/public/art/logo.webp" width="180" alt="Build-a-Tree logo">
</p>

<h1 align="center">Build-a-Tree 🎄</h1>

<p align="center"><strong>Bid in secret. Pay in private.</strong></p>

<p align="center">
  A real-time Christmas auction where 2–6 friends compete to decorate their trees.<br>
  Bid, bluff, open mystery boxes and decide whose tree is the worst.
</p>

<p align="center">
  <a href="https://elka-auction.higgsfield.app/"><strong>▶ Play the game</strong></a> ·
  <a href="#zcash-integration">Zcash integration</a> ·
  <a href="#running-the-project">Run locally</a> ·
  <a href="docs/GAME.md">Game rules</a>
</p>

<p align="center">
  <a href="https://github.com/zheke01/Bim-zcash-build/actions/workflows/ci.yml"><img src="https://github.com/zheke01/Bim-zcash-build/actions/workflows/ci.yml/badge.svg?branch=main" alt="Elka Auction CI"></a>
  <img src="https://img.shields.io/badge/Zcash-Testnet%20only-F4B728?logo=zcash&logoColor=black" alt="Zcash testnet only">
  <img src="https://img.shields.io/badge/Players-2%E2%80%936-238636" alt="2–6 players">
  <img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare Workers">
</p>

---

- **Hackathon:** buildz.cash
- **Category:** V. Games & Entertainment
- **Play online:** [elka-auction.higgsfield.app](https://elka-auction.higgsfield.app/)
- **Demo network:** Zcash testnet
- **Game languages:** Russian (Собери ёлку) and English — switch in the header or open [English](https://elka-auction.higgsfield.app/?lang=en).

<p align="center">
  <img src="app/public/art/tree.webp" width="142" alt="Christmas tree artwork">
  <img src="app/public/art/balls.webp" width="142" alt="Bauble artwork">
  <img src="app/public/art/star.webp" width="142" alt="Star topper artwork">
  <img src="app/public/art/gtrain.webp" width="142" alt="Toy train gift artwork">
</p>
<p align="center"><em>Original layered game artwork, rendered and stacked as players collect decorations.</em></p>

## Project Description

Inspired by the “Build a Christmas tree, budget $20” challenge, Build-a-Tree turns Christmas decorating into a competitive party game where **privacy is part of the strategy**.

Everyone starts with a plain tree and equal fictional in-game cash. Players compete for decorations, then reveal their trees and vote on the least impressive one. The game can be played for free or with an optional Zcash testnet prize pot.

| Feature | How it works |
| --- | --- |
| 🎄 Hidden trees | Other players' purchases and trees remain masked during the auction, until the final reveal. |
| 🔨 Live auctions | Raise by $1, $2 or $5, or pass. Opening prices rise in the second half. |
| ⏱️ Timed turns | Host-configurable 10–30 second timer (or off), enforced by the server; expired turns automatically pass. |
| 🤫 Sealed bids | Every third lot is sealed. Bid privately, then everyone sees the amounts together. |
| 🎁 Mystery boxes | Buy an unknown item, an empty box or a harmless mishap; purchased decorations never disappear. |
| ⭐ Collect decorations | Seven categories spanning 24 normal items. Distinct decorations can stack. |
| 🗳️ Voting | Reveal all trees, vote for the worst (no self-votes), and resolve ties using remaining game cash. |
| 🌐 Two languages | Switch between Russian and English without leaving the room; each player can choose independently. |
| 📸 Share your tree | After the reveal, download a 1200 × 1500 PNG or use your device's share sheet; unsupported devices download instead. Online players export only their own tree. |
| 🎵 Sound & art | Original layered WebP artwork and a gesture-gated WebAudio soundtrack with a mute control. |
| 👫 Multiplayer | 2–6 people on separate devices with an eight-character room code, or pass-and-play on one device. |

Choose 2–4 rounds per player and a budget of $10–$30; default budgets are $14, $20 and $26 respectively. See the [full game rules and catalogue](docs/GAME.md).

## Zcash Integration

**Free play is the default.** The optional prize mode uses Zcash **testnet only** and works in online rooms. Virtual auction dollars are separate from test ZEC.

The server derives amounts, eligibility and ZIP-321 payment requests; the browser renders QR codes locally. Players remain in control of their own wallets.

| Step | What happens |
| --- | --- |
| **1. Create a room** | A random seat credential identifies each player. The host optionally enables a testnet pot and sets a buy-in. |
| **2. Buy-in** | Players supply their testnet receiving address and receive a ZIP-321 request and QR for the host's address. |
| **3. Confirm deposits** | Players report payments; the host checks their own testnet wallet and manually confirms or rejects each claim. |
| **4. Play & vote** | The confirmed prize participants are frozen when play starts. Finish the auctions and vote on the trees. |
| **5. Prize payout** | The server calculates prizes from votes and cash tiebreaks and generates ZIP-321 requests. The host signs any transfers in their own wallet. |
| **6. Cancellation & refunds** | Before play, the host can cancel and receive full refund requests for confirmed guest deposits, without a fee. |

### Prize allocation

- **5% organizer fee**, rounded down to whole zatoshi.
- With three or more eligible participants, the remaining pool is split **70% / 30%** between first and second place.
- With fewer than three eligible participants, first place receives the prize pool.
- Exact ties share the applicable prize slots. More remaining cash wins a tie on best-tree votes.
- All payment arithmetic uses integer zatoshi; network fees are separate.

### Privacy and security

- No wallet custody, private keys, seed phrases, automatic wallet calls or transaction signing.
- Testnet address and network format validation; no mainnet payment mode. Shielded wallet payments can provide on-chain privacy; transparent transactions remain public.
- Zcash addresses are separate payment fields, not login credentials.
- Other guests' receiving addresses and private payout requests are not broadcast to ordinary players.
- Room-level seat authentication, host-only controls, same-origin browser sockets, input limits and rate limiting.
- QR generation is local, with no external QR service or CDN.

> **Important:** Payment confirmation is manual, not verified on-chain. The host holds the pot and is trusted to reconcile deposits, refunds and payouts. This is a hackathon testnet prototype, not a real-money or trustless settlement system.

See [Zcash testnet flow, payout rules and limitations](docs/ZCASH-TESTNET.md) for the complete specification.

## Running the Project

### Option A — hosted game

Open **[elka-auction.higgsfield.app](https://elka-auction.higgsfield.app/)**.

1. Create an online room, choose the settings and share the eight-character room code.
2. Friends join from their own devices.
3. Start the auction, bid or pass, collect decorations and reveal the trees.
4. Vote for the worst tree and see the results.

To play together on one device, choose the local/pass-and-play mode instead.

The hosted website is deployed separately from GitHub. The `main` branch is the reviewed source of truth, not a guarantee that its latest commit is already deployed.

### Option B — run locally

Requires Git and [Bun](https://bun.sh/) (version 1.5.0 is pinned in CI).

```bash
git clone https://github.com/zheke01/Bim-zcash-build.git
cd Bim-zcash-build/app
bun install --frozen-lockfile
bun run build
bun run dev --local --ip 127.0.0.1 --port 8787
```

Open [http://localhost:8787](http://localhost:8787). The local Worker supports the real game runtime, including WebSocket rooms.

For a multi-client local test, use separate browser profiles or contexts to obtain independent player credentials.

## Architecture

```mermaid
flowchart LR
    A["Phone / browser"] <-->|WebSocket| W["Cloudflare Worker"]
    B["Other players"] <-->|WebSocket| W
    W --> R["Durable Object per room"]
    R --> L["Deterministic game logic"]
    R --> P["Testnet payment ledger"]
    R --> S["Room storage + alarms"]
    P --> Q["ZIP-321 requests"]
```

The authoritative server validates moves, enforces turn deadlines, persists room state and sends an individualized view to each player. Static browser assets render the game, local QR codes, artwork and audio. Testnet payments are performed manually outside the application.

- **Frontend:** HTML, CSS, JavaScript, WebP illustration, SVG fallback elements, WebAudio.
- **Backend:** TypeScript, Cloudflare Workers, Durable Objects, WebSockets.
- **Tooling:** Bun, Wrangler, Vitest/Workerd, Playwright and GitHub Actions.
- **Zcash:** ZIP-321 URIs, testnet-only validation and integer zatoshi accounting.

## Testing

```bash
cd app
bun install --frozen-lockfile
bun run build
bun run test
bun audit
cd ..
bash e2e/run-local.sh
```

Browser smoke tests (from the repository root, with no other Worker running):

```bash
cd e2e/browser
npm ci --ignore-scripts
npm exec --offline -- playwright install --with-deps chromium
cd ../..
bash e2e/run-local.sh node ../e2e/browser/smoke.cjs
```

Automated coverage includes game and auction rules, room isolation, seat identity, timer expiry, sealed-bid privacy, reconnects, mobile layout, asset fingerprints and the simulated Zcash deposit/prize/refund lifecycle.

CI uses temporary local Worker storage, never deploys a website and never sends a transaction. The scripted multiplayer harness refuses production targets.

## Repository Layout

```text
app/
  public/             Browser UI, artwork, audio, QR renderer
  src/logic.js        Deterministic rules, auction, voting and views
  src/room.ts         Authoritative per-room Durable Object
  src/worker.ts       HTTP assets and WebSocket routing
  src/protocol.ts     Input and message validation
  src/timers.ts       Server turn deadlines
  src/alarm.ts        Timer and idle-expiry scheduler
  src/payments.ts     Payment session and prize/refund ledger
  src/zcash.ts        Testnet addresses and ZIP-321 requests
  tests/              Workerd unit and integration tests
e2e/                  Multiplayer and Playwright regression tests
docs/                 Game rules, Zcash and release guides
ARCHITECTURE.md        Detailed technical architecture
```

## Project Limitations

- No on-chain payment verification, automated transfers, wallet custody or mainnet support.
- The host is a trusted organizer; valid address format is not proof of wallet ownership.
- Maximum six seated players per room. Local mode is free-only.
- Inactive rooms expire after 24 hours without sockets; this is not a permanent payment ledger.
- The game uses per-room protections, not a platform-wide spending cap or global room creation quota.
- Platform deployment and manual testnet-wallet interoperability require independent verification.

## Team & Credits

- **Gaziza** — original idea, game design, hand-drawn art direction, testing and pitch.
- Original Build-a-Tree prototype developed with Claude as an AI pair programmer.
- This multiplayer version ports the project's art and gameplay to an authoritative Worker runtime, with expanded tests and testnet-only payment features.

## Contribution and Deployment

Use topic branches and reviewed pull requests. `main` is the source of truth, and `staging` is a separately mirrored candidate. Deployment requires separate owner approval and exact-revision verification. Do not commit credentials, wallet secrets, local-storage exports or build output.

## Documentation

- [Game rules and catalogue](docs/GAME.md)
- [Zcash testnet integration](docs/ZCASH-TESTNET.md)
- [Architecture](ARCHITECTURE.md)
- [Release checklist](docs/RELEASE-CHECKLIST.md)
- [End-to-end testing](e2e/README.md)
- [Demo and submission guide](docs/DEMO.md)
- [Security review and residual risks](docs/SECURITY-REVIEW.md)

---

<p align="center"><strong>Happy bidding, and may the best tree win! 🎄</strong></p>
