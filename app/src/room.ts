/**
 * `Room` — one multiplayer room, as a Durable Object.
 *
 * A room owns its players' WebSockets and all game state. One DO instance per
 * room id (`env.ROOMS.idFromName(room)`), so two rooms never share state and an
 * idle room can avoid compute duration costs (see HIBERNATION below).
 *
 * This file is the TRUSTED half of the game: it speaks the wire protocol, owns
 * the sockets, and persists state. It calls `./logic.js` — the game-specific
 * half, six pure functions — for every game decision. Editing a game means
 * editing `logic.js`; you should rarely need to touch this file.
 *
 * ── WIRE PROTOCOL (unchanged from the previous games engine) ─────────────
 *   in:  {type:"join", token} | {type:"action", action} | {type:"reset"}
 *   out: {type:"state", status, seats, you, connected, view, result, meta}
 *        {type:"error", error}
 *
 * ── logic.js CONTRACT (pure functions over JSON state) ───────────────────
 *   meta {game, minPlayers, maxPlayers}
 *   setup(players) · validateAction(state, playerId, action)
 *   applyAction(state, playerId, action) · isGameOver(state)
 *   viewFor(state, playerId)
 *
 * ── HIBERNATION ─────────────────────────────────────────────────────────
 * Sockets are accepted with `ctx.acceptWebSocket`, so a room with no traffic is
 * evicted from memory while its connections STAY OPEN, and is revived on the
 * next message. An idle room therefore bills no duration. Two consequences:
 *   * never keep game state in instance fields — it will not survive eviction.
 *     Everything lives in `ctx.storage` (SQLite-backed, per room).
 *   * a connection's identity rides on the socket itself
 *     (`serializeAttachment`), because an in-memory map does not survive.
 */

import { DurableObject } from "cloudflare:workers";

import type { Env } from "./env";
import * as logic from "./logic.js";
import { parseClientMessage } from "./protocol";
import { idleDeadline, nextAlarmAt, shouldExpireIdle, shouldReschedule } from "./alarm";
import { paymentAction, paymentView, paymentStartError, lockPot, finishPot, type PaymentGame, type Pot } from "./payments";
import { testnetAddress } from "./zcash";
import { armDeadline, expiryActions, isTurnDue, turnKey, type TimerState } from "./timers";

/**
 * Protocol generation of the persisted game.
 *
 * An occupied room without this marker predates this lifecycle version. Its
 * state cannot be assumed compatible and is refused until retired.
 *
 * 3 — PR 4: progressive opening prices, sealed bids at or above the opening
 * price with order-based tie-breaks, self-vote prohibition and the cash
 * tie-break, plus automatic budgets. A game persisted with generation 2 would
 * be silently reinterpreted under the new rules, so it is refused instead.
 */
export const PROTOCOL = 3;

/** Server-authoritative room state. Persisted; `view` is derived per player. */
interface Game {
  /** waiting = not enough players yet · playing · over */
  status: "waiting" | "playing" | "over";
  /** playerIds in join order; the first `maxPlayers` get seats, the rest spectate. */
  seats: string[];
  /** Whatever `logic.setup()` returned, advanced by `logic.applyAction()`. */
  state: unknown;
  /** Whatever `logic.isGameOver()` returned once it ended. */
  result: unknown;
  /** Protocol generation, written by this build; absent on legacy rooms. */
  protocol?: number;
  /** Epoch ms of the last write — the idle TTL is measured from here. */
  lastActivity?: number;
  /** Epoch ms when the current turn expires; reserved for the turn timer. */
  turnEndsAt?: number | null;
  /** Unique identity of the current auction decision, including untimed turns. */
  turnId?: string | null;
  /** Optional additive testnet payment session, separate from auction state. */
  payment?: Pot;
}

/**
 * Refuse unknown protocol versions and unmarked rooms with persisted content.
 * Only an unmarked, completely empty waiting record is adoptable.
 */
export function isLegacyRoom(game: Game): boolean {
  if (game.protocol === PROTOCOL) return false;
  return game.protocol !== undefined || game.status !== "waiting" ||
    game.seats.length > 0 || game.state !== null || game.result !== null;
}

/** connId -> playerId. Persisted: the sockets outlive this object's memory. */
type Conns = Record<string, string>;

/** One outbound message. `to` is a connId, a list of them, or "*" for everyone. */
interface Out {
  to: string | string[];
  data: unknown;
}

/** All alarm scheduling goes through the room scheduler. */
type Dispatchable = Out[] | void;

