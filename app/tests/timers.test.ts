/**
 * Turn-timer arithmetic and the expiry decision.
 *
 * The room reads the clock; these functions decide what to arm and what to apply
 * when a deadline passes, which is exactly the part that has to be provably
 * right without a runtime.
 */

import { describe, expect, it } from "vitest";

import {
  DEFAULT_TIMER_SEC,
  TIMER_OPTIONS,
  armDeadline,
  durationMs,
  expiryActions,
  isTurnDue,
  normalizeTimerSec,
  timerSecOf,
  turnKey,
  type TimerState,
} from "../src/timers";

function state(overrides: Partial<TimerState> = {}): TimerState {
  return {
    phase: "auction",
    mode: "online",
    timerSec: 15,
    ids: ["a", "b"],
    host: "a",
    lot: { secret: false, turn: 0, res: null },
    ...overrides,
  };
}

describe("settings", () => {
  it("accepts only the offered durations", () => {
    expect(TIMER_OPTIONS).toEqual([0, 10, 15, 20, 30]);
    for (const value of TIMER_OPTIONS) expect(normalizeTimerSec(value)).toBe(value);
    for (const bad of [5, 60, -1, 15.5, "15", null, undefined, NaN]) {
      expect(normalizeTimerSec(bad)).toBe(DEFAULT_TIMER_SEC);
    }
    expect(DEFAULT_TIMER_SEC).toBe(15);
  });

  it("doubles the duration for a sealed round", () => {
    expect(durationMs(state({ timerSec: 10 }))).toBe(10_000);
    expect(durationMs(state({ timerSec: 10, lot: { secret: true, turn: 0, res: null } }))).toBe(20_000);
    expect(durationMs(state({ timerSec: 0 }))).toBe(0);
  });

  it("falls back to the default when state carries a bad value", () => {
    expect(timerSecOf(state({ timerSec: 99 }))).toBe(DEFAULT_TIMER_SEC);
  });
});

describe("decision points", () => {
  it("changes when the turn changes and when a lot resolves", () => {
    const a = state({ lot: { secret: false, turn: 0, res: null } });
    const b = state({ lot: { secret: false, turn: 1, res: null } });
    const done = state({ lot: { secret: false, turn: 1, res: 0 } });
    expect(turnKey(a)).not.toBe(turnKey(b));
    expect(turnKey(done)).toContain("resolved");
  });

  it("keeps one shared key across online sealed submissions", () => {
    const first = state({ lot: { secret: true, turn: 0, res: null, sealed: {} } });
    const second = state({ lot: { secret: true, turn: 0, res: null, sealed: { 0: 5 } } });
    expect(turnKey(first)).toBe(turnKey(second));
  });

  it("moves the key per sealer in the one-device mode", () => {
    const local = (sealed: Record<string, number>) =>
      state({ mode: "local", lot: { secret: true, turn: 0, res: null, sealed } });
    expect(turnKey(local({}))).not.toBe(turnKey(local({ 0: 5 })));
  });

  it("is stable outside the auction", () => {
    expect(turnKey(state({ phase: "voting", lot: null }))).toContain("voting");
  });
});

describe("arming", () => {
  it("arms the full duration when the decision point moves", () => {
    const now = 1_000_000;
    expect(
      armDeadline({ state: state({ timerSec: 20 }), previousKey: "turn:0", currentDeadline: null, now }),
    ).toBe(now + 20_000);
  });

  it("keeps a running deadline when the decision point did not move", () => {
    const now = 1_000_000;
    const running = now + 5_000;
    expect(
      armDeadline({ state: state(), previousKey: turnKey(state()), currentDeadline: running, now }),
    ).toBe(running);
  });

  it("re-arms when the key moved even if a deadline exists", () => {
    const now = 1_000_000;
    const moved = state({ lot: { secret: false, turn: 1, res: null } });
    expect(armDeadline({ state: moved, previousKey: "turn:0", currentDeadline: now + 1, now })).toBe(now + 15_000);
  });

  it("clears outside the auction, on a resolved lot, or with the timer off", () => {
    const now = 1_000_000;
    expect(armDeadline({ state: state({ phase: "voting", lot: null }), previousKey: "x", currentDeadline: 5, now })).toBeNull();
    expect(
      armDeadline({
        state: state({ lot: { secret: false, turn: 0, res: 1 } }),
        previousKey: "x",
        currentDeadline: 5,
        now,
      }),
    ).toBeNull();
    expect(armDeadline({ state: state({ timerSec: 0 }), previousKey: "x", currentDeadline: 5, now })).toBeNull();
  });

  it("reports due only at or after the deadline", () => {
    expect(isTurnDue(null, 1_000)).toBe(false);
    expect(isTurnDue(1_000, 999)).toBe(false);
    expect(isTurnDue(1_000, 1_000)).toBe(true);
  });
});

describe("expiry actions", () => {
  it("passes the player whose turn it is", () => {
    expect(expiryActions(state({ lot: { secret: false, turn: 1, res: null } }))).toEqual([
      { playerId: "b", action: { type: "pass" } },
    ]);
  });

  it("submits zero for every unsealed seat online", () => {
    const sealed = state({ lot: { secret: true, turn: 0, res: null, sealed: { 0: 4 } } });
    expect(expiryActions(sealed)).toEqual([{ playerId: "b", action: { type: "seal", amount: 0 } }]);
  });

  it("asks the device owner for the next sealer in one-device mode", () => {
    const local = state({
      mode: "local",
      host: "a",
      ids: ["x", "y"],
      lot: { secret: true, turn: 0, res: null, sealed: {} },
    });
    expect(expiryActions(local)).toEqual([{ playerId: "a", action: { type: "seal", voter: 0, amount: 0 } }]);
  });

  it("does nothing on a resolved lot or outside the auction", () => {
    expect(expiryActions(state({ lot: { secret: false, turn: 0, res: 0 } }))).toEqual([]);
    expect(expiryActions(state({ phase: "voting", lot: null }))).toEqual([]);
  });
});
