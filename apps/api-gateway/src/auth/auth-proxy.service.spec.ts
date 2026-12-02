import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { SERVICE_TCP_PATTERNS, UserRole } from '@semcache/shared-types';
import { of, throwError } from 'rxjs';
import { AuthProxyService } from './auth-proxy.service';

describe('AuthProxyService', () => {
  const sampleUser = {
    id: '99999999-9999-4999-8999-999999999999',
    email: 'admin@example.com',
    role: UserRole.ADMIN,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  function createService(send: jest.Mock) {
    const config = {
      getOrThrow: jest.fn((key: string) => {
        if (key === 'NODE_ENV') return 'test';
        if (key === 'INTERNAL_SERVICE_SECRET') return 'test-internal-service-secret-32-chars';
        return '';
      }),
      get: jest.fn(),
    };
    return new AuthProxyService(config as never, { send } as never);
  }

  it('caches and deduplicates concurrent resolveCurrentUser calls and invalidates on logout', async () => {
    const send = jest.fn().mockImplementation((pattern: string) => {
      if (pattern === SERVICE_TCP_PATTERNS.AUTH_ME) {
        return of(sampleUser);
      }
      return of({ data: { success: true }, setCookie: 'semcache_sid=; Max-Age=0' });
    });

    const service = createService(send);
    const cookie = 'semcache_sid=valid-session-token';

    const [u1, u2, u3] = await Promise.all([
      service.resolveCurrentUser(cookie),
      service.resolveCurrentUser(cookie),
      service.resolveCurrentUser(cookie),
    ]);
    expect(u1).toEqual(sampleUser);
    expect(u2).toEqual(sampleUser);
    expect(u3).toEqual(sampleUser);
    expect(send).toHaveBeenCalledTimes(1);

    await service.forwardRequest(
      { headers: { cookie }, method: 'POST' },
      SERVICE_TCP_PATTERNS.AUTH_LOGOUT,
    );

    await service.resolveCurrentUser(cookie);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('returns null on 401/403 and preserves session by throwing on 429 or transport errors', async () => {
    const send = jest
      .fn()
      .mockReturnValueOnce(
        throwError(() => new RpcException({ statusCode: 401, message: 'Unauthorized' })),
      )
      .mockReturnValueOnce(
        throwError(() => new RpcException({ statusCode: 429, message: 'Too Many Requests' })),
      )
      .mockReturnValueOnce(throwError(() => new Error('ECONNREFUSED')));

    const service = createService(send);

    await expect(service.resolveCurrentUser('semcache_sid=expired')).resolves.toBeNull();
    await expect(service.resolveCurrentUser('semcache_sid=throttled')).rejects.toBeInstanceOf(
      HttpException,
    );
    await expect(service.resolveCurrentUser('semcache_sid=offline')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