/**
 * A brand-new room state.
 *
 * This MUST be a factory, never a shared constant: Durable Object instances of
 * the same class share one isolate, so a module-level `{...DEFAULT}` spread would
 * hand every room the SAME `seats` array (a spread is shallow) and one room's
 * `seats.push()` would leak into every other room that had not saved yet.
 */
export function freshGame(): Game {
  return {
    status: "waiting",
    seats: [],
    state: null,
    result: null,
    protocol: PROTOCOL,
    lastActivity: 0,
    turnEndsAt: null,
  };
}

/**
 * The meta the room can actually rely on.
 *
 * Seating consults `minPlayers`/`maxPlayers` on every join, and `undefined`
 * there fails silently in the worst way: `seats.length < undefined` is false, so
 * NOBODY is ever seated and the room waits forever. That makes trusting the
 * declared shape a bad bet.
 *
 * Games carried over from the previous engine were written against a looser
 * contract — many name the game with `name` (or `title`) rather than `game`, and
 * a few carry `players: [min, max]` instead of the two fields. They ran fine
 * there, so normalise once here rather than refusing to run them.
 */
export function resolveMeta(
  raw: unknown,
): { game: string; minPlayers: number; maxPlayers: number } {
  const meta = (raw ?? {}) as Record<string, unknown>;
  const players = Array.isArray(meta.players) ? (meta.players as unknown[]) : [];
  const seats = (value: unknown, fallback: number): number =>
    Number.isInteger(value) && (value as number) >= 1 ? (value as number) : fallback;

  const minPlayers = seats(meta.minPlayers, seats(players[0], 1));
  const maxPlayers = seats(meta.maxPlayers, seats(players[1], minPlayers));
  const named = [meta.game, meta.name, meta.title].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  return {
    game: named ?? "Game",
    minPlayers,
    // A declared max below the min would wedge the room the same way.
    maxPlayers: Math.max(minPlayers, maxPlayers),
  };
}

const META = resolveMeta(logic.meta);

/**
 * Keepalive. Idle WebSockets get dropped by intermediaries after a few minutes;
 * the runtime answers these ping frames WITHOUT waking the room, so a quiet room
 * stays connected without incurring room compute duration. (The previous engine lacked this,
 * which is why long-idle games silently lost their sockets.)
 */
const PING = "__ping";
const PONG = "__pong";
const MAX_CONNECTIONS = 24;
const FRAME_WINDOW_MS = 10_000;
const MAX_FRAMES_PER_WINDOW = 80;

