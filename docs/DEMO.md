# Hackathon demo — Build-a-Tree / Zcash testnet

**Production target:** https://elka-auction.higgsfield.app/
The build/test status is recorded by GitHub; the Higgsfield operator must
confirm the exact deployed revision separately. Never use mainnet.

## 90-second demo

1. Open the original URL. Show the festive landing, artwork and mute control.
2. Select online, enter a nickname, create a room and share the eight-character
   code. Join with a different browser profile/device. (One-device mode is a
   good fallback when another device is unavailable.)
3. As host, show the round/budget and timer controls. Start a free game, place
   one bid, pass, and show the bought decoration. If time permits, show a
   sealed round and server countdown. End auction, vote for the worst tree
   and show the result.
4. In a fresh online lobby, demonstrate the optional TESTNET pot: host enters
   a **synthetic testnet address**, guest enters their own synthetic address.
   The app builds a testnet ZIP-321 request and local QR; show it without
   opening a wallet. Explain that claims and reports are manual, and no
   funds move in a simulation. Do not assert that a real payment happened.
5. Explain the prize formula: best trees split the confirmed fund after a
   5% fee; with 3+ eligible players, the first/second prize is 70/30, ties
   share occupied places. All accounting is integer zatoshi. No keys,
   custody, RPC, mainnet or transfer automation.
6. Submit the working URL, repository, and commit that the platform confirmed
   deployed. Mention any untested features instead of claiming them live.

## Recovery

- Hard reload and generate a new room if the old room is rejected. Do not
  delete existing data or reuse a legacy code for testing.
- If online join fails, show one-device mode and report the networking issue.
- If payment input is rejected, use the documented synthetic fixtures only.
  Do not open wallet links or actually send funds. If no second person is
  available, explain the design rather than claiming a completed live test.
- Do not roll back a room that has an active testnet pot without reconciling
  it; see [release checklist](RELEASE-CHECKLIST.md).

Synthetic UI-only fixture addresses (checksums valid, ownership not asserted;
never send even test coins to these fixtures):

- Host: `tm9ofD7kHR7AF8MsJomEzLqGcrLCBkD9gDj`
- Guest: `tm9ty64b2UE2PWqVH1NN7hBmZr27U771NKY`
- Example buy-in: `0.01` test ZEC.

These are samples for presentation or automated simulation, not real payout
destinations or a claim that the addresses have spendable private keys.
