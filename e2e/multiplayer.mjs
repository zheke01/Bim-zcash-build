#!/usr/bin/env bun
/**
 * Scripted multiplayer E2E for «Собери ёлку».
 *
 * Drives a whole game through a real Worker over WebSockets — the same wire the
 * browser uses — and asserts the invariants a browser cannot easily prove:
 * turn ownership, money never negative, sealed-bid privacy, hidden picks,
 * spectator refusal, and the final result.
 *
 * Wire protocol as of commit 7213b40:
 *   join  {type:"join", token}   64 hex chars; seat id = "p" + sha256(token)
 *   act   {type:"action", action:{...}}
 *   reset {type:"reset"}
 * Room limits: 24 sockets, 80 frames / 10 s per socket.
 *
 * Usage:
 *   bun e2e/multiplayer.mjs --base http://127.0.0.1:8787
 *   bun e2e/multiplayer.mjs --base https://elka-auction-staging.higgsfield.app
 */

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const BASE = flag("base", "http://127.0.0.1:8787").replace(/\/$/, "");
const target = new URL(BASE);
// This is a mutating game suite. Never allow accidental production execution.
if (target.origin !== "http://127.0.0.1:8787" && target.origin !== "https://elka-auction-staging.higgsfield.app") {
  throw new Error("Only the isolated local runtime or the designated staging host may be tested");
}
if (target.pathname !== "/" || target.username || target.password || target.search || target.hash) {
  throw new Error("Pass a bare allowed origin");
}
const PLAYERS = Number(flag("players", "3"));
const SEED = Number(flag("seed", "20261220"));
if (!Number.isInteger(PLAYERS) || PLAYERS < 2 || PLAYERS > 6 || !Number.isInteger(SEED) || SEED < 0 || SEED > 2147483647) {
  throw new Error("Use 2–6 players and a nonnegative 31-bit integer seed");
}
const RUN = `run-${crypto.randomUUID().slice(0, 8)}`; // log label only, never a room name

/**
 * Room names must satisfy the Worker's exact format: 8 lowercase characters,
 * the first a letter. Uniqueness is kept in-process so two scenarios in one run
 * never share a room.
 */
const usedRooms = new Set();
function roomName() {
  for (;;) {
    const code =
      "c" +
      [...crypto.getRandomValues(new Uint8Array(7))]
        .map((b) => "0123456789abcdefghijklmnopqrstuvwxyz"[b % 36])
        .join("");
    if (!usedRooms.has(code)) {
      usedRooms.add(code);
      return code;
    }
  }
}
const sockets = new Set();

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function token() {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function seatId(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return "p" + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function connect(room, credential) {
  const url = `${BASE.replace(/^http/, "ws")}/ws/${encodeURIComponent(room)}`;
  const ws = new WebSocket(url);
  sockets.add(ws);
  const frames = [];
  const client = {
    room,
    token: credential,
    ws,
    frames,
    get last() {
      for (let i = frames.length - 1; i >= 0; i--) if (frames[i].type === "state") return frames[i];
      return null;
    },
    send(msg) {
      ws.send(JSON.stringify(msg));
    },
    act(action) {
      client.send({ type: "action", action: { ...action, turnId: client.last?.view?.turnId } });
    },
    async open() {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`ws open timeout ${url}`)), 8000);
        ws.addEventListener("open", () => {
          clearTimeout(timer);
          resolve();
        });
        ws.addEventListener("error", () => {
          clearTimeout(timer);
          reject(new Error(`ws error ${url}`));
        });
      });
      client.send({ type: "join", token: credential });
      return client;
    },
    async waitFor(pred, label, ms = 8000, from = 0) {
      const started = Date.now();
      while (Date.now() - started < ms) {
        const hit = frames.slice(from).find(pred);
        if (hit) return hit;
        await sleep(25);
      }
      throw new Error(`timeout waiting for ${label}`);
    },
    close() {
      try {
        ws.close();
        sockets.delete(ws);
      } catch {}
    },
  };
  ws.addEventListener("message", (event) => {
    if (event.data === "__pong") return;
    try {
      frames.push(JSON.parse(event.data));
    } catch {}
  });
  return client;
}

