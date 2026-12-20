/**
 * Turn timers.
 *
 * `logic.js` stays deterministic: it never reads a clock. The configured
 * duration lives in game state (a number the host chose), while the absolute
 * deadline lives in the Durable Object, next to the alarm that enforces it.
 *
 * Everything here is pure so the arithmetic and the expiry decision are testable
 * without a runtime; the room reads `Date.now()` and performs the writes.
 */

/** What a host may choose. `0` means no timer. */
export const TIMER_OPTIONS = [0, 10, 15, 20, 30] as const;
export const DEFAULT_TIMER_SEC = 15;

export interface TimerState {
  phase: string;
  mode: string | null;
  timerSec?: number;
  ids: string[];
  host: string | null;
  lot: {
    secret?: boolean;
    turn: number;
    res: number | null;
    sealed?: Record<string, number>;
    order?: number[];
  } | null;
}

/** Accept only the configured options; anything else falls back to the default. */
export function normalizeTimerSec(value: unknown): number {
  return typeof value === "number" && (TIMER_OPTIONS as readonly number[]).includes(value)
    ? value
    : DEFAULT_TIMER_SEC;
}

export function timerSecOf(state: TimerState): number {
  return normalizeTimerSec(state.timerSec);
}

/** Sealed rounds get double time; everything else gets the configured duration. */
export function durationMs(state: TimerState): number {
  const base = timerSecOf(state) * 1000;
  return state.lot?.secret ? base * 2 : base;
}

/**
 * Identity of the current decision point.
 *
 * A change means "somebody new must act", which is exactly when the deadline is
 * re-armed. Sealed rounds are the subtle case: online they share ONE deadline
 * for every submission, so the key ignores how many have sealed; in local mode
 * the phone is handed on, so each sealer is a new decision point and the key
 * includes the count.
 */
export function turnKey(state: TimerState): string {
  const lot = state.lot;
  if (state.phase !== "auction" || lot === null) {
    return `${state.phase}:none`;
  }
  if (lot.res !== null) {
    return `${state.phase}:resolved:${lot.res}`;
  }
  if (lot.secret) {
    const sealed = lot.sealed ? Object.keys(lot.sealed).length : 0;
    return state.mode === "local" ? `sealed:${sealed}` : "sealed";
  }
  return `turn:${lot.turn}`;
}

/**
 * The deadline after a state transition.
 *
 * `previousKey` is the key before the transition. If it did not change, the
 * running deadline is kept — that is what stops a refresh, a reconnect or a
 * second sealed submission from extending somebody else's clock.
 */
export function armDeadline(input: {
  state: TimerState;
  previousKey: string | null;
  currentDeadline: number | null;
  now: number;
}): number | null {
  const { state, previousKey, currentDeadline, now } = input;
  if (state.phase !== "auction" || state.lot === null || state.lot.res !== null) return null;
  if (timerSecOf(state) === 0) return null;

  const key = turnKey(state);
  if (previousKey !== null && key === previousKey && currentDeadline !== null) return currentDeadline;
  return now + durationMs(state);
}

/** Has the current deadline elapsed? `null` means nothing is armed. */
export function isTurnDue(deadline: number | null, now: number): boolean {
  return deadline !== null && now >= deadline;
}

export interface ExpiryStep {
  playerId: string;
  action: Record<string, unknown>;
}

/**
 * What to apply when a deadline fires, expressed as normal actions from real
 * seats so the room can run them through validateAction/applyAction exactly like
 * a player's move.
 *
 * Ordinary rounds pass the player whose turn it is. Online sealed rounds submit
 * zero for every seat that has not bid. A local sealed round asks the device
 * owner — the only socket that may act — for the next sealer, using the same
 * `voter` field the phone uses.
 */
export function expiryActions(state: TimerState): ExpiryStep[] {
  if (state.phase !== "auction" || state.lot === null || state.lot.res !== null) return [];

  if (state.lot.secret) {
    if (state.mode === "local") {
      const next = state.ids.findIndex((_, index) => !(index in (state.lot?.sealed ?? {})));
      if (next < 0 || state.host === null) return [];
      return [{ playerId: state.host, action: { type: "seal", voter: next, amount: 0 } }];
    }
    return state.ids
      .map((playerId, index) => ({ playerId, index }))
      .filter(({ index }) => !(index in (state.lot?.sealed ?? {})))
      .map(({ playerId }) => ({ playerId, action: { type: "seal", amount: 0 } }));
  }

  const turn = state.lot.turn;
  // In one-device mode only the phone owner may act, and it acts for the player
  // whose turn it is — the same rule the UI uses.
  const playerId = state.mode === "local" ? state.host : state.ids[turn];
  return playerId === undefined || playerId === null ? [] : [{ playerId, action: { type: "pass" } }];
}
