import { describe, expect, it } from 'vitest';
import { tokenFromLink } from './deep-links';

describe('pasted invitation links', () => {
  it('pulls the token from a full link or accepts a bare token', () => {
    const token = 'Qx9_abcdefghijklmnopqrstuvwxyz0123456789-ABC';
    expect(tokenFromLink(`https://pawpilot.example.com/invite/${token}`)).toBe(token);
    expect(tokenFromLink(`  ${token}\n`)).toBe(token);
    expect(tokenFromLink('https://pawpilot.example.com/share/abc')).toBeNull();
    expect(tokenFromLink('hello')).toBeNull();
  });
});
