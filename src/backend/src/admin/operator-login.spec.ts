import { it, expect, vi } from 'vitest';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { IdentityService } from '../identity/identity.service.js';
const email = 'operator@gmail.com',
  audience = 'admin.apps.googleusercontent.com';
function fixture(verified: string | null = email, consume = true) {
  const verifyIdToken = vi
    .fn()
    .mockResolvedValue({ nonce: 'nonce', email: verified });
  const provision = vi.fn().mockResolvedValue({ id: 'operator' });
  const create = vi
    .fn()
    .mockResolvedValue({ accessToken: 'access', refreshToken: 'hidden' });
  const service = new IdentityService(
    { provision } as never,
    { verifyIdToken } as never,
    { consume: vi.fn().mockResolvedValue(consume) } as never,
    { create } as never,
  );
  return {
    create,
    verifyIdToken,
    provision,
    login: (id?: string) =>
      service.loginOperator('credential', audience, email, id),
  };
}
it('enrolls the verified operator without creating a session', async () => {
  const f = fixture();
  expect(await f.login()).toEqual({ pending: true });
  expect(f.verifyIdToken).toHaveBeenCalledWith('credential', audience);
  expect(f.create).not.toHaveBeenCalled();
});
it.each([null, 'another@gmail.com'])(
  'rejects unverified or mismatched email %s',
  async (value) => {
    const f = fixture(value);
    await expect(f.login('operator')).rejects.toThrow(ForbiddenException);
    expect(f.provision).not.toHaveBeenCalled();
  },
);
it('rejects a consumed nonce', async () => {
  const f = fixture(email, false);
  await expect(f.login('operator')).rejects.toThrow(UnauthorizedException);
  expect(f.provision).not.toHaveBeenCalled();
});
it('requires the pinned UUID', async () => {
  const f = fixture();
  await expect(f.login('different')).rejects.toThrow(ForbiddenException);
  expect(f.create).not.toHaveBeenCalled();
});
it('never returns a refresh token to the panel', async () => {
  expect(await fixture().login('operator')).toEqual({ accessToken: 'access' });
});
