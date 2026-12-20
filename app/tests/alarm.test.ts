/**
 * Alarm arithmetic.
 *
 * A Durable Object has one alarm slot and two deadlines competing for it: the
 * 24 h idle TTL and, soon, the turn timer. These functions are pure so the
 * decision of *what to schedule* can be tested without a runtime; the room tests
 * cover the storage effects.
 */

import { describe, expect, it } from "vitest";

import {
  ALARM_RESCHEDULE_SLACK_MS,
  DAY_MS,
  HOUR_MS,
  IDLE_TTL_MS,
  idleDeadline,
  nextAlarmAt,
  shouldExpireIdle,
  shouldReschedule,
} from "../src/alarm";

describe("nextAlarmAt", () => {
  it("is the earlier of the two deadlines", () => {
    expect(nextAlarmAt({ turnEndsAt: 2_000, idleAt: 5_000 })).toBe(2_000);
    expect(nextAlarmAt({ turnEndsAt: 5_000, idleAt: 2_000 })).toBe(2_000);
  });

  it("ignores missing deadlines", () => {
    expect(nextAlarmAt({ turnEndsAt: null, idleAt: 5_000 })).toBe(5_000);
    expect(nextAlarmAt({ turnEndsAt: 2_000, idleAt: null })).toBe(2_000);
    expect(nextAlarmAt({})).toBeNull();
  });

  it("is null when nothing is scheduled", () => {
    expect(nextAlarmAt({ turnEndsAt: null, idleAt: null })).toBeNull();
  });

  it("ignores values that are not finite numbers", () => {
    expect(nextAlarmAt({ turnEndsAt: Number.NaN, idleAt: 7 })).toBe(7);
    expect(nextAlarmAt({ turnEndsAt: Number.POSITIVE_INFINITY, idleAt: 7 })).toBe(7);
  });
});

describe("idle expiry", () => {
  it("defaults to a 24 hour TTL", () => {
    expect(IDLE_TTL_MS).toBe(DAY_MS);
    expect(HOUR_MS * 24).toBe(DAY_MS);
    expect(idleDeadline(1_000)).toBe(1_000 + DAY_MS);
  });

  it("accepts a shorter TTL when one is given", () => {
    expect(idleDeadline(1_000, 500)).toBe(1_500);
  });

  it("expires only at or after the deadline", () => {
    const input = { lastActivity: 0, connected: 0 };
    expect(shouldExpireIdle(input, DAY_MS - 1)).toBe(false);
    expect(shouldExpireIdle(input, DAY_MS)).toBe(true);
    expect(shouldExpireIdle(input, DAY_MS + 1)).toBe(true);
  });

  it("never expires a room that still has a socket", () => {
    const ancient = { lastActivity: 0, connected: 1 };
    expect(shouldExpireIdle(ancient, Date.now() + DAY_MS * 100)).toBe(false);
  });

  it("treats a never-written record as expired", () => {
    // freshGame() starts at lastActivity 0; nothing can reach the alarm without
    // a save, and a save stamps the clock, so this only guards the default.
    expect(shouldExpireIdle({ lastActivity: 0, connected: 0 }, Date.now())).toBe(true);
  });
});

describe("rescheduling", () => {
  it("always writes when no alarm exists", () => {
    expect(shouldReschedule(null, 1_000)).toBe(true);
  });

  it("never writes a null candidate", () => {
    expect(shouldReschedule(1_000, null)).toBe(false);
  });

  it("leaves a deadline alone while it moves within the slack", () => {
    expect(shouldReschedule(1_000, 1_000 + ALARM_RESCHEDULE_SLACK_MS)).toBe(false);
    expect(shouldReschedule(1_000, 1_000 + 1_000)).toBe(false);
  });

  it("rewrites when the deadline moves further than the slack", () => {
    expect(shouldReschedule(1_000, 1_000 + ALARM_RESCHEDULE_SLACK_MS + 1)).toBe(true);
    expect(shouldReschedule(10 * HOUR_MS, 1_000)).toBe(true);
    expect(shouldReschedule(10_000, 9_999)).toBe(true);
    expect(shouldReschedule(10_000, 10_001, 0)).toBe(true);
  });
});
