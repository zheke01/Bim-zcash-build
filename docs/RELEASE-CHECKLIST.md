# Release and staging checklist

## Branches and deployment

- `main` is the approved source of truth for production releases.
- `staging` is the separately deployed staging candidate. Keep deployments tied to a recorded commit.
- GitHub Actions runs checks only; merging a PR is not a Higgsfield deployment.
- Do not publish staging to the community catalogue or deploy production without owner approval.
- Treat platform project repositories as deployment targets, not independent sources of truth.

## Automated acceptance

Require green CI for the exact candidate: frozen dependencies, build, Worker unit/integration suite, dependency audit, multiplayer WebSocket acceptance with 2, 3 and 6 players, and browser smoke checks. Run against a fresh local Worker with temporary storage. Never send test traffic to production without explicit approval.

## Manual staging acceptance

Use the signed-in private staging site, fresh room codes, and two independent signed-in browser profiles/devices for online multiplayer (tabs sharing a browser profile may share a seat). Record pass/fail, timestamp, candidate revision, and room/seed where relevant. Never record player credentials.

- [ ] Staging loads, title and corner badge identify staging, robots meta prevents indexing, and browser consoles have no application errors.
- [ ] Create and join a lobby; the host alone controls settings/start and lobby changes synchronize. Online room codes are 8 characters (local rooms use an additional l prefix), and the lobby shows them without clipping on a 390 px viewport.
- [ ] A mid-game reload reclaims the same seat and preserves game state.
- [ ] Check turn gating, budget enforcement, bid increments, passing, lot settlement and auto-advance.
- [ ] Check the opening price: $1 in the first half of the lots and $2 in the second, the first bid landing at price minus one plus the step, and never above the player's cash.
- [ ] Check the budget control: auto follows the round count (14 / 20 / 26), a manual sum survives a change of rounds, and values outside $10–$30 are refused.
- [ ] Check voting: the button under your own tree is disabled, and a hand-crafted self-vote is refused; equal votes fall to the player with less cash.
- [ ] Check the turn timer: only the host can change it, the countdown bar follows server time, an idle turn passes automatically, a sealed round gets double time, and disabling the timer arms nothing.
- [ ] Verify private picks and mystery-box information are visible only to the intended player.
- [ ] Confirm sealed amounts remain hidden until all bids are submitted; check correct settlement and ties.
- [ ] Complete voting, vote changes before the final vote, ties, results and play-again.
- [ ] Exercise one-device mode, sequential turns, sealed bids and voting.
- [ ] Verify signed-out staging remains protected. No staging branding on production.
- [ ] Record whether the live cross-environment room isolation test was actually performed; structural isolation is not a runtime test.

## Production release gate (not authorization to deploy)

- [ ] Complete manual staging acceptance or record and explicitly accept the untested items.
- [ ] Review fresh room-code generation (8 characters, 23-letter crypto alphabet, exact `^[a-z][a-z0-9]{7}$`, 9-character local codes with an l prefix), legacy-room compatibility (4 characters, or 5 with the old `l` prefix, accepted for 30 days after cutover) and client cache invalidation (release fingerprint covers unstamped HTML and every other shipped asset, `version.json` published, at most one controlled reload per release). Do not weaken identity checks for compatibility.
- [ ] Confirm hosting limits, rate limiting and spend alerts with the platform owner/provider; record any unavailable controls.
- [ ] Select a low-traffic release window, notify players about interrupted games and the need to reload/start fresh rooms.
- [ ] Record the exact green `main` revision and the previous deployable production revision; confirm mirror equality.
- [ ] Obtain explicit owner authorization to deploy and separately authorize any production test that writes rooms.
- [ ] After deployment, verify HTTP/page health, no staging markers, fresh authenticated multiplayer join and a complete game using a fresh room. Report all results and any untested checks.

## Rollback
If the new-client smoke fails, stop the rollout and coordinate rollback to the recorded prior revision. Verify fresh-session health after rollback. Neither deployment nor rollback should be assumed to erase persistent room data or restore in-flight games; record the impact and communicate a fresh-room/reload procedure. Track remaining work and release evidence before the next attempt.

