# «Собери ёлку» — how the project is put together

A snapshot of the imported code, updated to describe the first security-hardening pass. It answers
three questions: what each file does, how the pieces talk to each other, and
where to touch the code to change a rule.

The game: a Christmas-tree auction party game for 2–6 players. Everyone starts
with the same budget and a plain tree. Lots (lights, ornaments, tinsel, toppers,
gifts, mystery boxes) are auctioned in random order. Every third round is a
sealed-bid round. At the end all trees are revealed and everyone votes for the
tree that is "самая не очень" (the worst one). Highest votes loses.

---

## 1. One Worker, one room per code, one static client

Everything runs as a single Cloudflare Worker with a Durable Object behind it.

```
browser A ─┐
browser B ─┼─ WebSocket /ws/<room-code> ─→ worker.ts ─→ Durable Object "Room" (one per code)
browser C ─┘                                                  │
                                                              ├─ ctx.storage: { game, conns }
                                                              └─ calls src/logic.js for every rule
```

- The `Room` Durable Object is the only authority. It owns the sockets, the
  seats, the persisted game state, and it decides what each player is allowed
  to see.
- `src/logic.js` is pure rules with no I/O. It never touches sockets or storage.
- `public/client.js` renders whatever view the server sent. It never decides
  anything: it sends intents (`{type:"action", action}`) and draws the result.
- One room = one code = one Durable Object instance, so two rooms can never see
  each other's state.

There is no database, no KV, no R2. `app/app.manifest.json` declares only
`durableObject: "Room"`.

---

## 2. File map

| File | What it is | Who edits it |
| --- | --- | --- |
| `app/src/logic.js` | **The game.** Six pure functions: `meta`, `setup`, `validateAction`, `applyAction`, `isGameOver`, `viewFor`. All rules, odds, effects and state shape. | This is where gameplay changes go |
| `app/src/logic.d.ts` | Type declarations for `logic.js` (it stays plain JS on purpose, so it can be swapped without a build step). | Rarely |
| `app/public/index.html` | Page shell, all CSS, `og:` metadata, landing / lobby / game sections. | For layout and copy |
| `app/public/client.js` | Network harness, screens, and the SVG trees. | For UI and rendering |
| `app/src/room.ts` | Durable Object: sockets, seating, persistence, fan-out, hibernation. The trusted half. | Rarely |
| `app/src/worker.ts` | Routes `/ws/<room>` to the room; serves static files; HTML fallback. | Almost never |
| `app/src/protocol.ts` | Validates every client frame (size limits, shape) before the room reads it. | When the wire format changes |
| `app/src/env.ts`, `env.d.ts` | Bindings type (`env.ROOMS`). | When a binding is added |
| `app/src/app-meta.json` | Marketplace card metadata: `og_title`, `og_description`, `favicon_url`, `og_image_url`, `marketplace_cover_url`. | When branding changes |
| `app/scripts/build.mjs` | Bundles the worker into `dist/worker/index.js` and copies `public/` into `dist/client/`. | Almost never |
| `app/scripts/check-logic.mjs` | Build-time guard on the `logic.js` contract (see §8). | Almost never |
| `app/tests/logic.test.ts` | Rules tests, pure functions, no sockets (24 tests). | With every rules change |
| `app/tests/room.test.ts` | Protocol tests over real WebSockets in workerd (7 tests). | With protocol changes |
| `app/tests/meta.test.ts`, `state.test.ts` | Template-level guards (meta normalisation, no shared room state). | Leave alone |

Platform scaffolding is not included in this source export. The app is the unit that is built and deployed; do not copy platform infrastructure into this repository.

---

## 3. The six functions in `logic.js`

```js
meta                        → { game: "Собери ёлку", minPlayers: 1, maxPlayers: 6 }
setup(players)              → the initial state (a lobby)
validateAction(state, playerId, action) → {ok:true} | {ok:false, error}
applyAction(state, playerId, action)    → NEW state (never mutates the input)
isGameOver(state)           → {over:false} | {over:true, winner, tie, winners, counts}
viewFor(state, playerId)    → what this player is allowed to see
```

