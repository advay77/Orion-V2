import { afterEach, describe, expect, it, vi } from 'vitest';
import { authBypassed, isAllowed, parseAllowlist } from './allowlist';

describe('allowlist', () => {
  it('parses commas, spaces, @ prefixes and case', () => {
    expect([...parseAllowlist(' @OctoCat, me@Example.com  other ')]).toEqual(['octocat', 'me@example.com', 'other']);
  });

  it('fails closed when the list is empty or missing', () => {
    expect(isAllowed({ login: 'octocat' }, '')).toBe(false);
    expect(isAllowed({ login: 'octocat' }, undefined)).toBe(false);
    expect(isAllowed({ login: 'octocat' }, ' , ')).toBe(false);
  });

  it('matches GitHub login or email, case-insensitively', () => {
    expect(isAllowed({ login: 'OctoCat' }, 'octocat')).toBe(true);
    expect(isAllowed({ login: 'someone', email: 'Me@Example.com' }, 'me@example.com')).toBe(true);
    expect(isAllowed({ login: 'someone', email: 'x@y.z' }, 'octocat')).toBe(false);
    expect(isAllowed(null, 'octocat')).toBe(false);
  });

  it('does not match on substrings', () => {
    expect(isAllowed({ login: 'octo' }, 'octocat')).toBe(false);
    expect(isAllowed({ login: 'octocat2' }, 'octocat')).toBe(false);
  });
});

describe('authBypassed', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is never on in production, even if the flag is set', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ORION_AUTH_DISABLED', '1');
    expect(authBypassed()).toBe(false);
  });

  it('only turns on in development with the explicit flag', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('ORION_AUTH_DISABLED', '');
    expect(authBypassed()).toBe(false);
    vi.stubEnv('ORION_AUTH_DISABLED', '1');
    expect(authBypassed()).toBe(true);
  });
});
