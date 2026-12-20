# Build-a-Tree

A live Christmas auction for 2–6 friends, each on their own phone. Bid, bluff and decorate your tree — then pay the prize out in Zcash.

Inspired by the TikTok “budget challenge” trend (“Build a Christmas tree, budget $20”), where family members draft decorations for their trees on a fixed budget. Those videos are fun to watch but impossible to play along with. Build-a-Tree turns the format into a real-time multiplayer game.

## How a game works

1. **Log in with a Zcash address.** Your address is your identity. A name is optional; without one, a short form of your address is shown (`utest1qrx…5e2j`).
2. **Create or join a room.** The host creates a room and gets a 4-letter code. Other players enter the code on their phones.
3. **Pay the buy-in (optional).** If the host turned on a pot, each player pays by a ZIP-321 QR code and taps “I’ve paid”. The host checks their wallet and taps “Confirm”.
4. **Play the auction.** Everyone starts with a plain tree and the same budget. Lots come up one per round.
5. **Reveal and vote.** At the end, all trees are revealed and everyone votes for the worst tree.
6. **Pay out the prize.** The host scans one QR code that pays every winner.

## Rules

- **Rounds.** 2, 3 or 4 rounds per player (host’s choice). Each round puts one lot up for auction. A different player bids first each round.
- **Timer.** The host sets the time per turn: 10, 15 (default), 20 or 30 seconds, or no timer. A bar above the lot counts down and turns red in the last 5 seconds. When time runs out you pass automatically; in a sealed-bid round you get twice as long, and a missing bid counts as $0. If a player drops offline, the host’s phone passes for them 3 seconds after their time runs out.
- **Bidding.** On your turn, raise by +$1, +$2 or +$5, or pass. If you pass, you’re out of that lot. The highest bid nobody beats wins, and the winner pays.
- **Start price.** Lots start at $1 in the first half of the game and $2 in the second half, so early buys are cheaper.
- **Sealed bids.** Every third round (3rd, 6th, 9th…) is a sealed bid: everyone secretly enters an amount at the same time ($0 to sit out, otherwise at least the start price). Bids are revealed together; the highest wins and pays its bid. On a tie, whoever went first in that round wins.
- **Replacing items.** You can bid on any lot. If you already have that kind of item (say, lights), the new one replaces it.
- **Hidden trees.** During the game you only see your own tree. Everyone’s remaining cash is visible.
- **Running out of money.** If everyone is out of money, the remaining rounds are skipped.
- **End game.** “End game” (tap twice) stops the auction and goes straight to voting. A lot still in progress goes to nobody.
- **Voting.** Everyone votes for the worst tree. You can’t vote for yourself. You can change your vote until everyone has voted.
- **Ties.** On equal votes, the tree with less cash left counts as worse. If cash is equal too, it’s a tie.

## Lots

| Category | Lots |
|---|---|
| Tree upgrades | Fluffy tree, Snowy tree (both can be combined) |
| Lights | A single bulb, Warm white, Multicolor (twinkling), Twinkling rainbow |
| Baubles | Pine cones from the yard, Candy canes, Red bows, Bright baubles, Gold and silver |
| Tinsel | Popcorn garland, Gold tinsel, Red beads, Silver icicles |
| Topper | A sock, Red bow, Gold star, Angel |
| Gifts | A cat under the tree, A toy train with gifts, A snowman, A pile of gifts, A bowl of tangerines |

### Mystery boxes

About one in three lots is a mystery box (never a sealed-bid round). Only the buyer sees what’s inside.

| Chance | Contents |
|---|---|
| 8% | an empty box 😅 |
| 4% | a poop under your tree 💩 — it replaces your gifts |
| 4% | poop instead of baubles 💩 |
| 7% | the cat knocked your tree over 😼 — you lose 2 random decorations |
| 6% | the lights burned out 💥 — only one bulb left |
| 6% | your tree went bald 🥲 — the fluffy upgrade is lost (winning “Fluffy tree” fixes it) |
| 5% | a holey sock instead of a topper 🧦 |
| 4% | pine cones instead of baubles 🌰 |
| 56% | a random good item from any category (replaces one of the same kind) |

## Music and sounds

- A soft “Jingle Bells” loop (public-domain melody, 1857) with bells and bass, synthesized in the browser.
- Sound effects for bids, passes, a new round, winning a lot, mystery boxes (a sad sound for bad surprises), votes and the final fanfare; a tick in the last 5 seconds of your turn.
- The 🔊/🔇 button in the top-right corner turns music and sounds on or off; the choice is remembered. Browsers only allow sound after the first tap.

