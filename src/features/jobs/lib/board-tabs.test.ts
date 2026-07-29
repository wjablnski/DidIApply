import { describe, expect, it } from 'vitest';

import {
  BOARD_TABS,
  DEFAULT_BOARD_TAB,
  boardTabUrl,
  resolveBoardTab,
} from './board-tabs';

describe('resolveBoardTab', () => {
  it('accepts every declared tab', () => {
    for (const tab of BOARD_TABS) expect(resolveBoardTab(tab)).toBe(tab);
  });

  it('falls back to the board for a missing or unknown value', () => {
    expect(resolveBoardTab(undefined)).toBe(DEFAULT_BOARD_TAB);
    expect(resolveBoardTab('')).toBe(DEFAULT_BOARD_TAB);
    expect(resolveBoardTab('settings')).toBe(DEFAULT_BOARD_TAB);
    expect(DEFAULT_BOARD_TAB).toBe('board');
  });

  it('takes the first entry of a repeated key rather than throwing', () => {
    // `?tab=analytics&tab=board` reaches a Server Component as an array.
    expect(resolveBoardTab(['analytics', 'board'])).toBe('analytics');
    expect(resolveBoardTab([])).toBe(DEFAULT_BOARD_TAB);
  });

  it('never throws on a hostile value', () => {
    for (const value of [null, 0, {}, [{}], () => {}, Symbol('x')]) {
      expect(() => resolveBoardTab(value)).not.toThrow();
      expect(BOARD_TABS).toContain(resolveBoardTab(value));
    }
  });
});

describe('boardTabUrl', () => {
  it('writes the non-default tab', () => {
    expect(boardTabUrl('/dashboard', 'analytics')).toBe('/dashboard?tab=analytics');
  });

  it('drops the parameter for the default tab instead of writing ?tab=board', () => {
    expect(boardTabUrl('/dashboard?tab=analytics', 'board')).toBe('/dashboard');
  });

  it('preserves the other params — ?job= holds the open detail dialog', () => {
    expect(boardTabUrl('/dashboard?job=abc', 'analytics')).toBe('/dashboard?job=abc&tab=analytics');
    expect(boardTabUrl('/dashboard?job=abc&tab=analytics', 'board')).toBe('/dashboard?job=abc');
  });

  it('replaces an existing tab rather than appending a second one', () => {
    expect(boardTabUrl('/dashboard?tab=board', 'analytics')).toBe('/dashboard?tab=analytics');
  });

  it('keeps the path and the hash', () => {
    expect(boardTabUrl('/preview#top', 'analytics')).toBe('/preview?tab=analytics#top');
  });
});
