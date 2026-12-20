/**
 * Room-code generation and the exact formats the server accepts.
 *
 * The generator must be cryptographically random, uniform, and confined to the
 * 23-letter alphabet (no i, l, o). The validators must accept exactly the new
 * 8-character shape and the two legacy shapes, and nothing else — the Worker
 * route and the client form share this one implementation.
 */

import { describe, expect, it, vi } from "vitest";

import { CODE_ALPHABET, CODE_LENGTH, isRoomCode, LEGACY_RE, NEW_RE, newRoomCode } from "../public/room-code.js";

describe("alphabet", () => {
  it("is exactly 23 letters, without the ambiguous ones", () => {
    expect(CODE_ALPHABET.length).toBe(23);
    expect(CODE_ALPHABET).toBe("abcdefghjkmnpqrstuvwxyz");
    expect(CODE_ALPHABET).not.toMatch(/[ilo]/);
  });

  it("counts the entropy the plan quotes", () => {
    expect(Math.pow(CODE_ALPHABET.length, CODE_LENGTH)).toBe(78_310_985_281);
    expect(Math.pow(CODE_ALPHABET.length, 4)).toBe(279_841);
  });
});

describe("newRoomCode", () => {
  it("always returns 8 characters from the alphabet", () => {
    for (let i = 0; i < 2_000; i++) {
      const code = newRoomCode();
      expect(code).toHaveLength(8);
      expect(NEW_RE.test(code)).toBe(true);
      for (const ch of code) expect(CODE_ALPHABET).toContain(ch);
    }
  });

  it("uses every letter of the alphabet at least once", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2_000; i++) for (const ch of newRoomCode()) seen.add(ch);
    expect([...seen].sort().join("")).toBe([...CODE_ALPHABET].sort().join(""));
  });

  it("rejects bytes outside the uniform range and keeps local codes separate", () => {
    const random = vi.spyOn(crypto, "getRandomValues").mockImplementation((buf) => {
      const bytes = buf as Uint8Array;
      bytes.fill(255);
      bytes.set([253, 254, 255, 0, 1, 2, 3, 4, 5, 6, 7]);
      return buf;
    });
    try {
      expect(newRoomCode()).toBe("abcdefgh");
      expect(newRoomCode(true)).toBe("labcdefgh");
      expect(isRoomCode(newRoomCode(true))).toBe(true);
    } finally {
      random.mockRestore();
    }
  });

  it("does not touch Math.random", () => {
    const source = newRoomCode.toString();
    expect(source).not.toMatch(/Math\.random/);
    expect(source).toMatch(/crypto\.getRandomValues/);
  });
});

describe("isRoomCode", () => {
  it("accepts the new 8-character format", () => {
    expect(isRoomCode("abcdefgh")).toBe(true);
    expect(isRoomCode("z9y8x7w6")).toBe(true);
    expect(isRoomCode("labcdefgh")).toBe(true);
  });

  it("accepts both legacy shapes while the deprecation window is open", () => {
    expect(isRoomCode("abcd")).toBe(true);
    expect(isRoomCode("labcd")).toBe(true);
  });

  it("rejects everything else", () => {
    for (const bad of ["", "abc", "abcdefg", "abcdefghi", "xabcdefghi", "ABCDEFGH", "abc-defgh", "abcdef_h", "abcdefg1 "]) {
      expect(isRoomCode(bad), bad).toBe(false);
    }
    expect(isRoomCode(null)).toBe(false);
    expect(isRoomCode(undefined)).toBe(false);
    expect(isRoomCode(12345678)).toBe(false);
  });

  it("keeps the exported regexes anchored", () => {
    expect(NEW_RE.source.startsWith("^")).toBe(true);
    expect(NEW_RE.source.endsWith("$")).toBe(true);
    expect(LEGACY_RE.source.startsWith("^")).toBe(true);
    expect(LEGACY_RE.source.endsWith("$")).toBe(true);
  });
});
