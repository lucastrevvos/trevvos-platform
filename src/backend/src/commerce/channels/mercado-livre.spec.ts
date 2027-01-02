import { afterEach, expect, it, vi } from 'vitest';
import { authorizationUrl, callbackPath, exchange, nonce, seal, settings, unseal } from './mercado-livre.js';

const config = { id: '123', secret: 'test-only', redirect: 'https://example.org' + callbackPath, key: Buffer.alloc(32, 3) };
afterEach(() => { vi.unstubAllGlobals(); });

it('uses the S256 RFC 7636 example and keeps the verifier private', () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const url = new URL(authorizationUrl(config, nonce(), verifier));
  expect(url.searchParams.get('code_challenge')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.href).not.toContain(verifier);
  expect(url.href).not.toContain(config.secret);
});

it('rejects missing settings and protects the tenant context', () => {
  expect(settings({})).toBeNull();
  const box = seal(config.key, 'org-a', 'private');
  expect(unseal(config.key, 'org-a', box)).toBe('private');
  expect(() => unseal(config.key, 'org-b', box)).toThrow();
});

it('does not accept incomplete token responses or expose upstream error details', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ access_token: 'private' }));
  await expect(exchange(config, 'code', 'verifier')).rejects.toThrow('Invalid provider payload');
  vi.stubGlobal('fetch', async () => new Response('private', { status: 400 }));
  await expect(exchange(config, 'code', 'verifier')).rejects.toThrow('Provider denied authorization');
});
