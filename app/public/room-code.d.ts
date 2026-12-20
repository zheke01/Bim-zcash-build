/** Types for `room-code.js`, which is plain browser JavaScript. */

export const CODE_ALPHABET: string;
export const CODE_LENGTH: number;
export const NEW_RE: RegExp;
export const LEGACY_RE: RegExp;

export function isRoomCode(value: unknown): boolean;
export function newRoomCode(local?: boolean): string;
