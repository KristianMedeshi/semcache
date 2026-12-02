import { BadGatewayException, HttpException } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { SERVICE_TCP_PATTERNS, UserRole } from '@semcache/shared-types';
import { of, throwError } from 'rxjs';
import { BenchmarkProxyService } from './benchmark-proxy.service';

describe('BenchmarkProxyService', () => {
  it('forwards signed identity headers, body, authCookie, and requestOrigin over TCP', async () => {
    const send = jest.fn().mockReturnValue(of({ id: 'run-1', status: 'queued' }));
    const authProxyService = {
      resolveCurrentUser: jest.fn().mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        role: UserRole.ADMIN,
      }),
      buildDownstreamIdentityHeaders: jest.fn().mockReturnValue({
        'x-internal-user-id': 'admin-1',
        'x-internal-auth-signature': 'sig',
      }),
    };

    const service = new BenchmarkProxyService(authProxyService as never, { send } as never);
    const result = await service.forwardBenchmarkRequest(
      'semcache_sid=admin-token',
      SERVICE_TCP_PATTERNS.BENCHMARKS_START,
      {
        body: { totalRequests: 10, modes: ['adaptive'] },
        authCookie: 'semcache_sid=admin-token',
        requestOrigin: 'http://localhost:5173',
      },
    );

    expect(result).toEqual({ id: 'run-1', status: 'queued' });
    expect(send).toHaveBeenCalledWith(SERVICE_TCP_PATTERNS.BENCHMARKS_START, {
      headers: {
        'x-internal-user-id': 'admin-1',
        'x-internal-auth-signature': 'sig',
      },
      body: { totalRequests: 10, modes: ['adaptive'] },
      authCookie: 'semcache_sid=admin-token',
      requestOrigin: 'http://localhost:5173',
    });
  });

  it('maps RPC errors with statusCode to HttpException and transport errors to BadGatewayException', async () => {
    const send = jest
      .fn()
      .mockReturnValueOnce(
        throwError(() => new RpcException({ statusCode: 409, message: 'Already running' })),
      )
      .mockReturnValueOnce(throwError(() => new Error('ECONNREFUSED')));

    const authProxyService = {
      resolveCurrentUser: jest.fn().mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        role: UserRole.ADMIN,
      }),
      buildDownstreamIdentityHeaders: jest.fn().mockReturnValue({ 'x-internal-user-id': 'admin-1' }),
    };

    const service = new BenchmarkProxyService(authProxyService as never, { send } as never);

    await expect(
      service.forwardBenchmarkRequest('semcache_sid=admin-token', SERVICE_TCP_PATTERNS.BENCHMARKS_LIST),
    ).rejects.toBeInstanceOf(HttpException);

    await expect(
      service.forwardBenchmarkRequest('semcache_sid=admin-token', SERVICE_TCP_PATTERNS.BENCHMARKS_LIST),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
