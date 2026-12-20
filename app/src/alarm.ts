/**
 * Alarm scheduling for one room.
 *
 * A Durable Object has exactly ONE alarm slot, and it has to serve deadlines
 * that belong to different concerns:
 *
 *   - the idle TTL: an empty room is deleted 24 h after its last activity;
 *   - the turn deadline (landing in the timer PR): the room wakes to auto-pass
 *     a player who ran out of time.
 *
 * Everything here is pure. The room reads the clock and owns storage; these
 * functions only decide *what* to schedule, which makes the arithmetic testable
 * without a runtime and keeps the two deadlines from fighting over the slot.
 */

export const SECOND_MS = 1_000;
export const HOUR_MS = 60 * 60 * SECOND_MS;
export const DAY_MS = 24 * HOUR_MS;

/** A room with no sockets is deleted 24 h after its last activity. */
export const IDLE_TTL_MS = DAY_MS;

/**
 * Re-arm only when the deadline moves by more than this. Without it, every
 * saved message would rewrite the alarm row; an hour of slack costs nothing and
 * keeps a long game from writing storage on every bid.
 */
export const ALARM_RESCHEDULE_SLACK_MS = HOUR_MS;

export interface Deadlines {
  /** When the current turn expires; null or absent while no timer runs. */
  turnEndsAt?: number | null;
  /** When the room becomes eligible for idle deletion. */
  idleAt?: number | null;
}

/** The next moment the room must wake, or null when nothing is scheduled. */
export function nextAlarmAt(deadlines: Deadlines): number | null {
  const candidates = [deadlines.turnEndsAt, deadlines.idleAt].filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
  return candidates.length > 0 ? Math.min(...candidates) : null;
}

/** The moment a room last touched at `lastActivity` becomes idle-expired. */
export function idleDeadline(lastActivity: number, ttl: number = IDLE_TTL_MS): number {
  return lastActivity + ttl;
}

/**
 * Should the alarm delete this room? Only an empty room may be deleted; a room
 * with a live socket is never expired, however long it has been quiet.
 */
export function shouldExpireIdle(
  input: { lastActivity: number; ttl?: number; connected: number },
  now: number,
): boolean {
  if (input.connected > 0) return false;
  return now >= idleDeadline(input.lastActivity, input.ttl ?? IDLE_TTL_MS);
}

/** Earlier deadlines must be exact; slack applies only to postponements. */
export function shouldReschedule(
  current: number | null,
  candidate: number | null,
  slack: number = ALARM_RESCHEDULE_SLACK_MS,
): boolean {
  if (candidate === null) return false;
  if (current === null) return true;
  // An earlier deadline must never be delayed (turn expiry can be seconds away).
  return candidate < current || candidate - current > slack;
}
