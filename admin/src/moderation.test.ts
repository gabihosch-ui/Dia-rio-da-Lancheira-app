import { describe, expect, it } from 'vitest';

import { isSuspended, motivosResumo, parseSuspensionDays } from './moderation';

describe('moderação (painel)', () => {
  it('resume os motivos, mais citados primeiro', () => {
    expect(motivosResumo({ spam: 1, ofensivo: 2 })).toBe('Ofensivo (2), Propaganda ou spam (1)');
    expect(motivosResumo({})).toBe('');
    expect(motivosResumo(null)).toBe('');
  });

  it('valida os dias de suspensão', () => {
    expect(parseSuspensionDays('7')).toBe(7);
    expect(parseSuspensionDays(' 30 ')).toBe(30);
    expect(parseSuspensionDays('0')).toMatch(/1 a 365/);
    expect(parseSuspensionDays('400')).toMatch(/1 a 365/);
    expect(parseSuspensionDays('abc')).toMatch(/1 a 365/);
    expect(parseSuspensionDays(null)).toBeNull();
  });

  it('sabe se a suspensão está valendo', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    expect(isSuspended('2026-12-10T00:00:00Z', now)).toBe(true);
    expect(isSuspended('2026-12-01T00:00:00Z', now)).toBe(false);
    expect(isSuspended(null, now)).toBe(false);
  });
});