## Economy

- **Budget.** The budget is matched to the number of rounds, about $6–7 per lot: 2 rounds per player → $14, 3 → $20, 4 → $26. The host can change it ($10–$30). That’s enough for 2–3 good buys, never the full set.
- **Leftover cash matters.** It breaks ties, so saving money is a real choice.
- **Rising prices.** Start prices go up in the second half.
- **Risk.** Mystery boxes and sealed bids are where you can overpay or get something not so great.

## Zcash

- **Network.** The host chooses Testnet (test coins, default, for demos) or Mainnet (real ZEC). Player addresses must match the room’s network:
  - testnet: `utest1…`, `ztestsapling1…`, `tm…`
  - mainnet: `u1…`, `zs1…`, `t1…` / `t3…`
- **Pot.** The host sets a buy-in in ZEC (0 = no pot). The pot is collected at the host’s address. The host counts as paid automatically.
  - Each player sees a QR code and a link in the **ZIP-321** format (`zcash:<address>?amount=…&memo=…`). The memo holds the room code and the player’s name (memos only for shielded addresses).
  - Players who haven’t paid can play but can’t win the prize.
- **Prize.** Places are ranked among paid players by fewest “worst tree” votes; on a tie, more leftover cash ranks higher.
  - A 5% organizer fee stays with the host.
  - The remaining 95%: with 3+ paid players, 70% to 1st place and 30% to 2nd; with 1–2, all to 1st place. If the top two are fully tied (votes and cash), they split equally.
  - The host scans one multi-recipient ZIP-321 QR code to pay everyone, then taps “Prize sent ✓”. The host never pays their own share.
- **Refunds.** Before the game starts, the host can tap “Cancel game and refund buy-ins” to get one QR code that refunds every paid player.
- **Non-custodial.** The game never holds keys or funds. Every payment is signed in the player’s own wallet (for example Zingo!, Zkool or ZODL). Payment confirmation is manual: the host checks their wallet.

**Legal note.** Buy-ins, a prize pool and an organizer fee in real money count as gambling in many countries. Use Testnet for demos; a Mainnet launch needs a legal review first.

## Technical notes

- The whole game is one file, `index.html`: HTML, CSS and JavaScript. The only library is `qrcode-generator@1.4.4` (from jsDelivr) for QR codes.
- The tree, snow, warm lights, bright baubles and the gold star are painted image layers (`tree.webp`, `snow.webp`, `lights.webp`, `balls.webp`, `star.webp`) stacked in one SVG. The fluffy and bald trees are the same layers stretched or narrowed and recoloured. The other decorations (tinsel, beads, candy canes, cones, other lights and toppers, gifts, the cat) are drawn as SVG in code to match the tree’s outline (`treeSvg`, `snowSvg`, `lightsSvg`, `ornSvg`, `tinselSvg`, `topSvg`, `giftsSvg`, `fullTree`).
- Game state lives in one object, `S`: names, cash, purchases, lots, the current lot and votes. Online it is saved as one JSON string, so each save replaces the whole state.
- Online sync runs inside Claude (claude.ai):
  - `db` database: document `rooms/<CODE>` with `status`, `budget`, `rpp`, `net`, `bank` (`addr`, `buy`, `net`), `paid`, `prize`, `addrs`, `S` and `v` (version number); collections `rooms/<CODE>/players` (`name`, `addr`, `claim`), `rooms/<CODE>/votes` and `rooms/<CODE>/sbids` (sealed bids: `li` round number, `a` amount);
  - instant `room` channel: named room `elka-<code>`, events `state`, `vote`, `joined`, `ping`, `sbid`, plus the latest state in presence;
  - fallback polling of the database every 1.5 seconds if the instant channel isn’t connected.
- Players need edit access to the game (added under Share) and must be signed in to Claude.
- To run online outside Claude, replace `db` and `room` with your own realtime backend (for example Firebase or Supabase) and add automatic payment checks (a viewing key or a service like CipherPay).

## What’s next

- Automatic payment checks with a viewing key or a payment service.
- Own hosting, so anyone can join with just a link and a wallet.
- Tournaments, sponsored lots and new themes from the same trend: cookies, hot chocolate, a Christmas village.
- Mainnet, after a legal review.
