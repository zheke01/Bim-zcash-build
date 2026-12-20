# Phase 9 source security review — testnet demo only

Scope: the integrated app following PR #8 (reviewed source revision
261170d13c51eb644d4735336f0766c6a34bf285). The Phase 9 branch adds docs and
tests only; no production/staging access, deploy, external probing or
transactions are part of this review. This is a limited source review, not
a penetration test, formal cryptographic audit or real-money certification.

## Verified safeguards and regression evidence

| Area | Source/control | Evidence |
| --- | --- | --- |
| Seat identity | 256-bit browser token, SHA-256 public ID, socket-bound identity | Workerd hijack/reconnect/identity-switch cases; no token in outgoing or persisted game state |
| Access control | Server validates host, participant, phase, turn, payment ref | Workerd forged actions, stale decision IDs, stale payment refs, spectator refusal, cancellation/reset guard |
| Resource bounds | Validated 4/5 legacy and 8/9 new room labels, 24 connections, 80 frames/10s/socket, 16 KiB frame and 4 KiB action limits | Workerd routing/rate checks; new parser malformed/UTF-8 boundary cases |
| Confidentiality | Per-seat state; sealed/owned item privacy; payout URIs host-only | Multiplayer and Workerd privacy tests; cross-room test for payment isolation |
| Auction integrity | Validated bid values, nonnegative cash, additive inventory, no self-vote, deterministic settlement | Seeded full-game matrix across 2–6 participants/local and online; existing timer and tie cases |
| Payment request safety | Strict testnet network/encoding/checksum gate, server integer zatoshi allocation, positive URI amount, separate identity | Unit/Workerd synthetic address tests, browser simulated claims and payout QR; built mainnet-literal scan |
| Browser input | Player names and payment fields escaped in HTML templates, artwork mapping fixed, server-sourced payment link, local QR | Source inspection and browser smoke; no exhaustive DOM fuzzing claimed |
| Supply chain | Frozen lockfile, pinned workflow actions and read-only CI permissions, vendored QR licenses | CI dependency audit; QR code bundled without CDN; separate browser dependency audit |
| Secrets | No credential literals matching common private-key, GitHub PAT, AWS access key or live payment-key patterns in tracked current source | Local pattern check; not an exhaustive secret scan or historic Git scan |

## Residual risks / launch boundaries

- **Testnet only.** The host makes manual assertions rather than verified chain
  observations; host can falsely claim receipt/payout, count their assumed
  contribution, or withhold transfers. Transparent addresses have no memo;
  duplicate claims and ambiguous deposits are reconciled outside the app.
  Address validation checks encoding/checksum but not wallet ownership or full
  unified receiver semantics. No real wallet interoperability or chain test.
  Do not enable mainnet or use valuable funds.
- **Room creation and denial of service.** The public room code is an invitation,
  not a password. A caller may choose new valid room labels, preclaim a room,
  occupy seats or hold sockets open. Per-room and per-socket bounds do not
  impose an account budget or aggregate/IP limits. Owner/provider must verify
  WAF/rate and spend controls; do not load-test production. Old 4/5-character
  codes remain during the migration window.
- **Trust/fairness.** The host controls the seed, settings, early end and manual
  reconciliation. Online voting is subjective and may be coordinated. The
  deterministic RNG is not designed for cryptographic fairness or adversarial
  real-money games. Keep it a party-game testnet demonstration.
- **Browser and session security.** LocalStorage bearer tokens allow reconnect
  but are exposed to same-origin JavaScript and anyone with browser access.
  Clearing storage can lose access; copying credentials transfers identity.
  Browser Origin checks do not authenticate non-browser clients. Verify HTTPS
  and CSP/security headers at the actual deployment edge before assuming
  enforced; this repository does not prove those hosting controls. No
  automated exhaustive DOM/XSS or platform IAM audit was performed.
- **Persistence, availability and rollback.** Idle 24-hour expiry deletes
  game/payment records, and no independent transaction ledger exists. Keep
  separate testnet wallet records; resolve or refund pots before rollback, do
  not reuse old room codes, and communicate interrupted games. Hosting
  access/limits, actual production revision and live staging-to-production
  isolation must be verified separately. Do not erase namespaces.
- **Version control.** GitHub CI checks build and tests, not production health;
  merging cannot prove a deploy. A zero-known-vulnerability audit is not
  evidence that all code is secure. Review new advisories and use least
  privilege for Higgsfield access.

## Demo safety checklist

- Keep free mode as default; show the optional TESTNET UI using synthetic
  fixture addresses and simulated manual state only.
- Do not open wallet links or scan a QR with a wallet during automated tests.
  Explain that the QR is a request, not a payment.
- Avoid exposing real player addresses, credentials, wallet screenshots, or logs
  in a public submission video; show only test fixtures.
- For public demo, use fresh room codes and avoid opening valuable or personal
  wallet apps. Confirm hosting quotas and use a short demo window.
- Record successful live smoke separately with exact platform revision,
  timestamp, device and any incomplete items. Acknowledging a residual risk
  does not fix it.
