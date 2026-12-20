/**
 * The Worker entry — everything that is not a static file lands here.
 *
 * Its whole job is routing a WebSocket upgrade to the right room. Static files
 * (`dist/client`) are served by the platform BEFORE this runs, so `/`,
 * `/client.js` and friends never reach this code.
 *
 * The `Room` re-export is required: a Durable Object class must be exported from
 * the Worker's entry module or the class does not ship and the deploy fails.
 */

import type { Env } from "./env";
import { Room } from "./room";
import { isRoomCode } from "../public/room-code.js";

export { Room };

/** `/ws` and `/ws/<room>` — the only server-side route a game has by default. */
const WS_PREFIX = "/ws";

/**
 * A room name comes from the URL, so it is untrusted: it is used as a Durable
 * Object name, and an unbounded or exotic value would let anyone mint unlimited
 * rooms with unreadable ids.
 *
 * The shared validator accepts four exact formats:
 *   new    8 lowercase characters, first a letter   ^[a-z][a-z0-9]{7}$
 *   new local 9 characters with the l prefix
 *   legacy 4 characters, or 5 with the old local "l" prefix
 *
 * The legacy shapes exist only while old clients are still cached; they are
 * removed 30 days after the cutover (see docs/RELEASE-CHECKLIST.md).
 */

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === WS_PREFIX || url.pathname.startsWith(WS_PREFIX + "/")) {
      // Reject non-upgrade traffic here rather than paying for a DO wake-up.
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("expected a websocket upgrade", { status: 426 });
      }
      const origin = request.headers.get("Origin");
      if (origin !== null && origin !== url.origin) {
        return new Response("origin not allowed", { status: 403 });
      }
      const raw = url.pathname.slice(WS_PREFIX.length).replace(/^\/+/, "");
      // A room name is required, and the old shared shard is retired: `/ws` and
      // `/ws/main` used to funnel every anonymous client into one Durable
      // Object, which is both an abuse surface and a privacy one.
      if (raw === "") {
        return new Response("room name required", { status: 400 });
      }
      if (raw === "main") {
        return new Response("reserved room name", { status: 400 });
      }
      const room = raw;
      if (!isRoomCode(room)) {
        return new Response("invalid room name", { status: 400 });
      }
      // One DO instance per room name. Same name anywhere in the world = same
      // room, so all its players share one authoritative state.
      const id = env.ROOMS.idFromName(room);
      return env.ROOMS.get(id).fetch(request);
    }

    // A path that is neither a static file nor /ws. `not_found_handling: "none"`
    // means the platform already tried the assets, so this is a real 404 —
    // except for client-side routes, which want the app shell back.
    if (request.method === "GET" && request.headers.get("Accept")?.includes("text/html")) {
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