`minPlayers: 1` is deliberate. The room starts the game as soon as one socket
joins; the *game* then sits in its own `lobby` phase until the host presses
start (online) or until the phone owner picks names (local). That is how a
single device can host 2–6 players without six sockets.

### State shape (JSON, persisted in room storage)

```js
{
  phase,        // "lobby" | "auction" | "voting" | "done"
  host,         // playerId of the first seat; only the host can start/settings/end
  mode,         // null | "local" | "online"
  budget,       // 10 | 20 | 30
  rpp,          // rounds per player: 2 | 3 | 4
  entries,      // online registrations before the game: [{id, name}]
  names, ids,   // participants; local mode uses synthetic ids "L0".."L5"
  money,        // per player, remaining budget
  picks,        // per player: { fluff, snow, lights, orn, tinsel, top, gifts, lame } — each an ARRAY of ids
  lots,         // the shuffled lot list for this game: [{k, id}]
  li,           // index of the current lot
  first,        // whose turn starts the next round (rotates every round)
  lot,          // the current lot object (below), or null
  votes,        // voterId -> target player index
  voteOrder,    // voter ids in the order they voted
  fresh,        // {p, k} — the category just added, used for the drop animation
  seed          // current RNG seed
}
```

The current lot:

```js
lot = {
  k, id,            // which lot: category + item id, or {k:"mystery", id:"box1"}
  secret,           // true on every third round (sealed bids)
  bid, lead,        // ordinary rounds: current bid and who holds it
  out,              // indices that passed this lot
  turn,             // whose turn it is (ordinary rounds only)
  res,              // null = in progress; -1 = nobody got it; else winner index
  reveal,           // mystery box contents, only sent to the buyer (or shown locally)
  sealed, order,    // secret rounds: index -> amount, and who already sealed
  list, tie         // secret rounds after reveal: sorted amounts, tie flag
}
```

### Picks are arrays, on purpose

`picks[player].tinsel` is `["gtin", "rain"]`, not `"rain"`. Nothing replaces
anything: a second tinsel is added, a second gift pile is added. `fluff` and
`snow` are arrays too, but each only ever holds one id, because those two
"upgrades" are mutually exclusive by content.

`viewFor` masks `picks` for other players during the auction (`null`), so the
hiding is done on the server, not in CSS.

---

## 4. Actions: what the client may ask for

Every action goes through `validateAction` first. The client is untrusted and
can send anything at any time; the checks below are the only defence.

| Action | Allowed when | Rejected when |
| --- | --- | --- |
| `{type:"register", name}` | lobby, online mode | game already started, name empty, 6 players already |
| `{type:"settings", budget, rpp}` | lobby, from the host | not the host, bad values |
| `{type:"start", mode, budget, rpp, seed, names?}` | lobby, from the host | not the host, <2 players online, 1 or 7 names locally |
| `{type:"bid", inc}` | ordinary round, your turn, not passed | sealed round, resolved lot, not your turn, inc not 1/2/5, not enough money |
| `{type:"pass"}` | ordinary round, your turn | same as above |
| `{type:"seal", amount, voter?}` | sealed round, you have not sealed | ordinary round, already sealed, amount not an integer 0..money (`voter` only in local mode) |
| `{type:"next"}` | current lot is resolved | lot still in progress, spectator |
| `{type:"end"}` | auction phase, host only | voting already started, not the host |
| `{type:"vote", target, voter?}` | voting phase | not voting, target out of range, voting out of order (local), spectator |

`{type:"reset"}` never reaches `logic.js`: `room.ts` handles it and calls
`setup(seats)` again, which returns everyone to the lobby. Only the host can reset, and only after the game ends.

Turn ownership differs by mode:

- online: the seat whose id equals `ids[lot.turn]` may bid or pass;
- local: the phone owner (`host`) acts for whoever's turn it is, which is the
  whole point of pass-the-phone.

---

## 5. How one round actually flows

Ordinary round:

