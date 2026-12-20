/**
 * Комната через настоящие WebSocket'ы в workerd.
 *
 * Проверяем ровно то, что игра получает от платформы: маршрутизацию, посадку
 * игроков, запрет действий до join и запрет действий не в свою очередь.
 * Правила аукциона живут в logic.test.ts.
 */

import { env, runInDurableObject, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

/** Open a socket to a room and collect frames as they arrive. */
async function open(room: string) {
  const res = await SELF.fetch(`https://game.test/ws/${room}`, {
    headers: { Upgrade: "websocket" },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  if (!ws) throw new Error("no webSocket on the upgrade response");
  ws.accept();

  const frames: unknown[] = [];
  ws.addEventListener("message", (event: MessageEvent) => {
    const data = typeof event.data === "string" ? event.data : "";
    if (data === "__pong") return;
    try {
      frames.push(JSON.parse(data));
    } catch {
      frames.push(data);
    }
  });

  const next = async (pred: (f: any) => boolean, label: string) => {
    for (let i = 0; i < 100; i++) {
      const hit = frames.find(pred);
      if (hit) return hit as any;
      await scheduler.wait(10);
    }
    throw new Error(`timed out waiting for ${label}; got ${JSON.stringify(frames)}`);
  };

  return {
    ws,
    frames,
    next,
    get last() {
      for (let i = frames.length - 1; i >= 0; i--) {
        const frame = frames[i] as { type?: string } | undefined;
        if (frame?.type === "state") return frame as any;
      }
      return null;
    },
    send: (msg: unknown) => ws.send(JSON.stringify(msg)),
    state: () => next((f) => f?.type === "state", "a state frame"),
    error: () => next((f) => f?.type === "error", "an error frame"),
  };
}

function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
}
async function join(socket: Awaited<ReturnType<typeof open>>, credential = token()) {
  socket.send({ type: "join", token: credential });
  return await socket.state();
}
let seq = 0;
/**
 * A valid room name for this test, unique per call.
 *
 * The Worker accepts exactly an 8-character name (`^[a-z][a-z0-9]{7}$`) or the
 * two legacy shapes, so the label is kept only for readability and the name
 * itself is generated: "c" + 4 random + a per-run counter.
 */
function uniq(_label: string): string {
  seq += 1;
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const body = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => alphabet[b % 36]).join("");
  return `c${body}${seq.toString(36).padStart(3, "0").slice(-3)}`;
}

describe("routing", () => {
  it("rejects a non-upgrade request to /ws instead of waking a room", async () => {
    const res = await SELF.fetch("https://game.test/ws");
    expect(res.status).toBe(426);
  });

  it("rejects a room name that isn't a short safe label", async () => {
    const res = await SELF.fetch("https://game.test/ws/../../etc/passwd", {
      headers: { Upgrade: "websocket" },
    });
    expect(res.status).not.toBe(101);
  });

  it("accepts exactly the new and legacy room shapes", async () => {
    for (const name of ["abcdefgh", "labcdefgh", "abcd", "labcd"]) {
      const res = await SELF.fetch(`https://game.test/ws/${name}`, { headers: { Upgrade: "websocket" } });
      expect(res.status, name).toBe(101);
      res.webSocket?.accept();
      res.webSocket?.close();
    }
  });

  it("rejects every name outside those exact shapes", async () => {
    for (const name of ["abc", "abcdefg", "abcdefghi", "xabcdefghi", "ABCDEFGH", "abc-defgh", "abcdef_h", "abcdefg1x"]) {
      const res = await SELF.fetch(`https://game.test/ws/${name}`, { headers: { Upgrade: "websocket" } });
      expect(res.status, name).toBe(400);
    }
  });

  it("refuses the retired default room", async () => {
    for (const path of ["/ws", "/ws/main"]) {
      const res = await SELF.fetch(`https://game.test${path}`, { headers: { Upgrade: "websocket" } });
      expect(res.status, path).toBe(400);
    }
  });

  it("404s a non-asset, non-ws path for a non-HTML request", async () => {
    const res = await SELF.fetch("https://game.test/api/nope");
    expect(res.status).toBe(404);
  });
});

describe("комната", () => {
  it("сажает игрока и отдаёт ему лобби", async () => {
    const room = uniq("lobby");
    const a = await open(room);
    const credential = token();
    const first = await join(a, credential);

    expect(first.status).toBe("playing");
    expect(first.seats).toEqual([first.you]);
    expect(first.you).not.toBe(credential);
    expect(JSON.stringify(first)).not.toContain(credential);
    expect(first.meta.game).toContain("ёлку");
    expect(first.view.phase).toBe("lobby");
    expect(first.view.host).toBe(first.you);

    a.ws.close();
  });

  it("не даёт действовать до join", async () => {
    const a = await open(uniq("no-join"));
    a.send({ type: "action", action: { type: "bid", inc: 1 } });
    expect((await a.error()).error).toBe("join first");
    a.ws.close();
  });

  it("запрещает ход не в свою очередь", async () => {
    const room = uniq("turns");
    const a = await open(room);
    const b = await open(room);
    const alice = await join(a);
    await join(b);
    a.send({ type: "action", action: { type: "register", name: "Алиса" } });
    b.send({ type: "action", action: { type: "register", name: "Боб" } });
    await a.next(f => f?.view?.entries?.length === 2, "registered players");

    a.send({ type: "action", action: { type: "start", mode: "online", budget: 20, rpp: 2, seed: 7 } });
    const playing = await a.next((f) => f?.type === "state" && f.view?.phase === "auction", "auction");
    const turnId = playing.view.ids[playing.view.lot.turn];
    const other = turnId === alice.you ? b : a;

    other.send({ type: "action", action: { type: "bid", inc: 1 } });
    expect((await other.error()).error).toContain("не твой ход");

    a.ws.close();
    b.ws.close();
  });

  it("седьмой участник становится зрителем", async () => {
    const room = uniq("spectators");
    const sockets = [];
    for (let i = 0; i < 7; i++) {
      const s = await open(room);
      await join(s);
      sockets.push(s);
    }
    const last = sockets[6]!;
    const frame = await last.state();
    expect(frame.seats.length).toBe(6);
    expect(frame.view.self).toBe(-1);

    last.send({ type: "action", action: { type: "register", name: "Лишний" } });
    expect((await last.error()).error).toContain("spectators");

    for (const s of sockets) s.ws.close();
  });
});

describe("security", () => {
  it("rejects cross-origin browser upgrades", async () => {
    const res = await SELF.fetch("https://game.test/ws/security", {
      headers: { Upgrade: "websocket", Origin: "https://other.test" },
    });
    expect(res.status).toBe(403);
  });

  it("cannot impersonate a player using the public ID and reconnects with the private credential", async () => {
    const room = uniq("credentials");
    const a = await open(room);
    const credential = token();
    const first = await join(a, credential);
    const b = await open(room);
    b.send({ type: "join", playerId: first.you });
    expect((await b.error()).error).toBe("invalid join credential");
    // Even using the public digest (without its marker) as a credential
    // yields a different identity instead of reclaiming the host.
    const guest = await join(b, first.you.slice(1));
    expect(guest.you).not.toBe(first.you);
    expect(guest.view.youAreHost).toBe(false);
    a.ws.close();
    const reconnect = await open(room);
    const again = await join(reconnect, credential);
    expect(again.you).toBe(first.you);
    expect(again.view.youAreHost).toBe(true);
    expect(again.seats.length).toBe(2);
    reconnect.ws.close();
    b.ws.close();
  });

  it("prevents a connected socket from switching identities", async () => {
    const room = uniq("identity");
    const a = await open(room);
    const b = await open(room);
    const credential = token();
    await join(a, credential);
    await join(b);
    b.send({ type: "join", token: credential });
    expect((await b.error()).error).toBe("cannot change identity");
    a.ws.close();
    b.ws.close();
  });

  it("only lets the host reset after the game finishes", async () => {
    const room = uniq("reset");
    const a = await open(room);
    const b = await open(room);
    await join(a);
    await join(b);
    b.send({ type: "reset" });
    expect((await b.error()).error).toBe("only the host can reset");
    a.send({ type: "reset" });
    expect((await a.error()).error).toBe("game must be finished before reset");
    a.ws.close();
    b.ws.close();
  });

  it("limits the number of sockets in a room", async () => {
    const room = uniq("capacity");
    const sockets = [];
    try {
      for (let i = 0; i < 24; i++) sockets.push(await open(room));
      const res = await SELF.fetch(`https://game.test/ws/${room}`, {
        headers: { Upgrade: "websocket" },
      });
      expect(res.status).toBe(429);
    } finally {
      for (const s of sockets) s.ws.close();
    }
  });

  it("closes a socket that floods application messages", async () => {
    const a = await open(uniq("rate"));
    const closed = new Promise<number>(resolve => a.ws.addEventListener("close", event => resolve(event.code)));
    for (let i = 0; i < 81; i++) a.send({ type: "invalid" });
    expect(await closed).toBe(1008);
  });
});

// ── legacy rooms, idle expiry, storage isolation ─────────────────────────

/**
 * A room record as written before the token identity: occupied seats, no
 * protocol marker. Its seat ids can never be presented again, so the room must
 * refuse joins instead of seating a ghost spectator.
 */
const LEGACY_GAME = { status: "waiting", seats: ["pja1b2c3d4"], state: null, result: null };

async function seedRoom(room: string, game: unknown): Promise<void> {
  const stub = roomStub(room);
  await runInDurableObject(stub, async (_instance, state) => {
    await state.storage.put({ game, conns: {} });
  });
}

/** The test runtime types `env` loosely; the Worker's bindings are the real shape. */
function roomStub(room: string) {
  const bindings = env as unknown as { ROOMS: DurableObjectNamespace };
  return bindings.ROOMS.get(bindings.ROOMS.idFromName(room));
}

async function readRoom(room: string): Promise<{ game: any; alarm: number | null }> {
  const stub = roomStub(room);
  return runInDurableObject(stub, async (_instance, state) => ({
    game: ((await state.storage.get("game")) ?? null) as any,
    alarm: await state.storage.getAlarm(),
  }));
}

async function fireAlarmNow(room: string): Promise<void> {
  const stub = roomStub(room);
  await runInDurableObject(stub, async (_instance, state) => {
    await state.storage.setAlarm(Date.now());
  });
}

describe("legacy persisted rooms", () => {
  it("refuses a room with occupied seats and a null game state", async () => {
    const room = uniq("legacy-null");
    await seedRoom(room, LEGACY_GAME);

    const a = await open(room);
    a.send({ type: "join", token: token() });
    expect((await a.error()).error).toMatch(/older version/);

    // Game record unchanged; a retirement alarm is scheduled separately.
    const after = await readRoom(room);
    expect(after.game).toEqual(LEGACY_GAME);
    expect(after.alarm).not.toBeNull();
    a.ws.close();
  });

  it("refuses a legacy room that also carries old game state", async () => {
    const room = uniq("legacy-state");
    await seedRoom(room, { ...LEGACY_GAME, state: { phase: "auction", ids: ["L0", "L1"] } });

    const a = await open(room);
    a.send({ type: "join", token: token() });
    expect((await a.error()).error).toMatch(/older version/);
    a.ws.close();
  });

  it("refuses a room persisted with the previous protocol generation", async () => {
    const room = uniq("legacy-v2");
    await seedRoom(room, { status: "playing", seats: ["pja1b2c3d4"], state: null, result: null, protocol: 2 });

    const a = await open(room);
    a.send({ type: "join", token: token() });
    expect((await a.error()).error).toMatch(/older version/);
    a.ws.close();
  });

  it("refuses a room whose seats were written before seats were hashed", async () => {
    const room = uniq("legacy-rollback");
    await seedRoom(room, { status: "playing", seats: ["pja1b2c3d4", "pja1b2c3d5"], state: null, result: null });

    const a = await open(room);
    a.send({ type: "join", token: token() });
    expect((await a.error()).error).toMatch(/older version/);
    a.ws.close();
  });

  it("adopts an empty room and stamps the current protocol", async () => {
    const room = uniq("legacy-empty");
    await seedRoom(room, { status: "waiting", seats: [], state: null, result: null });
    const a = await open(room);
    const first = await join(a);
    expect(first.status).toBe("playing");

    const after = await readRoom(room);
    expect(after.game.protocol).toBe(3);
    expect(after.game.seats).toHaveLength(1);
    expect(after.game.lastActivity).toBeGreaterThan(0);
    a.ws.close();
    const b = await open(room);
    await join(b);
    expect((await readRoom(room)).game.protocol).toBe(3);
    b.ws.close();
  });

  it("rejects even a non-join action in a legacy room", async () => {
    const room = uniq("legacy-action");
    const a = await open(room);
    await join(a);
    // Simulate a surviving socket after the persisted record changes version.
    await runInDurableObject(roomStub(room), async (_instance, state) => {
      await state.storage.put("game", LEGACY_GAME);
    });
    a.send({ type: "reset" });
    expect((await a.error()).error).toMatch(/older version/);
    expect((await readRoom(room)).game).toEqual(LEGACY_GAME);
    a.ws.close();
    await scheduler.wait(50);
    expect((await readRoom(room)).game).toEqual(LEGACY_GAME);
  });

  it("accepts a current-protocol room that already has seats", async () => {
    const room = uniq("current-seats");
    await seedRoom(room, { status: "waiting", seats: ["pja1b2c3d4"], state: null, result: null, protocol: 3 });

    const a = await open(room);
    const first = await join(a);
    expect(first.seats.length).toBe(2);
    a.ws.close();
  });
});

describe("idle expiry", () => {
  it("schedules an idle alarm when the room is written", async () => {
    const room = uniq("alarm-schedule");
    const a = await open(room);
    await join(a);

    const { alarm } = await readRoom(room);
    expect(alarm).not.toBeNull();
    const ahead = (alarm ?? 0) - Date.now();
    expect(ahead).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(ahead).toBeLessThanOrEqual(24 * 60 * 60 * 1000 + 5_000);
    a.ws.close();
  });

  it("deletes an idle room when the alarm fires", async () => {
    const room = uniq("alarm-expire");
    await seedRoom(room, {
      status: "waiting",
      seats: ["pja1b2c3d4"],
      state: null,
      result: null,
      protocol: 3,
      lastActivity: Date.now() - 25 * 60 * 60 * 1000,
    });

    await fireAlarmNow(room);
    await scheduler.wait(700);

    const after = await readRoom(room);
    expect(after.game).toBeNull();
    expect(after.alarm).toBeNull();
  });

  it("keeps a room that still has a socket, however old its state", async () => {
    const room = uniq("alarm-live");
    await seedRoom(room, {
      status: "waiting",
      seats: ["pja1b2c3d4"],
      state: null,
      result: null,
      protocol: 3,
      lastActivity: Date.now() - 25 * 60 * 60 * 1000,
    });

    // A connected socket keeps the room alive even before it sends a join.
    const a = await open(room);
    await fireAlarmNow(room);
    await scheduler.wait(700);

    const after = await readRoom(room);
    expect(after.game).not.toBeNull();
    expect(after.alarm).not.toBeNull();
    a.ws.close();
  });
});

describe("storage isolation", () => {
  it("keeps two rooms' records independent", async () => {
    const roomA = uniq("iso-a");
    const roomB = uniq("iso-b");

    const a = await open(roomA);
    const seatA = await join(a);
    const b = await open(roomB);
    const seatB = await join(b);

    const left = await readRoom(roomA);
    const right = await readRoom(roomB);

    expect(left.game.seats).toHaveLength(1);
    expect(right.game.seats).toHaveLength(1);
    expect(left.game.seats[0]).not.toBe(right.game.seats[0]);
    expect(seatA.you).not.toBe(seatB.you);

    a.ws.close();
    b.ws.close();
  });

  it("reclaims the same seat on reconnect without adding one", async () => {
    const room = uniq("reconnect");
    const credential = token();

    const first = await open(room);
    const one = await join(first, credential);
    first.ws.close();
    await scheduler.wait(50);

    const second = await open(room);
    const two = await join(second, credential);

    expect(two.seats).toHaveLength(1);
    expect(two.you).toBe(one.you);
    second.ws.close();
  });
});

// ── turn timers, enforced by the room ───────────────────────────────────

type AnySocket = Awaited<ReturnType<typeof open>>;

/** Rewrite persisted fields without going through the game API. */
async function patchGame(room: string, patch: Record<string, unknown>): Promise<void> {
  const stub = roomStub(room);
  await runInDurableObject(stub, async (_instance, state) => {
    const game = ((await state.storage.get("game")) ?? {}) as Record<string, unknown>;
    await state.storage.put({ game: { ...game, ...patch } });
  });
}

async function startLocalGame(room: string, timerSec: number) {
  const credential = token();
  const a = await open(room);
  await join(a, credential);
  a.send({
    type: "action",
    action: { type: "start", mode: "local", names: ["A", "B"], budget: 20, rpp: 2, seed: 7, timerSec },
  });
  await a.next((f) => f.type === "state" && f.view?.phase === "auction", "auction");
  return { a, credential };
}

async function startOnlineGame(room: string, timerSec: number) {
  const a = await open(room);
  const b = await open(room);
  await join(a, token());
  await join(b, token());
  let mark = a.frames.length;
  a.send({ type: "action", action: { type: "register", name: "A" } });
  b.send({ type: "action", action: { type: "register", name: "B" } });
  await waitNew(a, mark, (f) => f.type === "state" && f.view?.entries?.length === 2, "registered");
  mark = a.frames.length;
  a.send({ type: "action", action: { type: "start", mode: "online", budget: 20, rpp: 2, seed: 11, timerSec } });
  await waitNew(a, mark, (f) => f.type === "state" && f.view?.phase === "auction", "started");
  return { a, b };
}

/**
 * Wait for a frame that arrived after `from`.
 *
 * `next()` scans the whole buffer, which is fine for one-shot assertions but
 * races badly when a scenario sends several actions: an old frame can satisfy
 * the predicate before the new state arrives. Every multi-step scenario here
 * marks the buffer first and searches only what is new.
 */
async function waitNew(socket: AnySocket, from: number, pred: (f: any) => boolean, label: string) {
  for (let attempt = 0; attempt < 300; attempt++) {
    for (let i = from; i < socket.frames.length; i++) {
      if (pred(socket.frames[i])) return socket.frames[i] as any;
    }
    await scheduler.wait(10);
  }
  throw new Error(`timeout waiting for ${label}`);
}

/** Both players pass, the lot resolves, the host advances. */
async function passLot(a: AnySocket, b: AnySocket): Promise<void> {
  const index = a.last.view.lot.index;
  const first = a.last.view.lot.turn === 0 ? a : b;
  const second = first === a ? b : a;

  let mark = a.frames.length;
  first.send({ type: "action", action: { type: "pass", turnId: a.last.view.turnId } });
  await waitNew(a, mark, (f) => f.type === "state" && f.view?.lot?.index === index && f.view.lot.out.length === 1, "first pass");

  mark = a.frames.length;
  second.send({ type: "action", action: { type: "pass", turnId: a.last.view.turnId } });
  await waitNew(a, mark, (f) => f.type === "state" && f.view?.lot?.index === index && f.view.lot.res !== null, "lot resolved");

  mark = a.frames.length;
  a.send({ type: "action", action: { type: "next" } });
  await waitNew(a, mark, (f) => f.type === "state" && (f.view?.phase !== "auction" || f.view?.lot?.index === index + 1), "next lot");
}

describe("turn timers", () => {
  it("arms a deadline on start and keeps it across a reconnect", async () => {
    const room = uniq("timer-arm");
    const { a, credential } = await startLocalGame(room, 15);

    const first = a.last.view.deadline as number;
    expect(first).toBeGreaterThan(Date.now() + 10_000);

    a.ws.close();
    await scheduler.wait(50);
    const again = await open(room);
    const frame = await join(again, credential);
    expect(frame.view.deadline).toBe(first);
    again.ws.close();
  });

  it("auto-passes the player whose deadline fires", async () => {
    const room = uniq("timer-expire");
    const { a } = await startLocalGame(room, 15);
    const turn = a.last.view.lot.turn as number;

    await patchGame(room, { turnEndsAt: Date.now() });
    await fireAlarmNow(room);
    await scheduler.wait(700);

    const { game } = await readRoom(room);
    expect(game.state.lot.out).toContain(turn);
    expect(game.turnEndsAt).toBeGreaterThan(Date.now());
    a.ws.close();
  });

  it("does not process the same expiry twice", async () => {
    const room = uniq("timer-double");
    const { a } = await startLocalGame(room, 15);

    await patchGame(room, { turnEndsAt: Date.now() });
    await fireAlarmNow(room);
    await scheduler.wait(600);
    const afterFirst = (await readRoom(room)).game.state;

    await fireAlarmNow(room);
    await scheduler.wait(600);
    const afterSecond = (await readRoom(room)).game.state;

    expect(afterSecond.lot.out).toEqual(afterFirst.lot.out);
    expect(afterSecond.lot.turn).toBe(afterFirst.lot.turn);
    a.ws.close();
  });

  it("rejects a turn action after the deadline and applies the pass", async () => {
    const room = uniq("timer-late");
    const { a } = await startLocalGame(room, 15);
    const turn = a.last.view.lot.turn as number;

    await patchGame(room, { turnEndsAt: Date.now() - 1_000 });
    a.send({ type: "action", action: { type: "bid", inc: 1 } });
    expect((await a.error()).error).toMatch(/время/);

    const { game } = await readRoom(room);
    expect(game.state.lot.out).toContain(turn);
    a.ws.close();
  });

  it("clears the deadline when a lot resolves", async () => {
    const room = uniq("timer-clear");
    const { a, b } = await startOnlineGame(room, 15);
    const index = a.last.view.lot.index;
    const first = a.last.view.lot.turn === 0 ? a : b;
    const second = first === a ? b : a;

    let mark = a.frames.length;
    first.send({ type: "action", action: { type: "pass", turnId: a.last.view.turnId } });
    await waitNew(a, mark, (f) => f.type === "state" && f.view?.lot?.index === index && f.view.lot.out.length === 1, "first pass");

    mark = a.frames.length;
    second.send({ type: "action", action: { type: "pass", turnId: a.last.view.turnId } });
    const resolved = await waitNew(
      a,
      mark,
      (f) => f.type === "state" && f.view?.lot?.index === index && f.view.lot.res !== null,
      "resolved",
    );
    expect(resolved.view.deadline).toBeNull();

    a.ws.close();
    b.ws.close();
  });

  it("arms nothing when the timer is disabled", async () => {
    const room = uniq("timer-off");
    const { a } = await startLocalGame(room, 0);
    expect(a.last.view.deadline).toBeNull();

    const { game } = await readRoom(room);
    expect(game.turnEndsAt).toBeNull();
    a.ws.close();
  });

  it("gives an online sealed round one doubled deadline and zeroes the rest", async () => {
    const room = uniq("timer-sealed");
    const { a, b } = await startOnlineGame(room, 10);

    await passLot(a, b); // lot 1
    await passLot(a, b); // lot 2

    const view = a.last.view;
    expect(view.lot.index).toBe(3);
    expect(view.lot.secret).toBe(true);
    const left = (view.deadline as number) - (view.serverNow as number);
    expect(left).toBeGreaterThan(17_000);
    expect(left).toBeLessThanOrEqual(20_000);

    const sp = view.lot.sp as number;
    expect(sp).toBe(2);

    const markA = a.frames.length;
    const markB = b.frames.length;
    a.send({ type: "action", action: { type: "seal", amount: sp + 1, turnId: view.turnId } });
    const partial = await waitNew(a, markA, f => f.view?.lot?.sealedCount === 1, "first sealed bid");
    const hidden = await waitNew(b, markB, f => f.view?.lot?.sealedCount === 1, "private sealed bid");
    expect(partial.view.deadline).toBe(view.deadline);
    expect(partial.view.turnId).toBe(view.turnId);
    expect(hidden.view.lot.sealed).toEqual([]);
    expect(hidden.view.lot.yourSeal).toBeNull();

    await patchGame(room, { turnEndsAt: Date.now() });
    await fireAlarmNow(room);
    await scheduler.wait(800);

    const { game } = await readRoom(room);
    expect(Object.values(game.state.lot.sealed).sort()).toEqual([0, sp + 1]);
    expect(game.state.lot.res).not.toBeNull();
    a.ws.close();
    b.ws.close();
  });

  it("resolves an online sealed tie by the round's turn order, not arrival order", async () => {
    const room = uniq("sealed-order");
    const { a, b } = await startOnlineGame(room, 10);
    await passLot(a, b);
    await passLot(a, b);

    const view = a.last.view;
    const turn0 = view.lot.turn0 as number;
    const sp = view.lot.sp as number;
    const inOrder = turn0 === 0 ? a : b;
    const outOfOrder = inOrder === a ? b : a;

    // The out-of-order player's bid arrives first, so arrival order and turn
    // order disagree. The lot must still go to the round's first player.
    const mark = a.frames.length;
    outOfOrder.send({ type: "action", action: { type: "seal", amount: sp + 1, turnId: view.turnId } });
    await waitNew(a, mark, f => f.view?.lot?.sealedCount === 1, "out-of-order seal");
    const mark2 = a.frames.length;
    inOrder.send({ type: "action", action: { type: "seal", amount: sp + 1, turnId: view.turnId } });
    const done = await waitNew(a, mark2, f => f.view?.lot?.res !== null, "tie resolved");
    expect(done.view.lot.res).toBe(turn0);

    a.ws.close();
    b.ws.close();
  });
});

describe("turn identity", () => {
  it("rejects a delayed local bid after an alarm advances to the next player", async () => {
    const room = uniq("stale-local");
    const { a } = await startLocalGame(room, 15);
    const oldId = a.last.view.turnId;
    expect(typeof oldId).toBe("string");
    const mark = a.frames.length;
    await patchGame(room, { turnEndsAt: Date.now() });
    await fireAlarmNow(room);
    const next = await waitNew(a, mark, f => f.view?.turnId && f.view.turnId !== oldId, "new turn");
    const before = (await readRoom(room)).game.state;
    a.send({ type: "action", action: { type: "bid", inc: 1, turnId: oldId } });
    expect((await a.error()).error).toMatch(/ход изменился/);
    expect((await readRoom(room)).game.state).toEqual(before);
    const changedAt = a.frames.length;
    a.send({ type: "action", action: { type: "pass", turnId: next.view.turnId } });
    await waitNew(a, changedAt, f => f.view?.lot && f.view.lot.res !== null, "current pass accepted");
    a.ws.close();
  });

  it("rejects unscoped moves and keeps the decision id across a reconnect", async () => {
    const room = uniq("turn-scope");
    const { a, credential } = await startLocalGame(room, 0);
    const id = a.last.view.turnId;
    a.send({ type: "action", action: { type: "bid", inc: 1 } });
    expect((await a.error()).error).toMatch(/ход изменился/);
    a.ws.close();
    const again = await open(room);
    const frame = await join(again, credential);
    expect(frame.view.turnId).toBe(id);
    expect(frame.view.deadline).toBeNull();
    again.ws.close();
  });
});

describe("retired timed rooms", () => {
  it("retires an older protocol alarm without rearming its expired turn or mutating storage", async () => {
    const room = uniq("retired-timed");
    const game = { status: "playing", seats: ["legacy"], state: { phase: "auction" },
      result: null, protocol: 2, lastActivity: Date.now() - 5000, turnEndsAt: Date.now() - 1000 };
    await seedRoom(room, game);
    await fireAlarmNow(room);
    await scheduler.wait(700);
    const after = await readRoom(room);
    expect(after.game).toEqual(game);
    expect(after.alarm).toBe(game.lastActivity + 24 * 60 * 60 * 1000);
  });
});

describe("testnet payments over authenticated WebSockets", () => {
  it("rejects forged payment actions, freezes eligibility, pays only confirmed guest, and guards reset", async () => {
    const room = uniq("pay");
    const a = await open(room), b = await open(room), c = await open(room);
    const aId = (await join(a)).you, bToken = token(), bId = (await join(b,bToken)).you;
    const cId = (await join(c)).you;
    const A="tm9ofD7kHR7AF8MsJomEzLqGcrLCBkD9gDj", B="tm9ty64b2UE2PWqVH1NN7hBmZr27U771NKY";
    const send = (x:typeof a, action:unknown) => { x.frames.length=0; x.send({type:"action",action}); };
    for(const [x,name] of [[a,"Host"],[b,"Guest"],[c,"Unpaid"]] as const) {
      send(x,{type:"register",name});
      await x.next(f=>f.view?.entries?.some((e:any)=>e.name===name),name);
    }
    send(b,{type:"pay_config",network:"testnet",address:B,buyIn:"0.01"});
    expect((await b.error()).error).toContain("host");
    send(a,{type:"pay_config",network:"testnet",address:"t1HxutHFt2Sejz7fs92wFVAbsFM7NDjsBG6",buyIn:"0.01"});
    expect((await a.error()).error).toContain("Testnet");
    send(a,{type:"pay_config",network:"testnet",address:A,buyIn:"0.01"});
    const ref=(await a.next(f=>f.view?.payment?.enabled,"testnet pot")).view.payment.ref;
    send(b,{type:"pay_address",ref,address:B});
    const request=(await b.next(f=>f.view?.payment?.request,"deposit request")).view.payment.request;
    expect(request.uri).toBe("zcash:"+A+"?amount=0.01");
    send(b,{type:"pay_claim",ref,confirm:true});
    await b.next(f=>f.view?.payment?.ownStatus==="claimed","claim");
    send(a,{type:"start",mode:"online",rpp:2,seed:2});
    expect((await a.error()).error).toContain("pending");
    send(b,{type:"pay_confirm",ref,player:bId,confirm:true});
    expect((await b.error()).error).toContain("host");
    send(a,{type:"pay_confirm",ref,player:bId,confirm:true});
    await a.next(f=>f.view?.payment?.status.some((m:any)=>m.id===bId&&m.status==="confirmed"),"host confirmation");
    b.ws.close();
    const reconnect=await open(room);
    expect((await join(reconnect,bToken)).view.payment.ownStatus).toBe("confirmed");
    send(a,{type:"start",mode:"online",rpp:2,seed:2,timerSec:0});
    await a.next(f=>f.view?.phase==="auction","auction");
    send(c,{type:"pay_address",ref,address:"t26e7rVrTSoaVcyx3BsbtTR9SWMdFai6pgZ"});
    expect((await c.error()).error).toBe("Payments are locked");
    send(a,{type:"end"});
    await a.next(f=>f.view?.phase==="voting","voting");
    // Host and guest vote for unpaid, unpaid votes for host: guest is best.
    for(const [x,target] of [[a,cId],[reconnect,cId],[c,aId]] as const) {
      const index=(await readRoom(room)).game.state.ids.indexOf(target);
      send(x,{type:"vote",target:index});
      await x.next(f=>f.view?.votes.mine===index,"vote");
    }
    const done=await a.next(f=>f.view?.phase==="done","done");
    expect(done.view.payment.settlement.uri).toBe("zcash:"+B+"?amount=0.019");
    const guestDone=await reconnect.next(f=>f.view?.phase==="done","guest done");
    expect(guestDone.view.payment.settlement.uri).toBeNull();
    a.frames.length=0;a.send({type:"reset"});
    expect((await a.error()).error).toContain("Report");
    send(a,{type:"pay_report",ref,confirm:true});
    await a.next(f=>f.view?.payment?.settlement?.reported,"reported");
    a.frames.length=0;a.send({type:"reset"});
    await a.next(f=>f.view?.phase==="lobby"&&f.view?.payment===null,"new free lobby");
    a.ws.close();reconnect.ws.close();c.ws.close();
  });
});

describe("phase 9 payment cancellation and isolation regression",()=>{
  it("preserves private addresses, refuses stale session refs, and cancels without fee or self-refund",async()=>{
    const room=uniq("refund"),otherRoom=uniq("isolated-payment");
    const host=await open(room),guest=await open(room),other=await open(otherRoom);
    const A="tm9ofD7kHR7AF8MsJomEzLqGcrLCBkD9gDj",B="tm9ty64b2UE2PWqVH1NN7hBmZr27U771NKY";
    const hostToken=token(),guestToken=token();
    const hostId=(await join(host,hostToken)).you, guestId=(await join(guest,guestToken)).you;
    await join(other);
    const act=(socket:typeof host,action:unknown)=>{socket.frames.length=0;socket.send({type:"action",action});};
    try{
      act(host,{type:"register",name:"Host"});
      await host.next(f=>f.view?.entries?.some((e:any)=>e.id===hostId),"host registered");
      act(guest,{type:"register",name:"Guest"});
      await guest.next(f=>f.view?.entries?.some((e:any)=>e.id===guestId),"guest registered");
      act(host,{type:"pay_config",network:"testnet",address:A,buyIn:"0.00000001"});
      const ref=(await host.next(f=>f.view?.payment?.enabled,"pot")).view.payment.ref;
      act(guest,{type:"pay_address",ref,address:B});
      await guest.next(f=>f.view?.payment?.ownAddress===B,"address");
      act(guest,{type:"pay_claim",ref:"obsolete",confirm:true});
      expect((await guest.error()).error).toContain("session changed");
      act(guest,{type:"pay_claim",ref,confirm:true});
      await guest.next(f=>f.view?.payment?.ownStatus==="claimed","claim");
      act(host,{type:"pay_cancel",ref,confirm:true});
      expect((await host.error()).error).toContain("pending");
      act(host,{type:"pay_reject",ref,player:guestId,confirm:true});
      await guest.next(f=>f.view?.payment?.ownStatus==="rejected","rejected");
      act(guest,{type:"pay_address",ref,address:A});
      expect((await guest.error()).error).toContain("locked");
      act(guest,{type:"pay_claim",ref,confirm:true});
      await guest.next(f=>f.view?.payment?.ownStatus==="claimed","retry claim");
      act(host,{type:"pay_confirm",ref,player:guestId,confirm:true});
      await guest.next(f=>f.view?.payment?.ownStatus==="confirmed","confirmed");
      act(host,{type:"pay_cancel",ref,confirm:true});
      const stopped=await host.next(f=>f.view?.payment?.settlement?.kind==="refund","refund");
      expect(stopped.view.payment.settlement).toMatchObject({pot:"0.00000001",fee:"0",uri:"zcash:"+B+"?amount=0.00000001",reported:false});
      expect(stopped.view.payment.settlement.awards).toHaveLength(1);
      const guestView=await guest.next(f=>f.view?.payment?.settlement?.kind==="refund","guest refund");
      expect(guestView.view.payment.settlement).toMatchObject({uri:null,transfers:[]});
      expect(JSON.stringify(guestView)).not.toContain(hostToken);
      expect(JSON.stringify(stopped)).not.toContain(guestToken);
      expect(JSON.stringify((await readRoom(room)).game)).not.toContain(hostToken);
      expect(JSON.stringify((await readRoom(room)).game)).not.toContain(guestToken);
      expect((await readRoom(otherRoom)).game.payment).toBeUndefined();
      act(other,{type:"pay_report",ref,confirm:true});
      expect((await other.error()).error).toContain("No testnet pot");
      act(host,{type:"start",mode:"online",rpp:2,seed:1});
      expect((await host.error()).error).toContain("closed");
      act(guest,{type:"pay_report",ref,confirm:true});
      expect((await guest.error()).error).toContain("host");
      act(host,{type:"pay_report",ref,confirm:true});
      await host.next(f=>f.view?.payment?.settlement?.reported===true,"manual report");
      act(host,{type:"pay_report",ref,confirm:true});
      expect((await host.error()).error).toContain("No outstanding");
    }finally{host.ws.close();guest.ws.close();other.ws.close();}
  });
});