/** The credential never enters persistent state or an outbound message. */
async function publicPlayerId(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return "p" + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

type SocketAttachment = { connId: string; windowStart?: number; frames?: number };

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Registered on every construction (cheap, idempotent) rather than on first
    // connect, so a room revived from hibernation keeps answering pings.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  // ── persistence ────────────────────────────────────────────────────────

  private async load(): Promise<{ game: Game; conns: Conns }> {
    const [game, conns] = await Promise.all([
      this.ctx.storage.get<Game>("game"),
      this.ctx.storage.get<Conns>("conns"),
    ]);
    return { game: game ?? freshGame(), conns: conns ?? {} };
  }

  /**
   * Persist the room and keep its single alarm slot honest.
   *
   * `lastActivity` moves on every save, so the idle deadline slides with real
   * use; the scheduler then picks whichever deadline is earlier — the idle one
   * or the turn timer's, once that lands.
   */
  private async save(game: Game, conns: Conns): Promise<void> {
    game.lastActivity = Date.now();
    await this.ctx.storage.put({ game, conns });
    await this.scheduleAlarm(game, idleDeadline(game.lastActivity));
  }

  /** One slot, two deadlines: schedule the earliest and avoid write churn. */
  private async scheduleAlarm(game: Game, idleAt: number): Promise<void> {
    const candidate = nextAlarmAt({ turnEndsAt: isLegacyRoom(game) ? null : game.turnEndsAt ?? null, idleAt });
    if (candidate === null) return;
    const current = await this.ctx.storage.getAlarm();
    const exactTurn = !isLegacyRoom(game) && candidate === game.turnEndsAt;
    if (shouldReschedule(current, candidate, exactTurn ? 0 : undefined)) {
      await this.ctx.storage.setAlarm(candidate);
    }
  }

  /**
   * Re-arm the turn deadline after a state transition.
   *
   * `previousKey` is the decision point before the transition: when it did not
   * move (a sealed submission online, a reconnect, a spectator's rejected
   * action) the running deadline is kept, so nobody can extend or reset a clock
   * by refreshing or by a second seal.
   */
  private armTimer(game: Game, previousKey: string | null): void {
    const state = game.state as TimerState;
    const active = state.phase === "auction" && state.lot !== null && state.lot.res === null;
    if (!active) game.turnId = null;
    else if (!game.turnId || previousKey !== turnKey(state)) game.turnId = crypto.randomUUID();
    game.turnEndsAt = armDeadline({
      state: game.state as TimerState,
      previousKey,
      currentDeadline: game.turnEndsAt ?? null,
      now: Date.now(),
    });
  }

  /**
   * Apply whatever the clock owes: pass the player whose turn expired, or submit
   * zeros for everyone who has not sealed.
   *
   * Idempotent by construction — every step goes through `validateAction`, and a
   * second call finds nothing left to do because the deadline has moved or
   * cleared. A restarted Durable Object, a duplicated alarm and two racing
   * clients therefore cannot double-process a turn.
   */
  private expireTurn(game: Game): boolean {
    if (!isTurnDue(game.turnEndsAt ?? null, Date.now())) return false;

    let changed = false;
    for (const step of expiryActions(game.state as TimerState)) {
      if (!isTurnDue(game.turnEndsAt ?? null, Date.now())) break;
      const verdict = logic.validateAction(game.state, step.playerId, step.action);
      if (!verdict.ok) continue;
      const before = turnKey(game.state as TimerState);
      game.state = logic.applyAction(game.state, step.playerId, step.action);
      this.armTimer(game, before);
      changed = true;
    }

    if (!changed) {
      // Nothing left to expire (already resolved, or no valid step).
      game.turnEndsAt = null;
      return true; // Persist the cleared deadline rather than reschedule it forever.
    }

    const end = logic.isGameOver(game.state);
    if (end.over) {
      game.status = "over";
      game.result = end;
    }
    return true;
  }

  // ── protocol helpers ───────────────────────────────────────────────────

  /** Everyone's view of the room. Each player sees only `viewFor(state, them)`. */
  private broadcast(game: Game, conns: Conns): Out[] {
    const connected = Object.keys(conns).length;
    // One clock read per broadcast: every recipient is told the same "now", so a
    // client can compute the remaining time from an offset instead of its own
    // clock.
    const now = Date.now();
    const deadline = game.turnEndsAt ?? null;
    return Object.entries(conns).map(([connId, playerId]) => ({
      to: connId,
      data: {
        type: "state",
        status: game.status,
        seats: game.seats,
        you: playerId,
        connected,
        view: game.state
          ? { ...(logic.viewFor(game.state, playerId) as Record<string, unknown>), deadline, serverNow: now, turnId: game.turnId ?? null, payment: paymentView(game.payment, game.state as PaymentGame, playerId) }
          : null,
        result: game.result,
        meta: META,
      },
    }));
  }

  private error(connId: string, error: string): Out[] {
    return [{ to: connId, data: { type: "error", error } }];
  }

  // ── connection lifecycle ───────────────────────────────────────────────

  /**
   * The only entry point: a WebSocket upgrade routed here by the Worker
   * (`/ws/<room>`). Anything else is a routing bug in the Worker, not a client
   * error, so it fails loudly rather than quietly serving something.
   */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("expected a websocket upgrade", { status: 426 });
    }
    if (this.ctx.getWebSockets().length >= MAX_CONNECTIONS) {
      return new Response("room connection limit reached", { status: 429 });
    }
    const pair = new WebSocketPair();
    const server = pair[1]!;
    // Hibernatable accept (NOT server.accept()): the room may be evicted while
    // this socket stays open.
    this.ctx.acceptWebSocket(server);
    const connId = crypto.randomUUID();
    // The connId must survive eviction — the socket carries it.
    server.serializeAttachment({ connId });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private connIdOf(ws: WebSocket): string | undefined {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    return att?.connId;
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment?.connId) return;
    const { connId } = attachment;
    const now = Date.now();
    const sameWindow = now - (attachment.windowStart ?? 0) < FRAME_WINDOW_MS;
    const frames = sameWindow ? (attachment.frames ?? 0) + 1 : 1;
    ws.serializeAttachment({ connId, windowStart: sameWindow ? attachment.windowStart : now, frames });
    if (frames > MAX_FRAMES_PER_WINDOW) {
      ws.close(1008, "rate limit exceeded");
      return;
    }
    try {
      await this.dispatch(await this.onMessage(connId, raw));
    } catch (err) {
      // A throw here is almost always a bug in logic.js. Tell that one client
      // instead of killing the room for everybody. The reason stays server-side:
      // it can carry internals, and the client can't act on it anyway.
      console.error("room message failed:", err instanceof Error ? err.stack : String(err));
      try {
        ws.send(JSON.stringify({ type: "error", error: "server error" }));
      } catch {
        /* socket already gone */
      }
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const connId = this.connIdOf(ws);
    if (!connId) return;
    const { game, conns } = await this.load();
    if (isLegacyRoom(game) || game.protocol !== PROTOCOL || conns[connId] === undefined) return;
    delete conns[connId];
    await this.save(game, conns);
    // Tell the remaining players the room got smaller.
    await this.dispatch(this.broadcast(game, conns));
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  /** Shared alarm: turn expiry first, idle retirement second. */
  override async alarm(): Promise<void> {
    try {
      const { game, conns } = await this.load();
      const now = Date.now();

      // Turn expiry is a game action: apply it, persist it, tell everybody.
      if (!isLegacyRoom(game) && game.state && isTurnDue(game.turnEndsAt ?? null, now) && this.expireTurn(game)) {
        await this.save(game, conns);
        await this.dispatch(this.broadcast(game, conns));
        return;
      }

      // Idle retirement.
      const connected = this.ctx.getWebSockets().length;
      if (shouldExpireIdle({ lastActivity: game.lastActivity ?? 0, connected }, now)) {
        await this.ctx.storage.deleteAll();
        return;
      }

      const from = connected > 0 ? now : (game.lastActivity ?? now);
      await this.scheduleAlarm(game, idleDeadline(from));
    } catch (err) {
      console.error("room alarm failed:", err instanceof Error ? err.stack : String(err));
    }
  }

  // ── game semantics (the previous engine's kernel, behaviour preserved) ──

  private async onMessage(connId: string, raw: string | ArrayBuffer): Promise<Dispatchable> {
    // Untrusted frame: validated before anything reads it (see ./protocol).
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) return this.error(connId, parsed.error);
    const msg = parsed.msg;

    // Hash before loading state: never yield to non-storage I/O mid-mutation.
    const joinId = msg.type === "join" ? await publicPlayerId(msg.token) : null;
    // Async checksum verification before state load, just like token hashing.
    const candidate = msg.type === "action" && msg.action && typeof msg.action === "object"
      ? msg.action as Record<string, unknown> : null;
    const address = candidate?.type === "pay_config" || candidate?.type === "pay_address"
      ? await testnetAddress(candidate.address) : null;
    let { game, conns } = await this.load();

    // Refuse actions from sockets that survived a deployment as well as joins.
    // Schedule retirement on first contact, leaving the old record unchanged.
    if (isLegacyRoom(game)) {
      if (await this.ctx.storage.getAlarm() === null) {
        await this.ctx.storage.setAlarm(idleDeadline(Date.now()));
      }
      return this.error(connId, "room from an older version");
    }

    // Only knowledge of the secret credential reclaims a seat. A public
    // player ID cannot be used as a credential, and identity is socket-bound.
    if (msg.type === "join" && joinId !== null) {
      // Adopt a genuinely empty unmarked record atomically; discard stale mappings.
      if (game.protocol !== PROTOCOL) {
        game = freshGame();
        conns = {};
      }
      if (conns[connId] && conns[connId] !== joinId) {
        return this.error(connId, "cannot change identity");
      }
      conns[connId] = joinId;
      if (!game.seats.includes(joinId) && game.seats.length < META.maxPlayers) {
        game.seats.push(joinId);
      }
      if (game.status === "waiting" && game.seats.length >= META.minPlayers) {
        game.state = logic.setup(game.seats);
        game.status = "playing";
      }
      // Existing protocol-2 games from before timers acquire a fresh decision
      // on first reconnect. An existing deadline/identifier is never extended.
      if (game.state && game.turnId === undefined) this.armTimer(game, null);
      if (game.state) this.expireTurn(game);
      await this.save(game, conns);
      return this.broadcast(game, conns);
    }

    const playerId = conns[connId];
    if (game.protocol !== PROTOCOL || !playerId) return this.error(connId, "join first");

    if (msg.type === "action") {
      if (!game.seats.includes(playerId)) return this.error(connId, "spectators cannot act");
      if (candidate && typeof candidate.type === "string" && candidate.type.startsWith("pay_")) {
        if (!game.state) return this.error(connId, "game is not in progress");
        const result = paymentAction(game.payment, game.state as PaymentGame, playerId, candidate, address, crypto.randomUUID());
        if (!result.ok) return this.error(connId, result.error);
        game.payment = result.pot;
        await this.save(game, conns);
        return this.broadcast(game, conns);
      }
      if (game.status !== "playing") return this.error(connId, "game is not in progress");
      if (candidate?.type === "start") {
        const error = paymentStartError(game.payment, candidate.mode);
        if (error) return this.error(connId, error);
      }

      // A turn action that arrives after its deadline loses to the clock: apply
      // the automatic move, persist it, and tell this client the turn is gone.
      // end / next / vote are not time-limited.
      const action = msg.action as { type?: unknown; turnId?: unknown } | null;
      const actionType = action?.type;
      const isTurnAction = actionType === "bid" || actionType === "pass" || actionType === "seal";
      if (isTurnAction && isTurnDue(game.turnEndsAt ?? null, Date.now()) && this.expireTurn(game)) {
        await this.save(game, conns);
        return [...this.broadcast(game, conns), ...this.error(connId, "время вышло")];
      }

      // A socket can survive a release. Initialize pre-timer state and give it
      // a fresh view first, rather than accepting an unscoped old-client move.
      if (isTurnAction && game.turnId === undefined && game.state) {
        this.armTimer(game, null);
        await this.save(game, conns);
        return [...this.broadcast(game, conns), ...this.error(connId, "ход изменился — обнови игру")];
      }

      // logic.js is the authority on whether an action is legal, and it is
      // consulted BEFORE any state is written.
      const verdict = logic.validateAction(game.state, playerId, msg.action);
      if (!verdict.ok) return this.error(connId, verdict.error ?? "invalid action");
      if (isTurnAction && (!game.turnId || action?.turnId !== game.turnId)) {
        return this.error(connId, "ход изменился — обнови игру");
      }
      const before = turnKey(game.state as TimerState);
      game.state = logic.applyAction(game.state, playerId, msg.action);
      if (game.payment && candidate?.type === "start") game.payment = lockPot(game.payment, game.state as PaymentGame);
      if (game.payment) game.payment = finishPot(game.payment, game.state as PaymentGame);
      this.armTimer(game, before);
      const end = logic.isGameOver(game.state);
      if (end.over) {
        game.status = "over";
        game.result = end;
      }
      await this.save(game, conns);
      return this.broadcast(game, conns);
    }

    // msg.type === "reset"
    if (game.seats[0] !== playerId) return this.error(connId, "only the host can reset");
    if (game.status !== "over") return this.error(connId, "game must be finished before reset");
    if (game.payment && !game.payment.settlement?.reported) {
      return this.error(connId, "Report testnet prize payment before resetting");
    }
    delete game.payment;
    const enough = game.seats.length >= META.minPlayers;
    game.state = enough ? logic.setup(game.seats) : null;
    game.status = enough ? "playing" : "waiting";
    game.result = null;
    game.turnEndsAt = null;
    game.turnId = null;
    await this.save(game, conns);
    return this.broadcast(game, conns);
  }

  // ── fan-out ────────────────────────────────────────────────────────────

  /**
   * Send a handler's messages to their target sockets.
   * Sockets are matched by the connId on their attachment, because after
   * hibernation `ctx.getWebSockets()` is the only handle we have on them.
   */
  private async dispatch(res: Dispatchable): Promise<void> {
    if (!res) return;
    const msgs = res;

    if (msgs.length) {
      const sockets = this.ctx.getWebSockets();
      const byId = new Map<string, WebSocket>();
      for (const s of sockets) {
        const id = this.connIdOf(s);
        if (id) byId.set(id, s);
      }
      for (const m of msgs) {
        if (!m) continue;
        const data = typeof m.data === "string" ? m.data : JSON.stringify(m.data);
        const targets =
          m.to === "*"
            ? sockets
            : Array.isArray(m.to)
              ? m.to.map((id) => byId.get(id)).filter((s): s is WebSocket => Boolean(s))
              : [byId.get(m.to)].filter((s): s is WebSocket => Boolean(s));
        for (const t of targets) {
          try {
            t.send(data);
          } catch {
            /* socket closed mid-fan-out; its close handler will clean up */
          }
        }
      }
    }

  }
}
