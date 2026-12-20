# Build-a-Tree 🎄

**Bid in secret. Pay in private.**

A live Christmas auction for 2–6 friends, each on their own phone. Everyone starts with the same plain tree and the same $20 budget. Decorations come up as lots: bid, bluff or pass. At the end the trees are revealed, the table votes for the worst one, and the ZEC pot is paid out by scanning one QR code.

- **Category:** V. Games & Entertainment
- **Play it:** https://claude.ai/artifact/R9y6dS2XEwFQaz4G9Qu4kC (see [Running the Project](#running-the-project))
- **Demo video:** _link to the Telegram post_
- **Network for the demo:** Zcash testnet

<p>
<img src="docs/img/tree.png" width="200" alt="A decorated tree">
<img src="docs/img/lobby.jpg" width="180" alt="Lobby with players and the pot">
<img src="docs/img/bidding.jpg" width="180" alt="Bidding with the turn timer">
<img src="docs/img/prize.jpg" width="180" alt="Prize payout QR">
</p>

---

## Team

- **Gaziza** — idea, game design, art direction (hand-drawn layers), testing, pitch.
- Code was written together with Claude (Anthropic) as an AI pair programmer.

## Project Description

Inspired by the TikTok challenge “Build a Christmas tree, budget $20”, Build-a-Tree turns it into a party game where **privacy is part of the game**:

- **Hidden trees.** During the game you only see your own tree. Nobody knows who bought what until the reveal.
- **Live auction.** Lots go round the table: raise by $1 / $2 / $5 or pass. A turn timer (10–30 s, set by the host) keeps it fast; when time runs out you pass.
- **Sealed-bid rounds.** Every third lot everyone bids secretly at once; bids are revealed together.
- **Mystery boxes.** About a third of the other lots are boxes you buy blind. Most hold a good item; some hold an empty box, a cat that knocks decorations off, burnt-out lights, a bald tree, or a poop.
- **New item replaces old.** Winning a second topper replaces the first, so late bids still matter.
- **Voting.** All trees are revealed and everyone votes for the worst tree (no self-votes).
- **Zcash pot.** Optional buy-in in ZEC. Fewest “worst tree” votes wins; ties go to whoever saved more cash. The prize is paid with a single ZIP-321 QR code.

Rules in full: [docs/GAME.md](docs/GAME.md). What changed and when: [docs/CHANGELOG.md](docs/CHANGELOG.md).

## Zcash Integration

All Zcash logic is in `game/index.html` (search for `NETRX`, `zip321`, `prizeInfo`).

| Step | What happens |
|---|---|
| **Login by address** | Players log in with a Zcash address instead of an account or email. The address is checked against the room’s network: testnet `utest1…`, `ztestsapling1…`, `tm…`; mainnet `u1…`, `zs1…`, `t1…`/`t3…`. |
| **Buy-in** | The host sets a buy-in. Each player gets a **ZIP-321** payment URI and QR code (`zcash:<host address>?amount=…&memo=…`) that opens in Zingo!, Zkool, ZODL or any ZIP-321 wallet. The memo (room code + player name) is base64url-encoded and only added for shielded addresses, as ZIP-321 requires. |
| **Pot tracking** | The host sees the memo in their wallet and taps “Confirm” for each player. The lobby shows the pot and who has paid. |
| **Refunds** | If the game is cancelled, the host gets one **multi-recipient ZIP-321** URI (`address`, `address.1`, `amount.1`, …) refunding every paid player in a single transaction. |
| **Payout** | After voting the game ranks paid players and builds one multi-recipient ZIP-321 URI: 5% organizer fee stays with the host; the remaining 95% goes 70/30 to 1st and 2nd place with 3+ paid players, or 100% to 1st otherwise; an exact tie splits equally. |

**Privacy and security**

- The game never sees, stores or asks for keys or seed phrases. Every payment is built as a request and **signed in the player’s own wallet**.
- Shielded addresses (unified `u1…` / `utest1…`) are recommended: amounts and memos stay encrypted on chain. Transparent addresses work but are public.
- No sign-up, no email, no phone number: a Zcash address is the only identity.
- Bids, trees and sealed bids are hidden from other players in the UI until the reveal.

## Installation

Nothing to build. The game is one HTML file plus image layers.

```bash
git clone <this repo>
cd build-a-tree
```

To run the automated tests you also need Python 3.10+, Node.js and Playwright:

```bash
pip install playwright
python -m playwright install chromium
cd tests && npm install   # installs qrcode-generator used by the tests
```

## Running the Project

**Option A — the hosted version (real multiplayer, each player on their own phone).**
Open https://claude.ai/artifact/R9y6dS2XEwFQaz4G9Qu4kC. It runs as a Claude artifact, which provides the shared database and the realtime room. Each player needs to be signed in to Claude and to have access to the artifact (the owner shares it). Judges: message us and we will add you.

**Option B — local mode (no account needed, all players in one browser).**

```bash
cd game
python3 -m http.server 8000
```

Open `http://localhost:8000/local.html` in two or more tabs of the same browser, one tab per player.
`local.html` is the same game with `local-runtime.js`, a small stand-in for the Claude runtime that syncs tabs through `localStorage` and `BroadcastChannel`.

**How to play a round on testnet**

1. In the first tab, choose *Zcash testnet*, paste a testnet address (`utest1…`), set a buy-in (e.g. 0.01) and create a room.
2. In the other tabs, join with the room code and your own testnet addresses.
3. Players scan the buy-in QR with a testnet wallet; the host confirms each payment and starts the game.
4. Bid, pass, open mystery boxes, then vote. The host scans the final QR to pay the prize.

Set the buy-in to 0 to play without any payments.

## Testing

Automated end-to-end tests drive several browser tabs with Playwright:

```bash
python3 tests/test_online_game.py   # 3 players: login, buy-ins, refund QR, full auction, voting, prize QR
python3 tests/test_turn_timer.py    # turn timer: auto-pass, and the host takes over for a player who went offline
```

Each test prints what it checked and ends with `errs []` when there were no page errors. `test_online_game.py` checks the prize math: with a 0.03 ZEC pot, the fee is 0.0015 ZEC and the prizes are 0.01995 and 0.00855 ZEC.

Manual testnet check: run Option A or B with two testnet wallets, pay a 0.01 ZEC buy-in, finish a game and pay the prize from the host wallet.

## Project Limitations

- **Payments are not verified on chain.** The host confirms buy-ins manually by looking at their wallet; the game has no light-wallet or viewing-key integration yet.
- **The host holds the pot.** It is a trusted-organizer model, fine among friends, not for strangers.
- **Hosted multiplayer needs Claude.** Option A runs on the Claude artifact runtime, so every player needs a Claude account and access. Local mode works anywhere but keeps all players in one browser.
- **Addresses are visible to the room.** Players’ addresses are stored in the room so the host can pay refunds and prizes.
- **Mainnet is supported in code but untested with real funds.** A game with a money prize may count as gambling in some places; check local rules before using mainnet.
- Up to 6 players per room. Music is a synthesized loop of “Jingle Bells” (public domain).

## Repository layout

```
game/index.html        the game (hosted version)
game/local.html        the same game in local mode
game/local-runtime.js  local stand-in for the Claude runtime (db, user, room)
game/*.webp            hand-drawn layers: tree, snow, lights, baubles, tinsel, toppers, gifts, mystery box, logo
tests/                 Playwright end-to-end tests
docs/GAME.md           full rules and odds
docs/CHANGELOG.md      change history
```

## License

MIT — see [LICENSE](LICENSE).