1. `startLot` picks the next lot, rotates who starts, marks broke players out.
2. The current player sends `bid` or `pass`; `applyAction` updates the lot and
   calls `advance`.
3. `advance` drops anyone who can no longer afford a raise, passes the turn, or —
   when nobody is left — charges the leader, awards the item, and sets `res`.
4. The client shows the result and, 2.5 s later, sends `next` (or the player
   clicks "Следующий раунд"). Only the host, the local device, or the winner
   schedules that timer, so the room is not spammed with duplicate `next`.

Sealed round (every third lot, `(li + 1) % 3 === 0`):

1. Players with $0 are auto-sealed with 0.
2. Everyone sends `{type:"seal", amount}`. The server stores the amount and only
   exposes a count, so the client shows "поставили 2 из 4" and anonymous ticks.
3. On the last seal, `resolveSecret` sorts the amounts, awards the lot to the
   single highest bid, subtracts the money, and reveals every amount at once.
   Equal top bids mean nobody gets the lot (`res: -1`, `tie: true`).

After the last lot, `phase` becomes `voting`. All trees are revealed, everyone
votes, and the last vote flips `phase` to `done`; `isGameOver` then returns the
loser. `room.ts` marks the room `over` at that moment.

---

## 6. Lots, boxes and what they do

22 auctionable items across 7 categories (`CATS` in `logic.js`): tree upgrades
(fluffy, snowy), lights (4), ornaments (4), tinsel (4), toppers (4), gifts (4).

The lot list for a game is built once in `buildLots`:

- total lots = `min(players × roundsPerPlayer, 22)` — six players at four rounds
  would want 24, so the pool caps it;
- roughly every third lot is replaced by a mystery box (`Math.round(total / 3)`);
- the whole list is shuffled with the seeded RNG, so the same seed and the same
  setup always give the same game.

Opening a mystery box (`grantLot`), in order:

| Roll | Result |
| --- | --- |
| `< 0.20` | empty box ("пустая коробка") |
| `< 0.45` | one "не очень" gift |
| otherwise | a random item the player does not own yet |

"Не очень" gifts (`LAME`): дырявый носок, Гринч под ёлкой, прокисшие
мандарины. When all three are already owned, the box hands out "Кот уронил
ёлку" instead, which **removes one random item the player already bought** and
says which one in `lot.reveal`. This is the only mechanic that takes something
away.

Good items from a box never duplicate what the player owns, and never hand out
`fluff`/`snow` twice.

---

## 7. The client

`public/client.js` is plain ES modules, no build step, no framework.

**Identity and launch.** One `?room=<code>` URL parameter is the whole room
system. `?local=1` marks a pass-the-phone game, `?host=1` marks the creator of
an online room. Each browser creates a random 256-bit credential for that room
and stores it in `localStorage` under `elka:credential:v2:<room>`. The
`join` message carries the credential; the server derives the public player ID
using SHA-256 and sends it back in `you`. Only the credential can reclaim a
seat; it is never included in a broadcast or persisted in the room. The chosen
name remains in `elka:name`.

**Screens.** The landing page builds the game (`startLocal`) and navigates to a
fresh room code; online it creates or joins by code. Inside a room the same file
renders three states: `renderLobby`, `renderGame` (which dispatches to
`renderBid` or `renderSecret`) and the final block.

**Network.** `connect()` opens `wss://<host>/ws/<room>`, sends `join`, answers
keepalives, and reconnects with capped exponential backoff. `onState` is the
single entry point for server views; it also sends the actions that only the
client can know about (registering a name, starting a local game).

**Drawing.** Every visual is generated SVG in this file: `treeSvg` (four tree
profiles), `snowSvg`, `lightsSvg`, `ornSvg`, `tinselSvg`, `topSvg`, `giftsSvg`,
plus `sockSvg` / `grinchSvg` / `sourSvg` for the bad gifts. `fullTree` composes
them from the picks arrays: each owned tinsel is drawn at its own offset, each
ornament set layered, each gift set shifted, the best topper on the crown and
spare toppers lying under the tree. `icon` renders the same art as a lot card.

