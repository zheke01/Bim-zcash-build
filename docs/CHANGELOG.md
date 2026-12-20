# Build-a-Tree — context and changelog

## Context

**What it is.** A live Christmas auction game for 2–6 players, each on their own phone. Everyone starts with a plain tree and the same budget, bids on tree upgrades and decorations, and at the end everyone votes for the worst tree. Zcash is used for login (wallet address), an optional buy-in pot and the prize payout, all through ZIP-321 payment links and QR codes.

**Where the idea came from.** A TikTok video from the “budget challenge” trend: “Build a Christmas tree, Budget: $20” (#draft #20dollarchallenge), where two people draft decorations for their trees.

**What it was built for.** A Zcash hackathon (December 2026).

**Where it lives.**

| Item | Link / file |
|---|---|
| Live game | https://claude.ai/artifact/R9y6dS2XEwFQaz4G9Qu4kC |
| Pitch deck (9 slides) | https://claude.ai/artifact/TsK7br5JKtvjpZ4DqYKFgE |
| Game code | `index.html` + `tree.webp`, `snow.webp`, `lights.webp`, `balls.webp`, `star.webp` |
| Rules and technical notes | `GAME.md` |
| Demo video | `Build-a-Tree demo.mp4` (58 s, 1080p, no sound, testnet) |
| Promo video | `Build-a-Tree promo.mp4` (41 s, 1080p, with music) |

**Status.** Playable online inside Claude. Tested with 2–3 players on a test database. Not yet tested with real testnet wallets and real TAZ.

**Known limits.**
- Online rooms only work on claude.ai: players need edit access (added under Share) and must be signed in.
- The host confirms buy-ins by hand; the page can’t call outside Zcash services.
- Real ZEC (mainnet) pots count as gambling in many countries; use Testnet for demos.

## Latest update — new art (20 December 2026)

- **Hand-drawn layers for almost every item:** snowy caps, multicolor lights, gold and silver baubles, candy canes, red bows (a new bauble lot), gold tinsel, red beads, silver icicles, angel, red bow and sock toppers, a pile of gifts, a cat, a bowl of tangerines.
- **New gift lots:** a toy train with gifts ($3) and a snowman ($4). “Three gifts” was removed.
- **New logo** on the title screen.
- **Mystery box art:** a closed purple box, and an open empty box when you get nothing.
- **New bad surprise:** “a poop on every branch instead of baubles 💩” (4%).
- Trees are clipped to their rounded card, so wide gifts don’t stick out.

## Previous update — timer, music, poop, promo (20 December 2026)

- **Turn timer.** The host picks 10 / 15 / 20 / 30 seconds or no timer. A countdown bar shows above the lot; when time runs out the player passes automatically (sealed bids: double time, a missing bid counts as $0). The host’s phone passes for a player who dropped offline.
- **Music and sounds.** A synthesized “Jingle Bells” loop plus sound effects for game events, with a 🔊/🔇 toggle that is remembered.
- **New mystery box surprise.** “A poop under your tree 💩” (4%): it replaces your gifts. The empty box went from 12% to 8%.
- **Promo video.** `Build-a-Tree promo.mp4` (41 s, with music): fast-cut captions about privacy and Zcash over real game screens.

## Previous update — new design (20 December 2026)

**Design**
- The tree, snow, warm lights, baubles and gold star now come from the new painted artwork (soft, textured, wavy tiers).
- The artwork layers were scaled and aligned so baubles, lights and the star sit on the tree’s tiers.
- Lights were made brighter, and stray dots outside the tree were removed.
- A snow layer is made from the tree itself: white on the light edges of each tier.
- The fluffy tree is the same artwork stretched wider; the bald tree is narrower and paler.
- Tinsel, beads, candy canes, cones, other lights, the angel, bow, sock, gifts and the cat are still drawn in code, now fitted to the new outline.
- The lot “Red baubles” is renamed “Bright baubles”, since the new baubles are teal, magenta and orange.

**Bug fix**
- Online, each save used to merge the new game state into the old one. Data from an earlier lot could leak into the next one: an ordinary lot could show “In the box: …” from a previous mystery box, and decorations the cat knocked off could come back.
- The game state is now saved as one JSON string, so every save replaces it completely. Retested with three players.

**Pitch and video**
- The cover, “Idea”, “Demo” and “Thank you” slides use the new trees.
- The demo video was re-recorded with the new design.

## Full history

### 1. First version: draft game
- Two players on one phone, $10 / $20 / $30 budget.
- 6 rounds (tree, lights, baubles, tinsel, topper, gifts); players take turns picking from shared options, and what one takes, the other can’t.
- Trees drawn in SVG; vote for the best tree at the end.

### 2. Auction
- Turned into an auction: bid +$1 / +$2 / +$5 or pass; the highest unbeaten bid wins and pays.
- 2–6 players.
- Everyone starts with a plain tree; lots are upgrades (fluffy tree, snowy tree) and decorations.
- Mystery boxes added.

### 3. Rounds and voting
- Rounds tied to players: 2, 3 or 4 rounds per player, so not everyone gets everything.
- Vote for the **worst** tree instead of the best.
- The rule “one item per category” was removed: you can bid on anything, and a new item replaces the old one of that kind.

### 4. Online play
- Online rooms: one player creates a room with a 4-letter code, the others join from their own phones.
- Bids only possible on your own turn; everyone votes on their own phone.
- Each player sees only their own tree until the end; mystery box contents are visible only to the buyer.
- “End game” button (tap twice) that jumps to voting.
- Faster sync: an instant channel between phones, the latest state kept in presence, polling every 1.5 s as a fallback, a connection badge, and automatic move to the next round after 2.5 s.

### 5. More game mechanics
- Sealed-bid rounds: every third round, everyone bids secretly at once; bids are revealed together.
- More mystery boxes (about one in three lots), with bad surprises: an empty box, the cat knocks the tree over, the lights burn out, the tree goes bald, a holey sock, pine cones instead of baubles.
- The one-phone mode was removed; the game is online only.

### 6. Zcash
- Login with a Zcash address (testnet `utest1…` or mainnet `u1…`), checked against the room’s network.
- Optional buy-in pot collected at the host’s address via ZIP-321 QR codes with a memo (room code and name); the host confirms each payment.
- Prize payout via one multi-recipient ZIP-321 QR code.

### 7. Economy
- Budget matched to the number of rounds (about $6–7 per lot: 2 → $14, 3 → $20, 4 → $26).
- Start price rises to $2 in the second half of the game.
- Leftover cash breaks ties.
- You can’t vote for yourself.
- Prize split 70/30 for the two best trees (3+ paid players), 5% organizer fee kept by the host, and a one-QR refund if the game is cancelled.
- A score system based on item points was considered and left out on purpose.

### 8. Look
- Trees redrawn in a soft painted style (wavy tiers, glossy baubles, glowing lights, peach background), then replaced with the painted artwork in the latest update.

### 9. English and hackathon materials
- The whole game translated to English and renamed **Build-a-Tree**.
- Pitch deck in English (9 slides with speaker notes).
- Demo video of a scripted two-player testnet game.
- `GAME.md` and `README.txt` in English.

## Next steps

- Test a real round with testnet wallets (for example Zingo! or Zkool) and TAZ from a faucet.
- Automatic payment checks (a viewing key or a service like CipherPay).
- Own hosting, so anyone can join with just a link and a wallet.
- Tournaments, sponsored lots, new themes (cookies, hot chocolate, a Christmas village).
- Legal review before any mainnet launch.
