import {
  describe,
  expect,
  it
} from 'vitest';

import { normalizePath } from './normalizePath.ts';

// U+00A0 NO-BREAK SPACE.
const NO_BREAK_SPACE = '\u{A0}';
// U+202F NARROW NO-BREAK SPACE.
const NARROW_NO_BREAK_SPACE = '\u{202F}';
// U+0301 COMBINING ACUTE ACCENT, which follows `e` in an NFD name.
const COMBINING_ACUTE_ACCENT = '\u{301}';
// U+00E9 LATIN SMALL LETTER E WITH ACUTE, the NFC form of `e` and the combining accent.
const E_ACUTE = '\u{E9}';

describe('normalizePath', () => {
  it('should replace backslashes with forward slashes', () => {
    expect(normalizePath(String.raw`a\b\c`)).toBe('a/b/c');
  });

  it('should collapse multiple consecutive slashes', () => {
    expect(normalizePath('a///b//c')).toBe('a/b/c');
  });

  it('should collapse a mixed run of backslashes and slashes', () => {
    expect(normalizePath(String.raw`a\/\b`)).toBe('a/b');
  });

  it('should remove leading slash', () => {
    expect(normalizePath('/a/b')).toBe('a/b');
  });

  it('should remove trailing slash', () => {
    expect(normalizePath('a/b/')).toBe('a/b');
  });

  it('should return the root for an empty string', () => {
    expect(normalizePath('')).toBe('/');
  });

  it('should handle a path with no modifications needed', () => {
    expect(normalizePath('a/b/c')).toBe('a/b/c');
  });

  it('should return the root for a root-only path', () => {
    expect(normalizePath('/')).toBe('/');
  });

  it('should return the root for a path of slashes only', () => {
    expect(normalizePath(String.raw`//\/`)).toBe('/');
  });

  it('should replace a no-break space with a space', () => {
    expect(normalizePath(`a${NO_BREAK_SPACE}b`)).toBe('a b');
  });

  it('should replace a narrow no-break space with a space', () => {
    expect(normalizePath(`a${NARROW_NO_BREAK_SPACE}b`)).toBe('a b');
  });

  it('should put a decomposed name in NFC', () => {
    const decomposed = `cafe${COMBINING_ACUTE_ACCENT}/note.md`;
    const result = normalizePath(decomposed);
    expect(result).toBe(`caf${E_ACUTE}/note.md`);
    expect(result).not.toBe(decomposed);
  });

  it('should keep a name already in NFC unchanged', () => {
    expect(normalizePath(`caf${E_ACUTE}.md`)).toBe(`caf${E_ACUTE}.md`);
  });
});
