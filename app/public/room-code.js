/**
 * Room codes: generation and the exact formats the server accepts.
 *
 * Alphabet: 23 lowercase letters with the visually ambiguous ones removed
 * (no i, l, o) — a b c d e f g h j k m n p q r s t u v w x y z.
 *
 * Formats, anchored and exact:
 *   new room      8 chars  ^[a-z][a-z0-9]{7}$   (23^8 ≈ 7.8e10 combinations)
 *   new local     9 chars  ^l[a-z][a-z0-9]{7}$ (separate namespace)
 *   legacy room   4 chars  ^[a-z0-9]{4}$        (issued before the 8-char change)
 *   legacy local  5 chars  ^l[a-z0-9]{4}$       (old one-device rooms carried an "l" prefix)
 *
 * `isRoomCode` is the single source of truth for both the client form and the
 * Worker's route guard, so the two can never drift.
 */

export const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz";
export const CODE_LENGTH = 8;

export const NEW_RE = /^(?:[a-z][a-z0-9]{7}|l[a-z][a-z0-9]{7})$/;
export const LEGACY_RE = /^(?:[a-z0-9]{4}|l[a-z0-9]{4})$/;

/** True for any room code this deployment accepts (new format or legacy). */
export function isRoomCode(value) {
  if (typeof value !== "string") return false;
  return NEW_RE.test(value) || LEGACY_RE.test(value);
}

/**
 * Cryptographically random 8-character room code.
 *
 * Rejection sampling keeps the distribution uniform: 256 is not a multiple of
 * 23, so bytes at or above 253 are discarded instead of folded with a modulo.
 */
export function newRoomCode(local = false) {
  const out = [];
  const limit = 256 - (256 % CODE_ALPHABET.length); // 253
  const buf = new Uint8Array(CODE_LENGTH * 2);

  while (out.length < CODE_LENGTH) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length; i++) {
      const byte = buf[i];
      if (byte >= limit) continue;
      out.push(CODE_ALPHABET[byte % CODE_ALPHABET.length]);
      if (out.length === CODE_LENGTH) break;
    }
  }

  return (local ? "l" : "") + out.join("");
}
