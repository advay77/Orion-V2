import { describe, expect, it } from 'vitest';
import { assertPublicUrl, isBlockedAddress } from './tools/url-guard';
import { fetchUrlText } from './tools/web-fetch';
import { OpenRouterClient } from './openrouter-client';
import { SharedMemory } from './shared-memory';
import { EngineeringAgent } from './agents/engineering';

describe('url-guard (SSRF)', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ])('blocks %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows public %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });

  it.each([
    'http://localhost:3000/',
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://api.localhost/',
    'file:///etc/passwd',
    'ftp://example.com/',
    'http://8.8.8.8:22/',
    'http://user:pass@8.8.8.8/',
  ])('rejects %s', async (url) => {
    await expect(assertPublicUrl(url)).rejects.toThrow();
  });

  it('accepts a public IP literal on a standard port', async () => {
    await expect(assertPublicUrl('https://8.8.8.8/')).resolves.toBeInstanceOf(URL);
  });

  it('fetchUrlText refuses internal targets without making a request', async () => {
    const result = await fetchUrlText('http://169.254.169.254/latest/meta-data/');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/blocked/i);
  });
});

describe('BaseAgent.withRuntime', () => {
  it('returns an isolated per-task copy so concurrent tasks do not clobber each other', () => {
    const client = new OpenRouterClient('test-key');
    const memory = new SharedMemory();
    const base = new EngineeringAgent(client, memory, 'base/model');

    const a = base.withRuntime({ model: 'a/model', maxTokens: 1000 });
    const b = base.withRuntime({ model: 'b/model', maxTokens: 2000 });

    const read = (agent: object, key: string) => (agent as Record<string, unknown>)[key];
    expect(read(a, 'model')).toBe('a/model');
    expect(read(b, 'model')).toBe('b/model');
    expect(read(a, 'maxTokens')).toBe(1000);
    expect(read(base, 'model')).toBe('base/model');
    expect(a).toBeInstanceOf(EngineeringAgent);
    // shared collaborators are kept
    expect(read(a, 'sharedMemory')).toBe(memory);
  });
});

describe('OpenRouterClient abort', () => {
  it('rejects immediately when the run was already cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const client = new OpenRouterClient('test-key', { signal: controller.signal });
    await expect(client.chat('x/y', [{ role: 'user', content: 'hi' }])).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