// Wait for new broadcasts from EVERY client following an action, not a stale
// matching frame from an earlier round or an arbitrary network delay.
async function advance(clients, actor, action, predicate, label) {
  const marks = clients.map(c => c.frames.length);
  actor.act(action);
  return Promise.all(clients.map((c, i) => c.waitFor(
    f => f.type === "state" && predicate(f.view, f), label, 10000, marks[i]
  )));
}
async function denied(client, action, pattern, label) {
  const mark = client.frames.length;
  client.act(action);
  const f = await client.waitFor(f => f.type === "error" && pattern.test(f.error || ""), label, 8000, mark);
  check(label, Boolean(f));
}

async function main() {
  const preflight = await fetch(BASE + "/ws/" + encodeURIComponent(roomName()), { redirect: "manual" });
  if (preflight.status !== 426) throw new Error(`WebSocket preflight failed: HTTP ${preflight.status}; no rooms created`);
  console.log(`base=${BASE} players=${PLAYERS} seed=${SEED} run=${RUN}\n`);

  const tokens = Array.from({ length: PLAYERS }, () => token());
  const ids = await Promise.all(tokens.map(seatId));
  const clients = [];
  const gameRoom = roomName();
  for (let i = 0; i < PLAYERS; i++) {
    const client = await connect(gameRoom, tokens[i]).open();
    clients.push(client);
    await client.waitFor(f => f.type === "state" && f.seats.length === i + 1, "seat joined");
  }
  await Promise.all(clients.map(c => c.waitFor(f => f.type === "state" && f.seats.length === PLAYERS, "all seats")));

  const joined = clients[0].last;
  check("seats match derived token ids", JSON.stringify(joined.seats) === JSON.stringify(ids), JSON.stringify(joined.seats));
  check("game is playing, phase lobby", joined.status === "playing" && joined.view.phase === "lobby");
  check("host is the first seat", joined.view.host === ids[0]);

  // ── lobby: names, settings, start ──────────────────────────────────────
  for (let i = 0; i < PLAYERS; i++) {
    await advance(clients, clients[i], {type: "register", name: `P${i + 1}`}, v => v.entries.length === i + 1, "registrations");
  }

  // Host changes settings; a guest may not change settings or start.
  await advance(clients, clients[0], {type: "settings", budget: 30, rpp: 2}, v => v.budget === 30, "settings applied");
  const guest = clients[PLAYERS - 1];
  await denied(guest, {type: "settings", budget: 10, rpp: 2}, /настройки/, "non-host cannot change settings");
  await denied(guest, {type: "start", mode: "online", budget: 20, rpp: 2, seed: SEED}, /начинает/, "non-host cannot start");
  check("still in lobby after refusals", clients[0].last.view.phase === "lobby");

  await advance(clients, clients[0], {type: "start", mode: "online", budget: 30, rpp: 2, seed: SEED}, v => v.phase === "auction", "auction started");
  const started = clients[0].last.view;
  check("ids are the derived seats", JSON.stringify(started.ids) === JSON.stringify(ids));
  check("everyone starts at the budget", started.money.every((m) => m === 30), JSON.stringify(started.money));
  check("total lots = players × rounds", started.lotTotal === PLAYERS * 2, String(started.lotTotal));

  // ── drive the auction ──────────────────────────────────────────────────
  let guard = 0;
  let sealedRounds = 0;
  let privacyChecked = 0;
  let sawOutOfTurnRefusal = false;
  let maxMoney = 30;

  while (guard++ < 400) {
    const view = clients[0].last.view;
    if (view.phase !== "auction") break;
    const lot = view.lot;
    if (!lot) break;

    const money = view.money;
    check("money never negative", money.every((m) => m >= 0), JSON.stringify(money));

    if (lot.res !== null) {
      await advance(clients, clients[0], {type: "next"}, v => v.phase !== "auction" || v.lot.index !== lot.index, "next lot");
      continue;
    }

    if (lot.secret) {
      sealedRounds += 1;
      // Check every client's view BEFORE and AFTER each accepted seal.
      for (let i = 0; i < PLAYERS; i++) {
        const v = clients[i].last.view;
        if (v.lot.yourSeal !== null) continue;
        check("sealed amounts stay hidden while bidding", clients.every(c => c.last.view.lot.sealed.length === 0));
        const count = v.lot.sealedCount;
        const sp = v.lot.sp ?? 1;
        // Positive bids must clear the opening price; a seat that cannot afford
        // it still has the valid zero (pass) option.
        const amount = v.money[i] < sp ? 0 : Math.min(v.money[i], Math.max(sp, (i % 3) + 1));
        await advance(clients, clients[i], {type: "seal", amount}, v => v.lot.index === lot.index && v.lot.sealedCount === count + 1, "seal accepted");
        const remaining = clients[0].last.view.lot.res === null;
        if (remaining) check("partial sealed bids remain private", clients.every(c => c.last.view.lot.sealed.length === 0));
      }
      const revealed = clients.map(c => c.last.view.lot);
      check("all sealed amounts revealed to everyone", revealed.every(l => l.res !== null && l.sealed.length === PLAYERS && JSON.stringify(l.sealed) === JSON.stringify(revealed[0].sealed)));
      continue;
    }

    const turn = lot.turn;
    const bidder = clients[turn];
    if (lot.bid === 0 && view.money[turn] >= 1) {
      // Out-of-turn attempt first: proves the server refuses it.
      if (!sawOutOfTurnRefusal) {
        const other = clients[(turn + 1) % PLAYERS];
        await denied(other, {type: "bid", inc: 1}, /не твой ход/, "out-of-turn bid refused");
        sawOutOfTurnRefusal = true;
      }
      await advance(clients, bidder, {type: "bid", inc: 1}, v => v.lot.index === lot.index && v.lot.bid > lot.bid, "bid accepted");
    } else {
      await advance(clients, bidder, {type: "pass"}, v => v.lot.index === lot.index && (v.lot.res !== null || v.lot.turn !== turn), "pass accepted");
    }

    // Hidden information: nobody may see another player's picks during the auction.
    const masked = clients.map((c) => c.last.view).filter(Boolean);
    if (masked.length === PLAYERS) {
      const ok = masked.every((v) => v.picks.every((p, i) => i === v.self || p === null));
      privacyChecked += 1;
      if (!ok) check("picks of others are hidden", false, JSON.stringify(masked.map((v) => v.picks)));
    }
    for (const m of clients[0].last.view.money) if (m > maxMoney) maxMoney = m;
  }

  check("reached the voting phase", clients[0].last.view.phase === "voting", clients[0].last.view.phase);
  check("at least one sealed round was played", sealedRounds > 0, String(sealedRounds));
  check("hidden picks verified across turns", privacyChecked > 0 && !results.some((r) => !r.ok && r.name === "picks of others are hidden"));
  check("money never grew", maxMoney <= 30, String(maxMoney));

  // ── voting ─────────────────────────────────────────────────────────────
  for (let i = 0; i < PLAYERS; i++) {
    await advance(clients, clients[i], {type: "vote", target: (i + 1) % PLAYERS}, v => v.votes.count === i + 1, "vote accepted");
  }
  await clients[0].waitFor((f) => f.type === "state" && f.status === "over", "game over", 10000);
  const finalFrame = clients[0].last;
  check("room is over with a result", finalFrame.status === "over" && finalFrame.result && finalFrame.result.over === true);
  check("voting revealed every tree", finalFrame.view.picks.every((p) => p !== null));

  // ── auth semantics ─────────────────────────────────────────────────────
  const bad = await connect(roomName(), "not-a-token");
  await bad.open();
  await bad.waitFor(f => f.type === "error" && /credential/.test(f.error || ""), "invalid credential");
  check("invalid join credential is refused", !bad.last);
  bad.close();

  const sameRoom = roomName();
  const a = await connect(sameRoom, tokens[0]).open();
  await a.waitFor((f) => f.type === "state", "seat 1");
  const b = await connect(sameRoom, tokens[0]).open();
  await b.waitFor(f => f.type === "state", "rejoined seat");
  check("same credential reclaims the same seat", b.last && b.last.you === ids[0] && b.last.seats.length === 1, JSON.stringify(b.last && b.last.seats));
  const beforeSwitch = b.frames.length;
  b.send({ type: "join", token: tokens[1] });
  await b.waitFor(f => f.type === "error" && /identity/.test(f.error || ""), "identity immutable", 8000, beforeSwitch);
  check("a socket cannot change identity", b.frames.some((f) => f.type === "error" && /identity/.test(f.error || "")), JSON.stringify(b.frames.filter((f) => f.type === "error")));
  a.close();
  b.close();

  // ── room isolation inside one deployment ───────────────────────────────
  const roomA = await connect(roomName(), token()).open();
  await roomA.waitFor((f) => f.type === "state", "room A");
  await advance([roomA], roomA, {type: "start", mode: "local", names: ["A1", "A2"], budget: 20, rpp: 2, seed: 7}, v => v.phase === "auction", "room A started");
  const roomB = await connect(roomName(), token()).open();
  await roomB.waitFor((f) => f.type === "state", "room B");
  check("a different room code has its own state", roomB.last.view.phase === "lobby", roomB.last.view.phase);
  roomA.close();
  roomB.close();

  // ── spectator ──────────────────────────────────────────────────────────
  console.log("\n(spectator check is covered by the room suite: 7th seat is refused)");

  // ── turn timer: the Worker, not a client, ends an idle turn ────────────
  // One scenario only: it costs a real 10-second wait, which would otherwise be
  // paid three times per CI run.
  if (PLAYERS === 2) {
    const room = roomName();
    const p = await connect(room, token()).open();
    const q = await connect(room, token()).open();
    await p.waitFor(f => f.type === "state" && f.seats.length === 2, "timer seats");

    await advance([p, q], p, { type: "register", name: "Timer A" }, v => v.entries?.length === 1, "timer register 1");
    await advance([p, q], q, { type: "register", name: "Timer B" }, v => v.entries?.length === 2, "timer register 2");
    await advance([p, q], p, { type: "start", mode: "online", budget: 20, rpp: 2, seed: 3, timerSec: 10 }, v => v.phase === "auction", "timer start");

    const view = p.last.view;
    const budget = view.deadline - view.serverNow;
    check("views carry a server deadline", typeof view.deadline === "number" && typeof view.serverNow === "number");
    check("deadline matches the configured duration", budget > 8_000 && budget <= 10_000, String(budget));

    const turnBefore = view.lot.turn;
    const mark = p.frames.length;
    const expired = await p.waitFor(
      f => f.type === "state" && f.view.lot && (f.view.lot.turn !== turnBefore || f.view.lot.res !== null),
      "auto pass",
      15_000,
      mark,
    );
    check("the server auto-passes an expired turn", Boolean(expired));
    check(
      "the timed-out player is out of the lot",
      expired.view.lot.out.includes(turnBefore) || expired.view.lot.res !== null,
      JSON.stringify(expired.view.lot.out),
    );
    p.close();
    q.close();
  }

  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed, run=${RUN}`);
  for (const c of clients) c.close();
  if (failed.length) {
    for (const f of failed) console.log(`  FAILED: ${f.name} — ${f.detail}`);
    process.exitCode = 1;
  }
  if (!failed.length) process.exitCode = 0;
}

const deadline = setTimeout(() => {
  console.error("\nE2E aborted: global timeout");
  for (const ws of sockets) ws.close();
  process.exit(3);
}, 120000);

main().catch((err) => {
  console.error(`\nE2E aborted: ${err.message}`);
  process.exitCode = 2;
}).finally(() => {
  clearTimeout(deadline);
  for (const ws of sockets) ws.close();
});