**Timers.** The client owns the only timers: 2.5 s to the next round after an
ordinary lot, 4.2 s after a sealed one (time to read the revealed amounts).

---

## 8. Determinism and the build gate

`logic.js` must stay pure: no imports, no `Date.now()`, no `Math.random()`, no
timers. `scripts/check-logic.mjs` enforces this at build time, together with the
six-export contract and `meta` sanity.

Randomness comes from a seeded mulberry32 generator. The seed is chosen by the
host when the game starts (`start` action), stored in `state.seed`, and advanced
inside `applyAction`, so a replay of the same actions yields the same state on
every client.

```bash
bun install --frozen-lockfile
bun run dev        # local worker
bun run test       # 51 tests: rules, protocol, security regressions, template guards
bun run build      # check:logic → tsc --noEmit → bundle
```

`bun run build` is the gate that runs before any deploy, so a broken rule, a
type error or a nondeterministic call never reaches the live site.

---

## 9. Where to change what

| I want to… | Touch |
| --- | --- |
| add a decoration or a lot | `CATS` in `logic.js`, plus a matching draw function and an `icon()` case in `client.js` |
| change box odds or what's inside | `BOX_EMPTY`, `BOX_LAME`, `LAME`, and `grantLot` |
| change how often rounds are sealed | `SECRET_EVERY` in `logic.js`, and the `lot.secret` branches in `client.js` |
| change prices, budgets, rounds | `BUDGETS`, `ROUNDS`, `meta`, and the `<select>` options in `index.html` |
| add a new action | `validateAction` + `applyAction` in `logic.js`, a click handler and a render branch in `client.js`, a test in `logic.test.ts` |
| change the look | CSS at the top of `index.html`; the SVG builders in `client.js` |
| change the marketplace card | `app/src/app-meta.json` (and the `og:` tags in `index.html`) |

Rules of the road: never put logic in `client.js` that the server also decides —
`validateAction` is the only real gate. Never make `logic.js` import anything or
read the clock. Never send the full state to a client; add fields to `viewFor`
and mask what must stay hidden.

---

## 10. Known limits (as built today)

- **A disconnected player stalls the game.** Seats are never removed; a player
  who closes the tab for good still owes their turn, and the auction waits.
  Reloading restores the seat, so a temporary drop recovers.
- **Local mode needs the network.** The pass-the-phone mode talks to the same
  server room rather than running in the browser, so it works offline only until
  the first message.
- **Six players, four rounds max.** With six players at four rounds the pool caps
  the game at 22 lots.
- **A tie in a sealed round gives the lot to nobody** (`res: -1`, `tie: true`).
  The rule was chosen for drama, not symmetry — it is one line in
  `resolveSecret` to change.
- **Sealed bids are hidden by omission, not by encryption.** The amounts sit in
  room storage; `viewFor` simply does not include them until `res` is set. That
  is enough for a party game, not for money.
- **The voice of the interface is Russian** and hardcoded in the markup and in
  `client.js` strings. There is no i18n layer.

## 11. Security boundaries and release checklist

- Public IDs are not authentication credentials; reconnect requires the same
  room credential. A socket cannot switch identity.
- Only the host may end an auction or reset a completed game.
- Browser upgrades with a mismatched Origin are rejected; clients that omit
  Origin (such as scripted tests) still need their credential.
- At most 24 sockets are accepted per room; an individual socket is closed if
  it exceeds 80 application frames in 10 seconds. These are local safeguards,
  not global abuse protection. Room creation is still public; an account-level
  request budget, rate limit and usage alerts should be configured on the
  hosting platform before production release.
- Local pass-the-phone private views are accessible only to its host.
- This protocol is incompatible with rooms created under earlier versions.
  Plan a production cutover after active games finish, with fresh room IDs
  and refreshed clients; do not silently delete existing persisted rooms.
- The test and build tooling are pinned via the lockfile. Use
  `bun install --frozen-lockfile`, then build, test and audit locally or in CI.
- Browser E2E, platform routing, real namespace isolation, storage retention and
  production budget controls remain staging acceptance checks.
