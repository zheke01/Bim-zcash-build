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