## Room lifecycle

- Protocol generation is now 3. PR 4 changed auction rules, so a room persisted by an earlier build (generation 2 or unmarked) is refused with "room from an older version" instead of being reinterpreted under the new rules. Its storage is untouched and no data is migrated; the 24 h idle TTL is what retires it.

- A room with no connected socket is deleted 24 h after its last activity. A room that still holds a socket is never expired, however long it has been quiet.
- A deploy or rollback does **not** clear Durable Object storage. Previously unmarked rooms without an alarm receive a 24 h retirement alarm on first rejected contact; untouched legacy rooms cannot be enumerated and may remain. Never roll back to a writer with an incompatible protocol without isolating its namespace.
- Do not shorten the TTL below 24 h in production: a paused game must survive a night.

## Legacy room codes: 30-day deprecation

Cutover day is the day the 8/9-character client is live on production (`T0`). The legacy shapes — four characters, and five with the old `l` prefix — stay valid so cached clients and bookmarks do not break, and are removed after `T0 + 30 days`.

- [ ] Record `T0` and the sunset date (`T0 + 30`) in the release notes; the same window is stated in `app/public/room-code.js` and `app/src/worker.ts`.
- [ ] During the window, distinguish the two failures: an old *code* in a join form is fine; `room from an older version` means a *persisted room* written before the lifecycle protocol marker. It cannot be joined while that old record exists; after idle expiry the same code may represent a fresh room.
- [ ] At sunset, remove legacy acceptance from the shared validator in `app/public/room-code.js` (the Worker imports it), then drop the legacy cases from `app/tests/room-code.test.ts` and `app/tests/room.test.ts`.
- [ ] After sunset a legacy code returns 400 at the route, and the join form reports the 8-character hint.
- [ ] Do **not** remove the legacy-room refusal in `app/src/room.ts` at the same time. It also protects rooms that were created before this release and still sit in storage; only expiry retires those.

Timer release: auction bid/pass/seal messages must carry the current view’s opaque `turnId` (also in untimed mode); stale or missing ids are refused. Open tabs on the previous client must reload. Current protocol-3 games preserve the same deadline and decision id on reconnect. Earlier protocol generations are refused; their outdated turn alarms are ignored in favor of idle retirement.

### Optional testnet pot acceptance (Phase 8, no real transactions)
- Run free local and online games; no payment required. Test with only synthetic addresses and simulated claims.
- Reject mainnet, bad checksum, duplicate address, forged host actions, stale session refs; pending claims block start; eligibility and amount locked at start.
- Verify local QR, copied ZIP-321 request, manual confirmation disclosure; never click wallet links in automated tests.
- Check integer fee/split/ties, no self-transfer, unpaid excluded, host-only payout destinations, refund cancellation and guarded reset.
- Do not roll back while any pot is open; reconcile manually and keep independent records before TTL expiry. A deployment does not erase rooms. Do not publish or deploy without owner approval.

## Phase 9 release evidence and operator notes

Phase 9 is documentation and test coverage only; the approved Phase 8
runtime can be shipped independently. Verify the specific commit to be
deployed has CI green; never treat a PR status as deploy confirmation.
The browser workflow runs on pull requests, not pushes to main; its reviewed
PR run applies if the merged source tree matches, whereas application CI
runs again on main. Record exact deployment source/tree and asset fingerprint.

| Evidence | Record at release |
| --- | --- |
| Approved source revision and mirror tree | |
| Application CI run (post-merge) and reviewed browser CI run | |
| Platform project ID, live URL, previous and deployed revision | |
| Build fingerprint and time | |
| Fresh-room free mode and online smoke (owner authorized) | |
| Testnet-only UI/QR simulated smoke (no wallet action) | |
| Incomplete checks / staging visibility / provider limits | |
| Rollback target / reconciliation plan | |

Before any public demo, review [security residual risks](SECURITY-REVIEW.md).
Do not claim full wallet validation, blockchain verification, production
security or namespace isolation unless the specific check was actually done.
