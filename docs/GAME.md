# Game rules and catalogue

2–6 players, one device or online. The server uses a seeded deterministic lot pool.
With 2–4 rounds per player, games contain up to 24 lots; roughly one third are mystery
boxes and every third round is sealed. Prices and budgets follow PR4.

The 24 normal item IDs are grouped into 7 categories: fluff (1), snow (1),
lights (4), ornaments (5), tinsel (4), toppers (4), gifts (5). New items:
orn/bows, gifts/train, gifts/snowman. gifts/few is retired from new pools but
existing rooms and owned items retain the name and renderer.

Distinct items stack; exact IDs cannot be acquired twice. Mystery boxes may be
empty or contain a unique decoration or shame item. Exhausting the shame pool
produces a harmless mishap, never deletion of a purchased item.

Artwork uses the original project-owned Build-a-Tree WebP files, served locally
and versioned with the release fingerprint. Assets missing from the artifact
(single bulb, rainbow lights, cones, popcorn, legacy gifts and shame items)
retain their existing vector illustrations. Multiple wide gifts fit into
separate bounded cells. The original destructive poop artwork is not shipped.

Audio uses a local WebAudio synthesizer (public-domain Jingle Bells melody),
starts only after a trusted gesture, and can be muted persistently. No audio
files, network requests, account credentials, or changes to server state.
